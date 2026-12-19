import * as assert from 'assert';
import { test } from 'node:test';
import { failureReason, knownPackageWarning, packageOfPath, packageWarning, recordLoadFailures } from '../src/package-warnings.ts';

test('a package that only changes the terminal is known, whatever way its declaration is spelled', () => {
	assert.match(knownPackageWarning('npm:@heyhuynhgiabuu/pi-pretty@0.10.3')!, /terminal/);
	assert.match(knownPackageWarning('npm:pi-btw')!, /terminal/);
	assert.match(knownPackageWarning('npm:@narumitw/pi-statusline@1.0.0')!, /terminal/);
	assert.match(knownPackageWarning('npm:pi-vim')!, /Vim/);
	assert.strictEqual(knownPackageWarning('npm:pi-lens'), undefined);
	// Mixed packages are not flagged: they also bring real tools.
	assert.strictEqual(knownPackageWarning('npm:pi-intercom'), undefined);
	assert.strictEqual(knownPackageWarning('npm:pi-cc-extensions'), undefined);
});

test('the package of a loaded file is the folder after the last node_modules, scope included', () => {
	assert.strictEqual(packageOfPath('C:\\p\\npm\\node_modules\\@heyhuynhgiabuu\\pi-pretty\\src\\index.ts'), '@heyhuynhgiabuu/pi-pretty');
	assert.strictEqual(packageOfPath('/p/npm/node_modules/gentle-pi/extensions/quiet-tools.ts'), 'gentle-pi');
	assert.strictEqual(packageOfPath('/somewhere/loose.ts'), undefined);
});

test('a tool-name clash is said in words, anything else plainly, and never with paths', () => {
	const clash = failureReason('Tool "read" conflicts with /p/node_modules/gentle-pi/extensions/quiet-tools.ts');
	assert.match(clash, /“read” tool clashes/);
	assert.doesNotMatch(clash, /node_modules|\//);
	assert.match(failureReason('SyntaxError: boom'), /could not load/);
});

test('a real failure wins over what is known, and the next chat replaces the last answer', () => {
	recordLoadFailures([{ path: '/p/node_modules/@heyhuynhgiabuu/pi-pretty/src/index.ts', error: 'Tool "grep" conflicts with x' }]);
	assert.match(packageWarning('@heyhuynhgiabuu/pi-pretty', 'npm:@heyhuynhgiabuu/pi-pretty')!, /“grep”/);
	recordLoadFailures([]);
	assert.match(packageWarning('@heyhuynhgiabuu/pi-pretty', 'npm:@heyhuynhgiabuu/pi-pretty')!, /only changes how the terminal/);
	assert.strictEqual(packageWarning('pi-lens', 'npm:pi-lens'), undefined);
});
