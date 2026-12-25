import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compatibleTestedVersion, fetchTestedVersions, isTestedUpdate, testedVersion } from '../src/tested-versions.ts';

test('a tested version is offered only with the other versions it was tested alongside', () => {
	const installed = { pi: '1.8.0', 'gentle-pi': '5.1.0', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2', 'gentle-ai': '5.2.0' };
	const feed = [
		{ ...installed, 'gentle-pi': '5.2.1' },
		{ ...installed, pi: '1.9.0' },
	];
	assert.equal(compatibleTestedVersion(feed, 'gentle-pi', installed), '5.2.1');
	assert.equal(compatibleTestedVersion(feed, 'pi', { ...installed, 'gentle-pi': '5.2.1' }), undefined);
	assert.equal(compatibleTestedVersion(feed, 'pi', { ...installed, 'pi-web-access': undefined }), undefined);
});

test('gentle-pi is offered only when this PiCode carries the Gentle AI program it asks for', () => {
	const installed = { pi: '1.9.1', 'gentle-pi': '5.3.0', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2', 'gentle-ai': '5.3.0' };
	const same = { ...installed, 'gentle-pi': '5.3.1' };
	const other = { ...installed, 'gentle-pi': '5.4.0', 'gentle-ai': '5.4.0' };
	assert.equal(compatibleTestedVersion([same, other], 'gentle-pi', installed), '5.3.1');
	assert.equal(compatibleTestedVersion([other], 'gentle-pi', installed), undefined);
	assert.equal(compatibleTestedVersion([same], 'gentle-pi', { ...installed, 'gentle-ai': undefined }), undefined);
	assert.equal(compatibleTestedVersion([other], 'gentle-pi', { ...installed, 'gentle-ai': null }), '5.4.0');
	assert.equal(compatibleTestedVersion([{ ...installed, pi: '1.10.0' }], 'pi', installed), '1.10.0');
});

test('only exact versions listed as tested are offered, and installed versions never go backwards', () => {
	const list = { 'gentle-pi': ['5.1.0', '5.2.1', '5.2.0'], pi: ['1.8.0'] };
	assert.equal(testedVersion(list, 'gentle-pi', '5.1.0'), '5.2.1');
	assert.equal(testedVersion(list, 'gentle-pi', '5.3.0'), undefined);
	assert.equal(testedVersion(undefined, 'gentle-pi', '5.1.0'), undefined);
	assert.equal(testedVersion({ 'gentle-pi': ['latest', '6.0.0-beta.1'] }, 'gentle-pi', '5.1.0'), undefined);
});

test('an update can run only for the highest tested version newer than the installed version', () => {
	const installed = { pi: '1.8.0', 'gentle-pi': '5.1.0', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2', 'gentle-ai': '5.2.0' };
	const list = [{ ...installed, 'gentle-pi': '5.2.0' }, { ...installed, 'gentle-pi': '5.2.1' }];
	assert.equal(isTestedUpdate(list, 'gentle-pi', installed, '5.2.1'), true);
	assert.equal(isTestedUpdate(list, 'gentle-pi', installed, '5.2.0'), false);
	assert.equal(isTestedUpdate(undefined, 'gentle-pi', installed, '5.2.1'), false);
});

test('a missing or invalid feed never claims a tested release', async () => {
	assert.equal(await fetchTestedVersions(async () => { throw new Error('offline'); }), undefined);
	assert.equal(await fetchTestedVersions(async () => ({ ok: false, json: async () => ({}) })), undefined);
	assert.deepEqual(await fetchTestedVersions(async () => ({ ok: true, json: async () => ({ combinations: [], tested: [{ pi: '1.8.0' }] }) })), [{ pi: '1.8.0' }]);
});

test('rows that still name the retired pi-intercom, as released versions need, are read without it installed', () => {
	const installed = { pi: '1.11.0', 'gentle-pi': '5.5.0', 'gentle-engram': '0.10.0', 'pi-web-access': '0.49.0', engram: '3.9.0', 'gentle-ai': '5.4.0' };
	assert.equal(compatibleTestedVersion([{ ...installed, 'pi-intercom': '0.19.0', pi: '1.12.0' }], 'pi', installed), '1.12.0');
	assert.equal(compatibleTestedVersion([{ ...installed, pi: '1.12.0' }], 'pi', installed), '1.12.0');
	assert.equal(compatibleTestedVersion([{ ...installed, 'pi-intercom': '0.20.0' }], 'pi-intercom', { ...installed, 'pi-intercom': '0.19.0' }), undefined);
});
