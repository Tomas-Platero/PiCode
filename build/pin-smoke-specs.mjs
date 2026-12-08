/* Print the exact runtime and product package specs for the isolated CI smoke profile. */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

registerHooks({
	resolve(specifier, context, next) {
		if (context.parentURL?.includes('/extensions/picode/src/') && specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return next(`${specifier}.ts`, context);
		}
		return next(specifier, context);
	},
});
const root = resolve(import.meta.dirname, '..');
const runtime = JSON.parse(readFileSync(resolve(root, 'build/distribution/runtime.json'), 'utf8'));
const { PRODUCT_PACKAGES } = await import(pathToFileURL(resolve(root, 'extensions/picode/src/product-packages.ts')).href);
const exact = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (typeof runtime.package !== 'string' || !exact.test(runtime.version) || PRODUCT_PACKAGES.some(pkg => !exact.test(pkg.version))) {
	throw new Error('Smoke tests require exact pinned versions');
}
process.stdout.write(JSON.stringify({ runtime: `${runtime.package}@${runtime.version}`, packages: PRODUCT_PACKAGES.map(pkg => `${pkg.name}@${pkg.version}`) }));
