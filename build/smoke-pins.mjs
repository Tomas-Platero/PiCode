/* Exercise installed pinned extensions with the same loader and filters PiCode uses. */
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { isAbsolute, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [runtimeDir, agentDir, cwd] = process.argv.slice(2).map(value => value && resolve(value));
if (!runtimeDir || !agentDir || !cwd) { throw new Error('Expected runtime directory, temporary profile and working directory'); }
const timeout = setTimeout(() => { console.error('Pinned package smoke timed out'); process.exit(1); }, 60_000);
timeout.unref();
const within = (parent, child) => {
	// `native` also turns short Windows names (`RUNNER~1`) into the real ones.
	const part = relative(realpathSync.native(parent), realpathSync.native(child));
	return part.length > 0 && !part.startsWith('..') && !isAbsolute(part);
};
if (!within(tmpdir(), agentDir)) { throw new Error('The smoke test requires a temporary profile'); }
process.env.PI_CODING_AGENT_DIR = agentDir;
registerHooks({
	resolve(specifier, context, next) {
		if (context.parentURL?.includes('/extensions/picode/src/') && specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return next(`${specifier}.ts`, context);
		}
		return next(specifier, context);
	},
});

const root = resolve(import.meta.dirname, '..');
const { withProductPackages } = await import(pathToFileURL(resolve(root, 'extensions/picode/src/product-packages.ts')).href);
const { patchGentleNanProvider } = await import(pathToFileURL(resolve(root, 'extensions/picode/src/packages-install.ts')).href);
const { applyProductEnv } = await import(pathToFileURL(resolve(root, 'extensions/picode/src/product-env.ts')).href);
applyProductEnv(process.env, agentDir);
const providerPath = resolve(agentDir, 'npm/node_modules/gentle-pi/lib/nan-provider.ts');
if (!within(agentDir, providerPath)) { throw new Error('The provider must belong to the temporary profile'); }
const providerSource = readFileSync(providerPath, 'utf8');
const patched = patchGentleNanProvider(providerSource);
if (patched !== providerSource) { writeFileSync(providerPath, patched); }
const settings = withProductPackages(undefined);
assert.ok(settings.text);
writeFileSync(resolve(agentDir, 'settings.json'), settings.text);

const packageRoot = resolve(runtimeDir, 'node_modules/@earendil-works/pi-coding-agent/dist');
const sdk = await import(pathToFileURL(resolve(packageRoot, 'index.js')).href);
const loader = new sdk.DefaultResourceLoader({ cwd, agentDir, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true });
await loader.reload();
assert.deepEqual(loader.getExtensions().errors, [], 'product extensions must load without errors');

const { loadExtensions } = await import(pathToFileURL(resolve(packageRoot, 'core/extensions/loader.js')).href);
const nan = await loadExtensions([resolve(agentDir, 'npm/node_modules/gentle-pi/extensions/nan-provider.ts')], cwd);
assert.deepEqual(nan.errors, [], 'the NaN provider must load');
const provider = nan.runtime.pendingNativeProviderRegistrations.find(item => item.provider.id === 'nan')?.provider;
assert.ok(provider, 'the NaN provider must register');
const model = provider.getModels()[0];
assert.ok(model, 'the NaN provider must offer a model');
const controller = new AbortController();
controller.abort();
const result = await provider.streamSimple(model, { messages: [] }, { apiKey: 'dummy', signal: controller.signal }).result();
assert.equal(result.stopReason, 'aborted', 'the provider must load its API before handling an aborted response');
clearTimeout(timeout);
process.exit(0);
