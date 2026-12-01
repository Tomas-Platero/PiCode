/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { channelSources, FRESH_FILE, HANDOFF_FILE, IChannelData, IImportHost, IMachinePaths, importChannels, installedChannelData, IStableData, RETIRED_CHANNELS, runImport, stableFeedUrl, takeMovedNote, writeHandoff } from '../picodeChannelMove.js';

/**
 * The move to one channel, as tests: a retired install's things come into stable, what stable
 * already has is never replaced, each install comes over once, and the bridge reads stable's feed.
 */
suite('PiCode channel move', () => {

	let root: string;
	let machine: IMachinePaths;
	let stable: IStableData;

	function write(file: string, content: string): void {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, content);
	}

	function experimental(): IChannelData {
		return installedChannelData(RETIRED_CHANNELS[0], machine);
	}

	/** A used experimental install: settings, storage, its encryption key, an extension and a chat. */
	function seedExperimental(): IChannelData {
		const source = experimental();
		write(join(source.userDataDir, 'User', 'settings.json'), '{"from":"experimental"}');
		write(join(source.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'experimental-state');
		write(join(source.userDataDir, 'Local State'), 'experimental-key');
		write(join(source.userDataDir, 'CachedData', 'x.bin'), 'cache');
		write(join(source.extensionsDir, 'acme.tool-1.0.0', 'package.json'), '{}');
		write(join(source.extensionsDir, 'extensions.json'), JSON.stringify([{
			identifier: { id: 'acme.tool' },
			version: '1.0.0',
			location: { $mid: 1, path: '/old/acme.tool-1.0.0', scheme: 'file' },
			relativeLocation: 'acme.tool-1.0.0',
		}]));
		write(join(source.piProfileDir, 'sessions', 'chat.jsonl'), 'hello');
		write(join(source.installDir!, 'unins000.exe'), '');
		return source;
	}

	setup(() => {
		root = mkdtempSync(join(tmpdir(), 'picode-channel-move-'));
		machine = { appData: join(root, 'Roaming'), localAppData: join(root, 'Local'), home: join(root, 'home') };
		stable = {
			userDataDir: join(machine.appData, 'PiCode'),
			extensionsDir: join(machine.home, '.picode', 'extensions'),
			piProfileDir: join(machine.localAppData, 'Programs', 'PiCode', 'data', 'pi-agent'),
		};
	});

	teardown(() => {
		rmSync(root, { recursive: true, force: true });
	});

	test('a fresh stable gets everything from an installed experimental, caches left behind', () => {
		seedExperimental();
		const result = importChannels(stable, channelSources(stable.userDataDir, machine));

		assert.deepStrictEqual(result.imported, ['PiCode Experimental']);
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'settings.json'), 'utf8'), '{"from":"experimental"}');
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'utf8'), 'experimental-state');
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'Local State'), 'utf8'), 'experimental-key');
		assert.strictEqual(existsSync(join(stable.userDataDir, 'CachedData')), false);
		assert.strictEqual(readFileSync(join(stable.piProfileDir, 'sessions', 'chat.jsonl'), 'utf8'), 'hello');
		assert.ok(existsSync(join(stable.extensionsDir, 'acme.tool-1.0.0', 'package.json')));
	});

	test('a move brings the gentle-pi tasks but not the session transport, which only works where it was made', () => {
		const source = seedExperimental();
		write(join(source.piProfileDir, 'gentle-agents', 'tasks', 'task.json'), '{}');
		write(join(source.piProfileDir, 'gentle-agents', 'transport', 'presence', 'record'), 'old');
		importChannels(stable, channelSources(stable.userDataDir, machine));

		assert.ok(existsSync(join(stable.piProfileDir, 'gentle-agents', 'tasks', 'task.json')));
		assert.strictEqual(existsSync(join(stable.piProfileDir, 'gentle-agents', 'transport')), false);
	});

	test('the extension list points at the copied folder', () => {
		seedExperimental();
		importChannels(stable, channelSources(stable.userDataDir, machine));

		const list = JSON.parse(readFileSync(join(stable.extensionsDir, 'extensions.json'), 'utf8'));
		assert.strictEqual(list.length, 1);
		assert.strictEqual(list[0].location.fsPath, join(stable.extensionsDir, 'acme.tool-1.0.0'));
		assert.strictEqual(list[0].location.scheme, 'file');
		assert.strictEqual(list[0].relativeLocation, 'acme.tool-1.0.0');
	});

	test('a stable already in use is set aside, whole, when the user moves to it; the moved copy comes over', () => {
		const source = seedExperimental();
		write(join(stable.userDataDir, 'User', 'settings.json'), '{"from":"stable"}');
		write(join(stable.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'stable-state');
		write(join(stable.userDataDir, 'Local State'), 'stable-key');
		write(join(stable.piProfileDir, 'settings.json'), 'stable-pi');
		writeHandoff(stable.userDataDir, source);

		assert.deepStrictEqual(importChannels(stable, channelSources(stable.userDataDir, machine)).imported, ['PiCode Experimental']);

		assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'settings.json'), 'utf8'), '{"from":"experimental"}');
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'utf8'), 'experimental-state');
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'Local State'), 'utf8'), 'experimental-key');
		assert.strictEqual(readFileSync(join(stable.piProfileDir, 'sessions', 'chat.jsonl'), 'utf8'), 'hello');
		assert.strictEqual(existsSync(join(stable.piProfileDir, 'settings.json')), false);
		const kept = `${stable.userDataDir} (before the move)`;
		assert.strictEqual(readFileSync(join(kept, 'User', 'settings.json'), 'utf8'), '{"from":"stable"}');
		assert.strictEqual(readFileSync(join(kept, 'Local State'), 'utf8'), 'stable-key');
		assert.strictEqual(readFileSync(join(`${stable.piProfileDir} (before the move)`, 'settings.json'), 'utf8'), 'stable-pi');
	});

	test('a second set-aside never overwrites the first', () => {
		const source = seedExperimental();
		write(join(`${stable.userDataDir} (before the move)`, 'old.txt'), 'first');
		write(join(stable.userDataDir, 'User', 'settings.json'), '{"from":"stable"}');
		writeHandoff(stable.userDataDir, source);

		importChannels(stable, channelSources(stable.userDataDir, machine));

		assert.strictEqual(readFileSync(join(`${stable.userDataDir} (before the move)`, 'old.txt'), 'utf8'), 'first');
		assert.strictEqual(readFileSync(join(`${stable.userDataDir} (before the move 2)`, 'User', 'settings.json'), 'utf8'), '{"from":"stable"}');
	});

	test('an extension stable already lists stays as it is', () => {
		seedExperimental();
		write(join(stable.extensionsDir, 'extensions.json'), JSON.stringify([{ identifier: { id: 'ACME.tool' }, relativeLocation: 'acme.tool-2.0.0' }]));

		importChannels(stable, channelSources(stable.userDataDir, machine));

		const list = JSON.parse(readFileSync(join(stable.extensionsDir, 'extensions.json'), 'utf8'));
		assert.deepStrictEqual(list.map((entry: { relativeLocation: string }) => entry.relativeLocation), ['acme.tool-2.0.0']);
		assert.strictEqual(existsSync(join(stable.extensionsDir, 'acme.tool-1.0.0')), false);
	});

	test('a stable already in use ignores what an old install left behind, unless the user moved it', () => {
		seedExperimental();
		write(join(stable.userDataDir, 'User', 'settings.json'), '{"from":"stable"}');

		assert.deepStrictEqual(channelSources(stable.userDataDir, machine), []);
	});

	test('the hand-off stays until its copy has come over', () => {
		writeHandoff(stable.userDataDir, experimental());
		importChannels(stable, []);

		assert.ok(existsSync(join(stable.userDataDir, HANDOFF_FILE)));
	});

	test('an extension stable already lists keeps its version; new ones come over', () => {
		const source = seedExperimental();
		write(join(source.extensionsDir, 'other.ext-1.0.0', 'package.json'), '{}');
		write(join(source.extensionsDir, 'extensions.json'), JSON.stringify([
			{ identifier: { id: 'a.a' }, relativeLocation: 'acme.tool-1.0.0' },
			{ identifier: { id: 'b.b' }, relativeLocation: 'other.ext-1.0.0' },
		]));
		write(join(stable.extensionsDir, 'extensions.json'), JSON.stringify([{ identifier: { id: 'A.a' }, relativeLocation: 'a.a-1' }]));

		importChannels(stable, channelSources(stable.userDataDir, machine));

		const list = JSON.parse(readFileSync(join(stable.extensionsDir, 'extensions.json'), 'utf8'));
		assert.deepStrictEqual(list.map((entry: { relativeLocation: string }) => entry.relativeLocation), ['a.a-1', 'other.ext-1.0.0']);
		assert.strictEqual(existsSync(join(stable.extensionsDir, 'acme.tool-1.0.0')), false);
	});

	suite('at start-up', () => {

		function host(running: Set<number>): IImportHost & { slept: number } {
			const result = {
				slept: 0,
				isRunning: (pid: number) => running.has(pid),
				sleep: (ms: number) => { result.slept += ms; },
				log: () => { /* quiet */ },
			};
			return result;
		}

		test('the gentle-pi session transport a move copied is taken away once, so gentle-pi creates it again private', () => {
			const transport = join(stable.piProfileDir, 'gentle-agents', 'transport', 'presence', 'record');
			write(transport, 'copied');
			write(join(stable.piProfileDir, 'gentle-agents', 'tasks', 'task.json'), '{}');

			runImport(stable, machine, host(new Set()));
			assert.strictEqual(existsSync(join(stable.piProfileDir, 'gentle-agents', 'transport')), false);
			assert.ok(existsSync(join(stable.piProfileDir, 'gentle-agents', 'tasks', 'task.json')));

			// gentle-pi created it again, as it should: later starts leave it alone.
			write(transport, 'own');
			runImport(stable, machine, host(new Set()));
			assert.strictEqual(readFileSync(transport, 'utf8'), 'own');
		});

		test('the gentle-pi session transport is left alone while stable itself is open', () => {
			const transport = join(stable.piProfileDir, 'gentle-agents', 'transport', 'presence', 'record');
			write(transport, 'live');
			write(join(stable.userDataDir, 'code.lock'), '555');

			runImport(stable, machine, host(new Set([555])));
			assert.strictEqual(readFileSync(transport, 'utf8'), 'live');
		});

		test('nothing is copied while stable itself is open (a second launch)', () => {
			seedExperimental();
			write(join(stable.userDataDir, 'code.lock'), '555');

			assert.deepStrictEqual(runImport(stable, machine, host(new Set([555]))).imported, []);
			assert.strictEqual(existsSync(join(stable.userDataDir, 'User')), false);
		});

		test('an open install the user did not move is left for later, without waiting', () => {
			const source = seedExperimental();
			write(join(source.userDataDir, 'code.lock'), '777');
			const h = host(new Set([777]));

			assert.deepStrictEqual(runImport(stable, machine, h).imported, []);
			assert.strictEqual(h.slept, 0);
			assert.ok(existsSync(join(stable.userDataDir, FRESH_FILE)));
		});

		test('the moved copy is waited for, and if it is still open it comes over on a later start, over what stable wrote meanwhile', () => {
			const source = { ...seedExperimental(), pid: 4242 };
			writeHandoff(stable.userDataDir, source);
			const running = new Set([4242]);

			assert.deepStrictEqual(runImport(stable, machine, host(running), 1000).imported, []);
			assert.ok(existsSync(join(stable.userDataDir, HANDOFF_FILE)));

			// Stable ran meanwhile and wrote its own, empty, state.
			write(join(stable.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'stable-empty');
			write(join(stable.userDataDir, 'Local State'), 'stable-key');
			running.clear();

			assert.deepStrictEqual(runImport(stable, machine, host(running)).imported, ['PiCode Experimental']);
			assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'globalStorage', 'state.vscdb'), 'utf8'), 'experimental-state');
			assert.strictEqual(readFileSync(join(stable.userDataDir, 'Local State'), 'utf8'), 'experimental-key');
			assert.strictEqual(existsSync(join(stable.userDataDir, FRESH_FILE)), false);
			assert.strictEqual(existsSync(join(stable.userDataDir, HANDOFF_FILE)), false);
		});
	});

	test('each install comes over once, even if stable later deletes what it brought', () => {
		seedExperimental();
		importChannels(stable, channelSources(stable.userDataDir, machine));
		rmSync(join(stable.userDataDir, 'User', 'settings.json'));

		assert.deepStrictEqual(channelSources(stable.userDataDir, machine), []);
	});

	test('with nothing retired on the machine there is nothing to do', () => {
		assert.deepStrictEqual(channelSources(stable.userDataDir, machine), []);
		assert.deepStrictEqual(importChannels(stable, []).imported, []);
	});

	test('the hand-off names a portable copy, is read first and is removed after the import', () => {
		const portable: IChannelData = {
			name: 'PiCode Beta',
			userDataDir: join(root, 'portable', 'data', 'user-data'),
			extensionsDir: join(root, 'portable', 'data', 'extensions'),
			piProfileDir: join(root, 'portable', 'data', 'pi-agent'),
			pid: 4242,
		};
		write(join(portable.userDataDir, 'User', 'settings.json'), '{"from":"beta"}');
		writeHandoff(stable.userDataDir, portable);

		const sources = channelSources(stable.userDataDir, machine);
		assert.deepStrictEqual(sources.map(source => [source.name, source.pid]), [['PiCode Beta', 4242]]);

		importChannels(stable, sources);
		assert.strictEqual(readFileSync(join(stable.userDataDir, 'User', 'settings.json'), 'utf8'), '{"from":"beta"}');
		assert.strictEqual(existsSync(join(stable.userDataDir, HANDOFF_FILE)), false);
	});

	test('stable says once where it came from, with the old uninstaller when there is one', () => {
		const source = seedExperimental();
		importChannels(stable, channelSources(stable.userDataDir, machine));

		assert.deepStrictEqual(takeMovedNote(stable.userDataDir), { from: 'PiCode Experimental', uninstaller: join(source.installDir!, 'unins000.exe') });
		assert.strictEqual(takeMovedNote(stable.userDataDir), undefined);
	});

	test('the bridge reads the stable feed of the same server, user setup', () => {
		assert.deepStrictEqual(stableFeedUrl('https://www.getpicode.app/api/feed/experimental/updates', 'x64'), {
			url: 'https://www.getpicode.app/api/feed/master/updates/stable/win32/x64/user/latest.json',
			updateUrl: 'https://www.getpicode.app/api/feed/master/updates',
			feedPath: 'stable/win32/x64/user',
		});
		assert.strictEqual(stableFeedUrl('https://www.getpicode.app/api/feed/master/updates', 'x64'), undefined);
	});
});
