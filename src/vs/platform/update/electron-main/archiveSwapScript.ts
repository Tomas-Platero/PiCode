/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { basename, dirname, join } from 'node:path';

/** What to run to start the swap script; it returns at once and the script goes on by itself. */
export interface IArchiveSwapCommand {
	readonly command: string;
	readonly args: string[];
	readonly options: { readonly windowsHide: true; readonly stdio: 'ignore'; readonly cwd: string };
}

/**
 * How the swap script is started, so that it outlives the editor without holding its folder.
 *
 * A plain child fails twice. Windows closes it when the editor quits (Node keeps its children in a
 * job that ends with it), and it inherits the files Electron keeps open inside the app folder, so the
 * script itself stops Windows from moving that folder. `detached` solves only the first, and shows a
 * console. So PowerShell starts it through the shell, which passes no open files on, in a hidden
 * window. Run it with `spawnSync`: when it returns, the script no longer depends on the editor.
 *
 * `cwd` is the folder above the app. The editor's own working folder is the app folder, and Windows
 * refuses to move a folder some process is working in.
 */
export function archiveSwapCommand(scriptPath: string): IArchiveSwapCommand {
	return {
		command: join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
		// By name, not by path: `cmd` reads symbols such as `&` in a path, and the name has none. With
		// `.\\`, because Windows can be set not to run programs from the working folder by name alone.
		args: ['-NoProfile', '-NonInteractive', '-Command', [
			`$start = New-Object Diagnostics.ProcessStartInfo('cmd.exe', '/d /c .\\${basename(scriptPath)}')`,
			// Through the shell. Not `Start-Process`, which cannot start in a folder with brackets in its name.
			'$start.UseShellExecute = $true',
			`$start.WindowStyle = 'Hidden'`,
			'$start.WorkingDirectory = [Environment]::CurrentDirectory',
			'[void][Diagnostics.Process]::Start($start)',
		].join('; ')],
		options: { windowsHide: true, stdio: 'ignore', cwd: dirname(scriptPath) },
	};
}

/**
 * Where the swap script lives: beside the app, outside both folders it moves. The temporary folder
 * will not do, because a portable copy keeps its own in `data/tmp`, inside the app.
 */
export function archiveSwapScriptPath(appDir: string, pid: number): string {
	return join(dirname(appDir), `picode-update-${pid}.cmd`);
}

/**
 * The batch script that swaps a staged portable build into place once the
 * running one has quit. Everything is baked in: the folder being replaced, the
 * staged copy beside it, the executable's name and the process to wait for.
 *
 * The portable profile (`data/`) moves across, so nothing the owner keeps is
 * still in the old folder when it is deleted. Whatever happens, the script ends
 * by leaving one build open, and deletes itself.
 */
export function archiveSwapScript(appDir: string, stagingDir: string, exeName: string, pid: number, healthTries = 60, version = '', current = ''): string {
	// A percent sign is the one character a quoted `set` would still expand.
	const literal = (value: string) => value.replaceAll('%', '%%');
	const isCommit = (value: string) => /^[\w.-]+$/.test(value);
	return [
		'@echo off',
		'rem PiCode portable self-update: waits for the editor to quit, moves the',
		'rem staged build into place (the portable profile moves across) and starts it.',
		// The paths below are UTF-8: without this, a folder with accents is not found.
		'chcp 65001 >nul',
		// No delayed expansion: it would eat the exclamation marks of a path.
		'setlocal disabledelayedexpansion',
		`set "OLD=${literal(appDir)}"`,
		`set "NEW=${literal(stagingDir)}"`,
		`set "PID=${pid}"`,
		`set "EXE=${literal(exeName)}"`,
		':wait',
		// Windows' own tools by full path: a machine with Git's `usr\\bin` first in PATH would
		// run GNU `find` here, which is a different program and fails.
		'"%SystemRoot%\\System32\\tasklist.exe" /FI "PID eq %PID%" 2>nul | "%SystemRoot%\\System32\\find.exe" "%PID%" >nul',
		'if errorlevel 1 goto quit',
		'ping -n 2 127.0.0.1 >nul',
		'goto wait',
		':quit',
		'set /a TRIES=0',
		':swap',
		'move /y "%OLD%" "%OLD%.old" >nul 2>&1',
		'if not errorlevel 1 goto place',
		'set /a TRIES+=1',
		'if %TRIES% lss 30 (',
		'  ping -n 2 127.0.0.1 >nul',
		'  goto swap',
		')',
		'goto fail',
		':place',
		'move /y "%NEW%" "%OLD%" >nul 2>&1',
		'if errorlevel 1 goto fail',
		// The profile is the one thing that must arrive: a child process outliving
		// the editor (a crashpad, a GPU helper killed with it) holds a file inside
		// data/ for a while, so this move retries as patiently as the swap does.
		'set /a DTRIES=0',
		':data',
		'if not exist "%OLD%.old\\data" goto start',
		'move /y "%OLD%.old\\data" "%OLD%\\data" >nul 2>&1',
		'if not errorlevel 1 goto start',
		'set /a DTRIES+=1',
		'if %DTRIES% lss 30 (',
		'  ping -n 2 127.0.0.1 >nul',
		'  goto data',
		')',
		// Never open the new build without the person's profile: it would look empty, and the
		// old build, with the profile still inside, would then be deleted.
		'move /y "%OLD%" "%NEW%" >nul 2>&1',
		'goto fail',
		':start',
		// The new build has to prove it started: it deletes `update-verify` and writes
		// `data\\.update-ok` once its window has been up for a few seconds. Until then the old
		// build stays beside it, and if the proof never comes the old one is put back.
		'del "%OLD%\\data\\.update-ok" >nul 2>&1',
		'echo pending> "%OLD%\\update-verify"',
		'start "" "%OLD%\\%EXE%"',
		'set /a HTRIES=0',
		':health',
		'if exist "%OLD%\\data\\.update-ok" goto healthy',
		'set /a HTRIES+=1',
		`if %HTRIES% geq ${healthTries} goto rollback`,
		'ping -n 4 127.0.0.1 >nul',
		'goto health',
		':healthy',
		'del "%OLD%\\data\\.update-ok" >nul 2>&1',
		// What the person kept in this folder is not part of any build: it goes across before the old
		// one is deleted, and if something cannot be moved the old folder stays.
		'set "KEEP="',
		`for /f "delims=" %%F in ('dir /b /a "%OLD%.old" 2^>nul') do if /i not "%%F"=="update-verify" if not exist "%OLD%\\%%F" move "%OLD%.old\\%%F" "%OLD%\\%%F" >nul 2>&1 || set "KEEP=1"`,
		'if not defined KEEP rd /s /q "%OLD%.old" >nul 2>&1',
		'del "%~f0" & exit /b 0',
		':rollback',
		'rem The new build never came up: stop it, then bring back the profile and the old build.',
		// Only what runs from this folder: another PiCode on the computer has the same name.
		'"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -Command "Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($env:OLD + [char]92, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force" >nul 2>&1',
		'ping -n 4 127.0.0.1 >nul',
		'set /a BTRIES=0',
		':back',
		'if not exist "%OLD%\\data" goto restore',
		'move /y "%OLD%\\data" "%OLD%.old\\data" >nul 2>&1',
		'if not errorlevel 1 goto restore',
		'set /a BTRIES+=1',
		'if %BTRIES% lss 30 (',
		'  ping -n 2 127.0.0.1 >nul',
		'  goto back',
		')',
		// The profile is still in the new build's folder: nothing is deleted, and that build is
		// opened again, because going back without the profile would lose it.
		'start "" "%OLD%\\%EXE%"',
		'del "%~f0" & exit /b 1',
		':restore',
		'move /y "%OLD%" "%OLD%.bad" >nul 2>&1',
		'move /y "%OLD%.old" "%OLD%" >nul 2>&1',
		// `stagedUpdate.ts` reads which build failed, so it does not take the person back to it on its own.
		...(isCommit(version) ? [`>"%OLD%\\data\\.update-failed" echo ${version}`] : []),
		'start "" "%OLD%\\%EXE%"',
		'rd /s /q "%OLD%.bad" >nul 2>&1',
		'del "%~f0" & exit /b 1',
		':fail',
		'rem The old build goes back where it was and opens again, so nobody is left without PiCode.',
		'if not exist "%OLD%\\%EXE%" move /y "%OLD%.old" "%OLD%" >nul 2>&1',
		// An installed copy that reads this updates with its installer, which can close what holds the folder.
		...(isCommit(current) ? [`>"%OLD%\\data\\.update-not-placed" echo ${current}`] : []),
		'start "" "%OLD%\\%EXE%"',
		'del "%~f0" & exit /b 1',
		'',
	].join('\r\n');
}
