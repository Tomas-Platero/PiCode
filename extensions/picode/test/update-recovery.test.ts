import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { beginNpmRecovery, confirmNpmRecovery, pendingNpmRecovery, restoreNpmRecovery, sealNpmRecovery } from '../src/update-recovery.ts';

test('a failed package update restores the previous profile and retains the failed copy', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm');
		mkdirSync(npm);
		writeFileSync(join(profile, 'settings.json'), JSON.stringify({ packages: [{ source: 'npm:gentle-pi@5.1.0', extensions: ['old'] }], theme: 'old' }));
		writeFileSync(join(npm, 'package.json'), '{"version":"old"}');
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		writeFileSync(join(npm, 'package.json'), '{"version":"new"}');
		writeFileSync(join(profile, 'settings.json'), JSON.stringify({ packages: [{ source: 'npm:gentle-pi@5.2.1', extensions: ['new'] }], theme: 'new' }));
		await sealNpmRecovery(profile);
		await assert.rejects(() => beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.2.1', to: '5.3.0' }]));
		const restored = await restoreNpmRecovery(profile);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), '{"version":"old"}');
		assert.equal(readFileSync(join(restored.archive, 'failed', 'package.json'), 'utf8'), '{"version":"new"}');
		assert.deepEqual(JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8')), { packages: [{ source: 'npm:gentle-pi@5.1.0', extensions: ['new'] }], theme: 'new' });
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});

test('recovery resumes when interrupted after moving the updated npm project', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm');
		mkdirSync(npm);
		writeFileSync(join(npm, 'package.json'), 'old');
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		writeFileSync(join(npm, 'package.json'), 'new');
		await sealNpmRecovery(profile);
		const backup = join(profile, 'update-recovery');
		cpSync(join(backup, 'previous'), join(backup, 'staged'), { recursive: true });
		renameSync(npm, join(backup, 'failed'));
		const restored = await restoreNpmRecovery(profile);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'old');
		assert.equal(readFileSync(join(restored.archive, 'failed', 'package.json'), 'utf8'), 'new');
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});

test('a later change is preserved instead of being overwritten by recovery', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm');
		mkdirSync(npm);
		writeFileSync(join(npm, 'package.json'), 'old');
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		writeFileSync(join(npm, 'package.json'), 'updated');
		await sealNpmRecovery(profile);
		writeFileSync(join(npm, 'package.json'), 'changed later');
		await assert.rejects(() => restoreNpmRecovery(profile));
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'changed later');
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});

test('a sealed update is listed as pending and its snapshot is discarded on confirmation', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm');
		mkdirSync(npm);
		writeFileSync(join(npm, 'package.json'), 'old');
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		assert.equal(await pendingNpmRecovery(profile), undefined);
		writeFileSync(join(npm, 'package.json'), 'new');
		await sealNpmRecovery(profile);
		assert.deepEqual(await pendingNpmRecovery(profile), [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		await confirmNpmRecovery(profile);
		assert.equal(await pendingNpmRecovery(profile), undefined);
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});
