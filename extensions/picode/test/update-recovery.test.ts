import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { abandonRestoredEngineRecovery, beginEngineRecovery, beginNpmRecovery, beginRuntimeRecovery, classifyRecoveryResponse, confirmNpmRecovery, engineRecoveryNeedsResume, hasUpdatedExtensionError, pendingNpmRecovery, supersedeEngineRecovery, recoverEngineOnStartup, recoverNpmOnStartup, recoverRuntimeOnStartup, recoveryInterrupted, recoveryReadyForHost, restoreEngineRecovery, restoreNpmRecovery, failedVersions, rememberFailedVersions, restoreRuntimeRecovery, resumeEngineRecovery, runJoinedNpmUpdate, runRecoverableNpmUpdate, runRecoverableRuntimeUpdate, sealEngineRecovery, sealNpmRecovery, sealRuntimeRecovery, settleUnfinishedUpdates, withRecoveryLock } from '../src/update-recovery.ts';

test('only one window can restore the same profile at a time', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		await withRecoveryLock(profile, async () => {
			await assert.rejects(withRecoveryLock(profile, async () => undefined));
		});
		await withRecoveryLock(profile, async () => undefined);
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('different profiles cannot update the same engine concurrently', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const first = join(root, 'first'); const second = join(root, 'second'); const target = join(root, 'engram.exe');
		mkdirSync(first); mkdirSync(second);
		await withRecoveryLock(first, async () => {
			await assert.rejects(withRecoveryLock(second, async () => undefined, target));
		}, target);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('engine startup excludes updates from another profile', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const first = join(root, 'first'); const second = join(root, 'second'); const target = join(root, 'engram.exe');
		mkdirSync(first); mkdirSync(second);
		assert.equal(await recoverEngineOnStartup(first, target, async () => {
			await assert.rejects(withRecoveryLock(second, async () => undefined, target));
		}), false);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed runtime installation is restored before reporting failure', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		const result = await runRecoverableRuntimeUpdate(profile, runtime, '1.8.0', '1.9.0', async () => { writeFileSync(join(runtime, 'sdk.js'), 'broken'); return false; });
		assert.equal(result, false);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed runtime installation restores even if npm removed its directory', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		const result = await runRecoverableRuntimeUpdate(profile, runtime, '1.8.0', '1.9.0', async () => { rmSync(runtime, { recursive: true }); return false; });
		assert.equal(result, false);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('startup restores a runtime whose installation was interrupted', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		await beginRuntimeRecovery(profile, runtime, '1.8.0', '1.9.0');
		writeFileSync(join(runtime, 'sdk.js'), 'partial');
		assert.equal(await recoverRuntimeOnStartup(profile, runtime), true);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed memory engine start restores the previous executable and version', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const engine = join(root, 'engine');
		mkdirSync(profile); mkdirSync(engine);
		const binary = join(engine, 'engram.exe');
		writeFileSync(binary, 'old'); writeFileSync(join(engine, 'engram.version'), '3.7.2\n');
		await beginEngineRecovery(profile, binary, binary, '3.7.2', '3.8.0');
		writeFileSync(binary, 'new'); writeFileSync(join(engine, 'engram.version'), '3.8.0\n');
		await sealEngineRecovery(profile, binary);
		await restoreEngineRecovery(profile, binary);
		assert.equal(readFileSync(binary, 'utf8'), 'old');
		assert.equal(readFileSync(join(engine, 'engram.version'), 'utf8'), '3.7.2\n');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('engine recovery accepts a regular file beneath a Windows junction', { skip: process.platform !== 'win32' }, async t => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const real = join(root, 'real'); const alias = join(root, 'alias');
		mkdirSync(profile); mkdirSync(real);
		try { symlinkSync(real, alias, 'junction'); } catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'EPERM') { t.skip('Windows does not permit creating a junction here'); return; }
			throw error;
		}
		const binary = join(alias, 'engram.exe'); writeFileSync(binary, 'old'); writeFileSync(join(alias, 'engram.version'), '1.0.0');
		await beginEngineRecovery(profile, binary, binary, '1.0.0', '2.0.0');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('engine recovery rejects a symbolic link as the engine file', async t => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const real = join(root, 'engine.exe'); const link = join(root, 'link.exe');
		mkdirSync(profile); writeFileSync(real, 'old');
		try { symlinkSync(real, link, 'file'); } catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'EPERM') { t.skip('Symbolic links are not permitted here'); return; }
			throw error;
		}
		await assert.rejects(beginEngineRecovery(profile, link, link, '1.0.0', '2.0.0'), /Invalid engine recovery target/);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed first engine override leaves the bundled engine selected', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const engine = join(root, 'engine');
		mkdirSync(profile); mkdirSync(engine);
		const bundled = join(root, 'bundled.exe'); const target = join(engine, 'engram.exe');
		writeFileSync(bundled, 'bundled');
		await beginEngineRecovery(profile, bundled, target, '3.7.2', '3.8.0');
		writeFileSync(target, 'new'); writeFileSync(join(engine, 'engram.version'), '3.8.0\n');
		await sealEngineRecovery(profile, target);
		await restoreEngineRecovery(profile, target);
		assert.equal(readFileSync(bundled, 'utf8'), 'bundled');
		assert.throws(() => readFileSync(target, 'utf8'));
		assert.throws(() => readFileSync(join(engine, 'engram.version'), 'utf8'));
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed runtime startup restores its previous files from the profile', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile');
		const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime);
		writeFileSync(join(runtime, 'sdk.js'), 'old');
		await beginRuntimeRecovery(profile, runtime, '1.8.0', '1.9.0');
		writeFileSync(join(runtime, 'sdk.js'), 'new');
		await sealRuntimeRecovery(profile, runtime);
		await restoreRuntimeRecovery(profile, runtime);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('runtime recovery resumes after the updated directory was moved', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		await beginRuntimeRecovery(profile, runtime, '1.8.0', '1.9.0');
		writeFileSync(join(runtime, 'sdk.js'), 'new'); await sealRuntimeRecovery(profile, runtime);
		writeFileSync(join(profile, 'runtime-recovery', 'restore-id'), 'test');
		assert.equal(await recoveryInterrupted(profile, 'runtime'), true);
		cpSync(join(profile, 'runtime-recovery', 'previous'), `${runtime}.picode-restore-test`, { recursive: true });
		renameSync(runtime, `${runtime}.picode-failed-test`);
		await restoreRuntimeRecovery(profile, runtime);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('runtime recovery preserves and replaces an interrupted staging copy', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		await beginRuntimeRecovery(profile, runtime, '1.8.0', '1.9.0');
		writeFileSync(join(runtime, 'sdk.js'), 'new'); await sealRuntimeRecovery(profile, runtime);
		writeFileSync(join(profile, 'runtime-recovery', 'restore-id'), 'test');
		mkdirSync(`${runtime}.picode-restore-test`); writeFileSync(join(`${runtime}.picode-restore-test`, 'sdk.js'), 'partial');
		await restoreRuntimeRecovery(profile, runtime);
		assert.equal(readFileSync(join(runtime, 'sdk.js'), 'utf8'), 'old');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('engine recovery resumes after the new executable was moved', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const engine = join(root, 'engine');
		mkdirSync(profile); mkdirSync(engine);
		const target = join(engine, 'engram.exe'); const marker = join(engine, 'engram.version');
		writeFileSync(target, 'old'); writeFileSync(marker, 'old-version');
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
		writeFileSync(target, 'new'); writeFileSync(marker, 'new-version'); await sealEngineRecovery(profile, target);
		writeFileSync(join(profile, 'engine-recovery', 'restore-id'), 'test');
		assert.equal(await recoveryInterrupted(profile, 'engine'), true);
		cpSync(join(profile, 'engine-recovery', 'previous-target'), `${target}.picode-restore-test`);
		cpSync(join(profile, 'engine-recovery', 'previous-version'), `${marker}.picode-restore-test`);
		renameSync(target, `${target}.picode-failed-test`);
		await restoreEngineRecovery(profile, target);
		assert.equal(readFileSync(target, 'utf8'), 'old'); assert.equal(readFileSync(marker, 'utf8'), 'old-version');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('a failed engine installation permits another attempt only after the old files are restored', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const target = join(root, 'engram.exe');
		mkdirSync(profile); writeFileSync(target, 'old'); writeFileSync(join(root, 'engram.version'), 'old-version');
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
		writeFileSync(target, 'broken');
		await assert.rejects(abandonRestoredEngineRecovery(profile, target));
		writeFileSync(target, 'old'); await abandonRestoredEngineRecovery(profile, target);
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('an interrupted engine installation resumes from the saved profile on startup', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const target = join(root, 'engram.exe'); const marker = join(root, 'engram.version');
		mkdirSync(profile); writeFileSync(target, 'old'); writeFileSync(marker, 'old-version');
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
		renameSync(target, `${target}.bak`); writeFileSync(target, 'partial'); writeFileSync(marker, 'new-version');
		assert.equal(await engineRecoveryNeedsResume(profile), true);
		await resumeEngineRecovery(profile, target);
		assert.equal(readFileSync(target, 'utf8'), 'old'); assert.equal(readFileSync(marker, 'utf8'), 'old-version');
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('startup preserves the installer backup left after a completed engine installation', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const target = join(root, 'engram.exe'); const marker = join(root, 'engram.version');
		mkdirSync(profile); writeFileSync(target, 'old'); writeFileSync(marker, 'old-version');
		await beginEngineRecovery(profile, target, target, '1.0.0', '2.0.0');
		renameSync(target, `${target}.bak`); writeFileSync(target, 'new'); writeFileSync(marker, 'new-version');
		await sealEngineRecovery(profile, target);
		assert.equal(await recoverEngineOnStartup(profile, target), false);
		assert.equal(readFileSync(target, 'utf8'), 'new');
		assert.throws(() => readFileSync(`${target}.bak`));
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('only a successful first response confirms the update; its extension load error triggers recovery', () => {
	const packages = [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }];
	assert.equal(classifyRecoveryResponse({ role: 'assistant', stopReason: 'stop' }, packages, false), 'confirm');
	assert.equal(classifyRecoveryResponse({ role: 'assistant', stopReason: 'error', errorMessage: 'MODULE_NOT_FOUND: /profile/npm/node_modules/gentle-pi/lib/nan-provider.ts' }, packages, false), 'restore');
	assert.equal(classifyRecoveryResponse({ role: 'assistant', stopReason: 'error', errorMessage: 'HTTP 429 quota exceeded' }, packages, false), 'keep');
	assert.equal(classifyRecoveryResponse({ role: 'assistant', stopReason: 'stop' }, packages, true), 'keep');
	assert.equal(classifyRecoveryResponse({ role: 'assistant', stopReason: 'error', errorMessage: 'Cannot find module /picode/resources/pi-runtime/node_modules/example.js' }, [{ name: 'pi', from: '1.8.0', to: '1.9.0' }], false), 'restore');
	assert.equal(hasUpdatedExtensionError([{ path: '/profile/npm/node_modules/gentle-pi/extensions/x.ts', error: 'failed' }], packages), true);
	assert.equal(hasUpdatedExtensionError([{ path: '/profile/npm/node_modules/other/extensions/x.ts', error: 'failed' }], packages), false);
});

test('a package update never starts when its backup cannot be created', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		mkdirSync(join(profile, 'npm'));
		mkdirSync(join(profile, 'update-recovery'));
		let updates = 0;
		const result = await runRecoverableNpmUpdate(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }], async () => { updates++; return true; });
		assert.equal(result, false);
		assert.equal(updates, 0);
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('startup restores a package installation interrupted before sealing', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(npm); writeFileSync(join(npm, 'package.json'), 'old');
		const packages = [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }];
		await beginNpmRecovery(profile, packages); writeFileSync(join(npm, 'package.json'), 'partial');
		assert.deepEqual(await recoverNpmOnStartup(profile), packages);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'old');
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('startup resumes a package rollback interrupted while staging the backup', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(npm); writeFileSync(join(npm, 'package.json'), 'old');
		const packages = [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }];
		await beginNpmRecovery(profile, packages); writeFileSync(join(npm, 'package.json'), 'new'); await sealNpmRecovery(profile);
		const staged = join(profile, 'update-recovery', 'staged'); mkdirSync(staged); writeFileSync(join(staged, 'package.json'), 'partial');
		assert.deepEqual(await recoverNpmOnStartup(profile), packages);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'old');
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('a failed package installation restores its npm project if npm removed it', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(npm); writeFileSync(join(npm, 'package.json'), 'old');
		const result = await runRecoverableNpmUpdate(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }], async () => { rmSync(npm, { recursive: true }); return false; });
		assert.equal(result, false);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'old');
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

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
		assert.equal(await recoveryReadyForHost(profile, 'npm', 0), false);
		assert.equal(await recoveryReadyForHost(profile, 'npm', Number.MAX_SAFE_INTEGER), true);
		await confirmNpmRecovery(profile);
		assert.equal(await pendingNpmRecovery(profile), undefined);
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});

test('startup says it is restoring only when there is something to undo', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(npm); writeFileSync(join(npm, 'package.json'), 'old');
		const packages = [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }];
		let told = 0;
		await recoverNpmOnStartup(profile, () => told++);
		await beginNpmRecovery(profile, packages); writeFileSync(join(npm, 'package.json'), 'new'); await sealNpmRecovery(profile);
		await recoverNpmOnStartup(profile, () => told++);
		assert.equal(told, 0);
		await confirmNpmRecovery(profile);
		await beginNpmRecovery(profile, packages); writeFileSync(join(npm, 'package.json'), 'partial');
		await recoverNpmOnStartup(profile, () => told++);
		assert.equal(told, 1);
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('startup says it is restoring an interrupted runtime', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		mkdirSync(profile); mkdirSync(runtime); writeFileSync(join(runtime, 'sdk.js'), 'old');
		await beginRuntimeRecovery(profile, runtime, '1.8.0', '1.9.0'); writeFileSync(join(runtime, 'sdk.js'), 'partial');
		let told = 0;
		assert.equal(await recoverRuntimeOnStartup(profile, runtime, () => told++), true);
		assert.equal(told, 1);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

// A snapshot sealed by an earlier version has to keep matching, so the digest must not change.
test('the sealed digest covers every file in order, large ones included', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(join(npm, 'b'), { recursive: true });
		const files: [string, Buffer][] = [['a', Buffer.alloc(3 * 1024 * 1024, 1)], ...Array.from({ length: 150 }, (_, i): [string, Buffer] => [join('b', `f${String(i).padStart(3, '0')}`), Buffer.from(`file ${i}`)]), ['c', Buffer.from('last')]];
		for (const [name, content] of files) { writeFileSync(join(npm, name), content); }
		const expected = createHash('sha256');
		const add = (name: string, kind: 'd' | 'f') => expected.update(JSON.stringify([name, kind, statSync(join(npm, name)).size]));
		add('a', 'f'); expected.update(files[0][1]);
		add('b', 'd');
		for (const [name, content] of files.slice(1, -1)) { add(name, 'f'); expected.update(content); }
		add('c', 'f'); expected.update('last');
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]);
		await sealNpmRecovery(profile);
		assert.equal(JSON.parse(readFileSync(join(profile, 'update-recovery', 'pending.json'), 'utf8')).after, expected.digest('hex'));
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('an unfinished update is undone before the window starts', { skip: process.platform !== 'win32' }, async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const runtime = join(root, 'runtime');
		const npm = join(profile, 'npm'); mkdirSync(npm, { recursive: true }); mkdirSync(runtime); writeFileSync(join(npm, 'package.json'), 'old');
		let told = 0;
		assert.deepEqual(await settleUnfinishedUpdates(profile, runtime, () => told++), []);
		await beginNpmRecovery(profile, [{ name: 'gentle-pi', from: '5.1.0', to: '5.2.1' }]); writeFileSync(join(npm, 'package.json'), 'partial');
		await withRecoveryLock(profile, async () => {
			assert.deepEqual(await settleUnfinishedUpdates(profile, runtime, () => told++), []);
		});
		assert.deepEqual(await settleUnfinishedUpdates(profile, runtime, () => told++), ['gentle-pi']);
		assert.equal(readFileSync(join(npm, 'package.json'), 'utf8'), 'old');
		assert.equal(told, 1);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('an engine update nobody confirmed does not block the next one', async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const profile = join(root, 'profile'); const target = join(root, 'engram.exe');
		mkdirSync(profile); writeFileSync(target, '3.8.0'); writeFileSync(join(root, 'engram.version'), '3.8.0');
		await supersedeEngineRecovery(profile); // nothing pending
		await beginEngineRecovery(profile, target, target, '3.7.2', '3.8.0');
		await supersedeEngineRecovery(profile); // unfinished: kept for the next start
		await assert.rejects(beginEngineRecovery(profile, target, target, '3.8.0', '3.9.0'));
		await sealEngineRecovery(profile, target);
		writeFileSync(join(profile, 'engine-recovery', 'restore-id'), 'going-back');
		await supersedeEngineRecovery(profile); // a rollback already started: kept too
		await assert.rejects(beginEngineRecovery(profile, target, target, '3.8.0', '3.9.0'));
		rmSync(join(profile, 'engine-recovery', 'restore-id'));
		await supersedeEngineRecovery(profile);
		await beginEngineRecovery(profile, target, target, '3.8.0', '3.9.0');
		assert.equal(readFileSync(join(profile, 'engine-recovery', 'previous-engine'), 'utf8'), '3.8.0');
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('packages the person installed update one after another, and go back together', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		const npm = join(profile, 'npm'); mkdirSync(npm);
		const file = join(npm, 'package.json');
		const settings = JSON.stringify({ packages: ['npm:one', 'npm:two'] });
		writeFileSync(join(profile, 'settings.json'), settings);
		writeFileSync(file, 'start');
		const one = { name: 'one', from: '1.0.0', to: '1.1.0' }; const two = { name: 'two', from: '2.0.0', to: '2.1.0' };
		const write = (text: string, ok = true) => async () => { writeFileSync(file, text); return ok; };

		assert.equal(await runJoinedNpmUpdate(profile, [one], write('broken', false)), false);
		assert.equal(readFileSync(file, 'utf8'), 'start', 'a first one that fails goes back at once');
		assert.equal(await runJoinedNpmUpdate(profile, [one], write('one')), true);
		assert.equal(await runJoinedNpmUpdate(profile, [two], async () => false), false, 'npm undid it');
		assert.deepEqual(await pendingNpmRecovery(profile), [one], 'the one that worked is still waiting for its chat');
		assert.equal(await runJoinedNpmUpdate(profile, [two], write('one and two')), true);
		assert.deepEqual(await pendingNpmRecovery(profile), [one, two]);
		await restoreNpmRecovery(profile);
		assert.equal(readFileSync(file, 'utf8'), 'start');
		assert.deepEqual(JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8')), JSON.parse(settings));
	} finally { rmSync(profile, { recursive: true, force: true }); }
});

test('a version PiCode went back from is remembered', async () => {
	const profile = mkdtempSync(join(tmpdir(), 'picode-recovery-test-'));
	try {
		assert.deepEqual(await failedVersions(profile), {});
		await rememberFailedVersions(profile, []);
		await rememberFailedVersions(profile, [{ name: 'one', from: '1.0.0', to: '1.1.0' }]);
		await rememberFailedVersions(profile, [{ name: 'two', from: '2.0.0', to: '2.1.0' }, { name: 'one', from: '1.0.0', to: '1.2.0' }]);
		assert.deepEqual(await failedVersions(profile), { one: '1.2.0', two: '2.1.0' });
	} finally { rmSync(profile, { recursive: true, force: true }); }
});
