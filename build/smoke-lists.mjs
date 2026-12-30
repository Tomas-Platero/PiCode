/* Writes, in the smoke's temporary folders, the exact lists the build and the app install from. */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

registerHooks({
	resolve(specifier, context, next) {
		return next(context.parentURL?.includes('/extensions/picode/src/') && specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context);
	},
});
const root = resolve(import.meta.dirname, '..');
const source = name => import(pathToFileURL(resolve(root, 'extensions/picode/src', name)).href);
const [runtime, npm] = process.argv.slice(2);
const { version } = JSON.parse(readFileSync(resolve(root, 'build/distribution/runtime.json'), 'utf8'));
const list = resolve(root, 'updates/stable/agent', `${version}.json`);
const { agentManifest } = await source('updates-check.ts');
const manifest = agentManifest(readFileSync(list, 'utf8'), version);
if (manifest === undefined) { throw new Error('The app would refuse the list of the agent'); }
copyFileSync(list, join(runtime, 'package-lock.json'));
writeFileSync(join(runtime, 'package.json'), manifest);

const { PRODUCT_PACKAGES } = await source('product-packages.ts');
const { withInnerVersions } = await source('packages-install.ts');
writeFileSync(join(npm, 'package.json'), withInnerVersions('{"private":true}', Object.fromEntries(PRODUCT_PACKAGES.map(pkg => [pkg.name, pkg.version]))));
