// Minimal Node loader hook so `node --test` can resolve TypeScript source imports that use the
// repo's `.js` extension convention (e.g. `import { x } from './foo.js'` where only `foo.ts` exists).

import { registerHooks } from 'node:module';

registerHooks({
	resolve(specifier, context, nextResolve) {
		try {
			return nextResolve(specifier, context);
		} catch (error) {
			if ((specifier.startsWith('./') || specifier.startsWith('../')) && specifier.endsWith('.js')) {
				try {
					return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
				} catch {
					// Fall through to the original resolution error.
				}
			}
			throw error;
		}
	},
});
