import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compatibleTestedVersion, fetchTestedVersions, isTestedUpdate, testedVersion } from '../src/tested-versions.ts';

test('a tested version is offered only with the other versions it was tested alongside', () => {
	const installed = { pi: '1.8.0', 'gentle-pi': '5.1.0', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2' };
	const feed = [
		{ ...installed, 'gentle-pi': '5.2.1' },
		{ ...installed, pi: '1.9.0' },
	];
	assert.equal(compatibleTestedVersion(feed, 'gentle-pi', installed), '5.2.1');
	assert.equal(compatibleTestedVersion(feed, 'pi', { ...installed, 'gentle-pi': '5.2.1' }), undefined);
	assert.equal(compatibleTestedVersion(feed, 'pi', { ...installed, 'pi-intercom': undefined }), undefined);
});

test('only exact versions listed as tested are offered, and installed versions never go backwards', () => {
	const list = { 'gentle-pi': ['5.1.0', '5.2.1', '5.2.0'], pi: ['1.8.0'] };
	assert.equal(testedVersion(list, 'gentle-pi', '5.1.0'), '5.2.1');
	assert.equal(testedVersion(list, 'gentle-pi', '5.3.0'), undefined);
	assert.equal(testedVersion(undefined, 'gentle-pi', '5.1.0'), undefined);
	assert.equal(testedVersion({ 'gentle-pi': ['latest', '6.0.0-beta.1'] }, 'gentle-pi', '5.1.0'), undefined);
});

test('an update can run only for the highest tested version newer than the installed version', () => {
	const installed = { pi: '1.8.0', 'gentle-pi': '5.1.0', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2' };
	const list = [{ ...installed, 'gentle-pi': '5.2.0' }, { ...installed, 'gentle-pi': '5.2.1' }];
	assert.equal(isTestedUpdate(list, 'gentle-pi', installed, '5.2.1'), true);
	assert.equal(isTestedUpdate(list, 'gentle-pi', installed, '5.2.0'), false);
	assert.equal(isTestedUpdate(undefined, 'gentle-pi', installed, '5.2.1'), false);
});

test('a missing or invalid feed never claims a tested release', async () => {
	assert.equal(await fetchTestedVersions(async () => { throw new Error('offline'); }), undefined);
	assert.equal(await fetchTestedVersions(async () => ({ ok: false, json: async () => ({}) })), undefined);
	assert.deepEqual(await fetchTestedVersions(async () => ({ ok: true, json: async () => ({ combinations: [{ pi: '1.8.0' }] }) })), [{ pi: '1.8.0' }]);
});
