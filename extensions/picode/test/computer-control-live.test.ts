import * as assert from 'assert';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COMPUTER_ACTION_TOOL, COMPUTER_SCREENSHOT_TOOL, COMPUTER_WINDOWS_TOOL, computerControlExtension, type ComputerResult } from '../src/computer-control.ts';
import { createComputerHelper } from '../src/computer-helper.ts';

/**
 * End to end, on Windows, with a window of our own (test/fixtures/computer-test-window.cs): the real
 * helper, the real tools, a window covered by another one, and a check that the person's own desktop
 * (the window in front and the mouse) is not touched. Nothing else on the screen is used.
 *
 * These need a non-elevated interactive desktop: PiCode blocks elevated windows by design, so the
 * hosted runner sets PICODE_SKIP_LIVE=1 and skips them.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const live = process.platform === 'win32' && process.env.PICODE_SKIP_LIVE !== '1';
const csc = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const ps = (command: string) => spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).stdout.trim();
const user32 = `Add-Type -Name N -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();'; Add-Type -AssemblyName System.Windows.Forms;`;
const foreground = () => ps(`${user32} $h=[U.N]::GetForegroundWindow(); $p=0; Add-Type -Name M -Namespace U -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(System.IntPtr h, System.Text.StringBuilder t, int n);' -ErrorAction SilentlyContinue; $t=New-Object System.Text.StringBuilder 100; [U.M]::GetWindowText($h,$t,100) | Out-Null; "$($h.ToInt64()) $($t.ToString())"`);
const cursor = () => {
	const [x, y] = ps(`${user32} $c=[System.Windows.Forms.Cursor]::Position; "$($c.X),$($c.Y)"`).split(',').map(Number);
	return { x, y };
};
/** The person may be using the mouse while this runs, so it is not compared with where it was: it must not be on the test window. */
const awayFrom = (point: { x: number; y: number }, box: { x: number; y: number; width: number; height: number }) => point.x < box.x || point.x > box.x + box.width || point.y < box.y || point.y > box.y + box.height;

/** The test windows may take a moment to let go of their folder; the system cleans the temp folder anyway. */
async function tidy(folder: string): Promise<void> {
	await sleep(500);
	try { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* left to the system */ }
}

function readState(file: string): Record<string, string> {
	return Object.fromEntries(readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
}

test('a chat types and presses in a covered window while the real desktop stays untouched', { skip: !live || !existsSync(csc), timeout: 120_000 }, async () => {
	const folder = mkdtempSync(path.join(tmpdir(), 'picode-live-'));
	const exe = path.join(folder, 'computer-testwindow.exe');
	const build = spawnSync(csc, ['-nologo', '-target:winexe', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', `-out:${exe}`, path.join(here, 'fixtures', 'computer-test-window.cs')], { encoding: 'utf8' });
	assert.strictEqual(build.status, 0, build.stdout);
	const state = path.join(folder, 'state.txt');
	const kids: ChildProcess[] = [];
	const helper = createComputerHelper(path.join(here, '..', 'computer'), () => 'Stop', () => undefined);
	try {
		kids.push(spawn(exe, [state, '300', '200', '340', '330', 'form']));
		await sleep(1500);
		// An orange window lies over it: the real mouse could not reach it.
		kids.push(spawn(exe, [path.join(folder, 'cover.txt'), '280', '180', '400', '400', 'cover']));
		await sleep(1000);

		const answers: string[] = [];
		const tools = new Map<string, (params: unknown) => Promise<ComputerResult>>();
		computerControlExtension({
			enabled: () => true,
			helper,
			ask: async title => { answers.push(title); return 'Allow'; },
			labels: { allow: 'Allow', deny: 'Don\'t allow', askUse: app => `use ${app}`, askView: app => `view ${app}`, askInput: app => `input ${app}`, using: app => `using ${app}`, working: app => `working ${app}`, looking: app => `looking ${app}` },
		}).factory({
			on: () => undefined,
			getActiveTools: () => [],
			setActiveTools: () => undefined,
			registerTool: tool => tools.set(tool.name, params => tool.execute('id', params, undefined, undefined, { model: { input: ['text', 'image'] } })),
		});
		const call = (name: string, params: unknown = {}) => tools.get(name)!(params);
		const text = (result: ComputerResult) => result.content.map(part => part.type === 'text' ? part.text : '[image]').join('\n');

		const list = text(await call(COMPUTER_WINDOWS_TOOL));
		assert.doesNotMatch(list, /PiCode test window/, 'titles stay hidden before the yes');
		const id = Number((await helper.request<{ windows: { window: number; title: string }[] }>('windows')).windows.find(one => one.title === 'PiCode test window')!.window);

		const before = { foreground: foreground() };
		const look = await call(COMPUTER_SCREENSHOT_TOOL, { window: id });
		assert.match(text(look), /\[image\]/, 'the covered window still shows its own picture');
		const seen = text(look).split('\n').filter(line => line.startsWith('{"element"')).map(line => JSON.parse(line) as { element: number; name: string });
		const element = (name: string) => seen.find(one => one.name === name)!.element;

		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'type', element: element('Notes'), text: 'hello\nworld' })), /^Done/);
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'type', element: element('Name'), text: 'Ada' })), /^Done/);
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'click', element: element('Save') })), /^Done/);
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'click', element: element('I agree') })), /^Done/);
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'click', element: element('Pad') })), /^Done/, 'a control UI Automation cannot press takes the message route');

		const after = readState(state);
		assert.strictEqual(after.notes, 'hello\\r\\nworld');
		assert.strictEqual(after.who ?? after.name, 'Ada');
		assert.strictEqual(after.clicks, '1');
		assert.strictEqual(after.agree, '1');
		assert.strictEqual(after.pads, '1');
		assert.strictEqual(foreground(), before.foreground, 'the window in front is still the person\'s');
		assert.ok(awayFrom(cursor(), { x: 300, y: 200, width: 340, height: 330 }), 'the real mouse was not taken to the window');
		assert.deepStrictEqual(answers, ['view computer-testwindow'].slice(0, 0).concat(['use computer-testwindow']));

		// A password box is never typed into, and a shortcut needs the real keyboard.
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'type', element: element('(password field)'), text: 'nope' })), /password/);
		assert.strictEqual(readState(state).secret, '');
		assert.match(text(await call(COMPUTER_ACTION_TOOL, { window: id, action: 'key', keys: 'ctrl+s' })), /cannot be used while PiCode works in the background/);
		assert.deepStrictEqual(answers, ['use computer-testwindow'], 'nothing asked for the real keyboard on its own');
	} finally {
		helper.dispose();
		for (const kid of kids) { kid.kill(); }
		await tidy(folder);
	}
});

test('an own-drawn window says it cannot be used in the background and is left alone', { skip: !live || !existsSync(csc), timeout: 120_000 }, async () => {
	const folder = mkdtempSync(path.join(tmpdir(), 'picode-live-'));
	const exe = path.join(folder, 'computer-testwindow.exe');
	assert.strictEqual(spawnSync(csc, ['-nologo', '-target:winexe', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', `-out:${exe}`, path.join(here, 'fixtures', 'computer-test-window.cs')]).status, 0);
	const kid = spawn(exe, [path.join(folder, 'own.txt'), '300', '200', '400', '300', 'own']);
	const helper = createComputerHelper(path.join(here, '..', 'computer'), () => 'Stop', () => undefined);
	try {
		await sleep(1500);
		const mine = (await helper.request<{ windows: { window: number; pid: number; title: string }[] }>('windows')).windows.find(one => one.title === 'PiCode own-drawn test window')!;
		await helper.request('look', { window: mine.window, pid: mine.pid, since: Date.now(), mode: 'background', shot: 0 });
		const before = { foreground: foreground() };
		await assert.rejects(helper.request('click', { window: mine.window, pid: mine.pid, since: Date.now(), mode: 'background', x: 50, y: 50 }), (error: Error & { code?: string }) => error.code === 'background-unsupported');
		await assert.rejects(helper.request('type', { window: mine.window, pid: mine.pid, since: Date.now(), mode: 'background', text: 'x' }));
		assert.strictEqual(foreground(), before.foreground);
		assert.ok(awayFrom(cursor(), { x: 300, y: 200, width: 400, height: 300 }));
	} finally {
		helper.dispose();
		kid.kill();
		await tidy(folder);
	}
});

test('PiCode stops when the window it was using closes', { skip: !live || !existsSync(csc), timeout: 120_000 }, async () => {
	const folder = mkdtempSync(path.join(tmpdir(), 'picode-live-'));
	const exe = path.join(folder, 'computer-testwindow.exe');
	assert.strictEqual(spawnSync(csc, ['-nologo', '-target:winexe', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', `-out:${exe}`, path.join(here, 'fixtures', 'computer-test-window.cs')]).status, 0);
	const state = path.join(folder, 'state.txt');
	const first = spawn(exe, [state, '300', '200', '340', '330', 'form']);
	const second = spawn(exe, [path.join(folder, 'two.txt'), '700', '200', '340', '330', 'form']);
	const helper = createComputerHelper(path.join(here, '..', 'computer'), () => 'Stop', () => undefined);
	try {
		await sleep(1800);
		const windows = (await helper.request<{ windows: { window: number; pid: number; title: string }[] }>('windows')).windows.filter(one => one.title === 'PiCode test window');
		assert.strictEqual(windows.length, 2);
		const since = Date.now();
		const [a, b] = windows;
		await helper.request('look', { window: a.window, pid: a.pid, since, mode: 'background', shot: 0, banner: 'working' });
		(a.pid === first.pid ? first : second).kill();
		await sleep(900);
		await assert.rejects(helper.request('look', { window: b.window, pid: b.pid, since, mode: 'background', shot: 0, banner: 'working' }), /closed or became another program/);
		// A new message from the person lifts it.
		await helper.request('look', { window: b.window, pid: b.pid, since: Date.now() + 1, mode: 'background', shot: 0, banner: 'working' });
	} finally {
		helper.dispose();
		first.kill();
		second.kill();
		await tidy(folder);
	}
});
