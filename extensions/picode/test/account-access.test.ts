import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the connector may use the PiCode account without asking', () => {
	const product = JSON.parse(readFileSync(new URL('../../../product.json', import.meta.url), 'utf8'));
	const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
	assert.ok(product.trustedExtensionAuthAccess?.picode?.includes(`${manifest.publisher}.${manifest.name}`));
});
