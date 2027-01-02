/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Runs the real data-folder code of code.iss, and the real inno_updater, inside a tiny installer:
// no state an interrupted update can leave behind may lose the agent's profile, or block updates.
// Usage: node --test build/win32/update-data.test.mjs (Windows only)

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const windows = process.platform === 'win32';
const options = { skip: windows ? false : 'Windows only', timeout: 90_000 };
let root, setup, app;

function between(text, from, to) {
	const start = text.indexOf(from);
	const end = text.indexOf(to, start);
	assert.ok(start >= 0 && end > start, `code.iss no longer has: ${from}`);
	return text.slice(start, end);
}

before(() => {
	if (!windows) {
		return;
	}
	root = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-inno-'));
	app = path.join(root, 'app');
	const iss = fs.readFileSync(path.join(import.meta.dirname, 'code.iss'), 'utf8').replace(/\r\n/g, '\n');
	fs.writeFileSync(path.join(root, 'payload.txt'), 'new');
	fs.writeFileSync(path.join(root, 'toy.iss'), `[Setup]
AppName=PiCodeUpdateDataTest
AppVersion=1
DefaultDirName=${app}
PrivilegesRequired=lowest
CreateUninstallRegKey=no
OutputDir=${root}
OutputBaseFilename=toy
[Files]
Source: "payload.txt"; DestDir: "{code:GetDestDir}"; DestName: "Toy.exe"; Flags: ignoreversion
[UninstallDelete]
Type: filesandordirs; Name: "{app}\\_"
[Code]
function IsBackgroundUpdate(): Boolean;
begin
  Result := ExpandConstant('{param:update|false}') <> 'false';
end;
function IsNotBackgroundUpdate(): Boolean;
begin
  Result := not IsBackgroundUpdate();
end;
function CancelFileExists(): Boolean;
begin
  Result := False;
end;
function GetDestDir(Value: string): string;
begin
  if IsBackgroundUpdate() then Result := ExpandConstant('{app}\\_') else Result := ExpandConstant('{app}');
end;
${between(iss, 'function SetParkedDataAside', 'procedure CurStepChanged')}
procedure CurStepChanged(CurStep: TSetupStep);
var
  Code: Integer;
begin
${between(iss, '  if CurStep = ssInstall then', '  if CurStep = ssPostInstall then')}
  if (CurStep = ssPostInstall) and IsBackgroundUpdate() then begin
    if not StashDataFolder() then
      Log('TEST update skipped')
    else if ExpandConstant('{param:cut|no}') = 'no' then begin
      if ExpandConstant('{param:swap|yes}') = 'yes' then
        Exec('${path.join(import.meta.dirname, 'inno_updater.exe')}', ExpandConstant('"{app}\\Toy.exe" true "Updating"'), '', SW_HIDE, ewWaitUntilTerminated, Code);
      RestoreDataFolder();
    end;
  end;
end;
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
${between(iss, '  if CurUninstallStep = usUninstall then', '  if not CurUninstallStep = usUninstall then')}
end;
`);
	const iscc = path.join(path.dirname(path.dirname(createRequire(import.meta.url).resolve('innosetup'))), 'bin', 'ISCC.exe');
	execFileSync(iscc, ['/Q', path.join(root, 'toy.iss')], { stdio: 'pipe' });
	setup = path.join(root, 'toy.exe');
});

after(() => root && fs.rmSync(root, { recursive: true, force: true }));

beforeEach(() => windows && fs.rmSync(app, { recursive: true, force: true }));

function write(file, content) {
	const target = path.join(app, file);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, content);
}

/** Every file left in the install folder that holds `content`. */
function holding(content) {
	return fs.readdirSync(app, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf8') === content)
		.map(entry => path.relative(app, path.join(entry.parentPath, entry.name)).replace(/recovered\\[\d-]+/, 'recovered\\*'));
}

function run(...args) {
	const log = path.join(root, 'toy.log');
	execFileSync(setup, ['/VERYSILENT', '/SUPPRESSMSGBOXES', `/LOG=${log}`, ...args], { timeout: 80_000 });
	return fs.readFileSync(log, 'utf8');
}

const chat = 'data\\pi-agent\\chat.jsonl';
const recovered = 'data\\recovered\\*\\pi-agent\\chat.jsonl';

test('an ordinary update keeps the data and swaps the version', options, () => {
	write('Toy.exe', 'old');
	write(chat, 'mine');
	run('/update=1');
	assert.deepEqual(holding('mine'), [chat]);
	assert.deepEqual(holding('new'), ['Toy.exe']);
	assert.equal(fs.existsSync(path.join(app, '_')), false);
});

test('cut after parking, not opened since: the next update brings the data back', options, () => {
	write('Toy.exe', 'old');
	write(chat, 'mine');
	run('/update=1', '/cut=yes');
	assert.deepEqual(holding('mine'), [`_\\${chat}`]);
	run('/update=1');
	assert.deepEqual(holding('mine'), [chat]);
	assert.deepEqual(holding('new'), ['Toy.exe']);
});

test('two copies: the update goes ahead and both are kept', options, () => {
	write('Toy.exe', 'old');
	write(chat, 'current');
	write(`_\\${chat}`, 'parked');
	const log = run('/update=1');
	assert.doesNotMatch(log, /TEST update skipped/);
	assert.deepEqual(holding('new'), ['Toy.exe']);
	assert.deepEqual(holding('current'), [chat]);
	assert.deepEqual(holding('parked'), [recovered]);
});

test('the swap does not happen: the data goes back', options, () => {
	write('Toy.exe', 'old');
	write(chat, 'mine');
	run('/update=1', '/swap=no');
	assert.deepEqual(holding('mine'), [chat]);
	assert.deepEqual(holding('old'), ['Toy.exe']);
});

test('installing over an unfinished update brings the data back', options, () => {
	write(`_\\${chat}`, 'mine');
	run();
	assert.deepEqual(holding('mine'), [chat]);
});

test('installing over two copies keeps both', options, () => {
	write(chat, 'current');
	write(`_\\${chat}`, 'parked');
	run();
	assert.deepEqual(holding('current'), [chat]);
	assert.deepEqual(holding('parked'), [recovered]);
});

test('leftovers of an unfinished update do not reach the new version', options, () => {
	write('Toy.exe', 'old');
	write(chat, 'mine');
	write('_\\stale.dll', 'stale');
	write('_\\resources\\stale.js', 'stale');
	run('/update=1');
	assert.deepEqual(holding('stale'), []);
	assert.deepEqual(holding('mine'), [chat]);
});

/** The uninstaller copies itself elsewhere and returns, so its own file going away is the end. */
async function uninstall() {
	const file = path.join(app, 'unins000.exe');
	execFileSync(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES'], { timeout: 80_000 });
	for (let i = 0; i < 100 && fs.existsSync(file); i++) {
		await new Promise(resolve => setTimeout(resolve, 200));
	}
	assert.equal(fs.existsSync(file), false);
}

test('uninstalling after an unfinished update keeps the data', options, async () => {
	run();
	write(`_\\${chat}`, 'mine');
	await uninstall();
	assert.deepEqual(holding('mine'), [chat]);
});

test('uninstalling with two copies keeps both', options, async () => {
	run();
	write(chat, 'current');
	write(`_\\${chat}`, 'parked');
	await uninstall();
	assert.deepEqual(holding('current'), [chat]);
	assert.deepEqual(holding('parked'), [recovered]);
});
