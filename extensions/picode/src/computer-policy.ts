/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Which windows PiCode may look at or use (docs/CONTROL-DEL-PC.md). Decided here, in the editor, from
 * what Windows says about the window; never by the model or by anything written on screen.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export interface ComputerWindow {
	readonly window: number;
	readonly pid: number;
	/** The program's name, lower case and without `.exe`. */
	readonly app: string;
	readonly title: string;
	/** The window class. */
	readonly kind: string;
	/** Run as administrator, or Windows would not say. */
	readonly elevated: boolean;
	/** The program carries an anti-cheat (it loads one or sits beside one): a game. Older helpers say nothing. */
	readonly anticheat?: boolean;
}

/** `blocked` is never seen or touched; `view` is seen but never clicked or typed into. */
export type ComputerTier = 'blocked' | 'view' | 'full';

/** PiCode and other assistants (their permission cards), secrets and Windows' own security. */
const BLOCKED = /^(?:picode.*|claude|chatgpt|codex|antigravity|copilot|startmenuexperiencehost|searchhost|searchapp|shellexperiencehost|keepass.*|1password|bitwarden|lastpass|dashlane|nordpass|protonpass|enpass|keeper.*|consent|credentialuibroker|logonui|lockapp|credwiz|securityhealth.*|sechealthui|regedit|mmc)$/;
/** Anti-cheat services and the clients of games that run one: nothing a program does to them is safe for the player. */
const ANTICHEAT_APPS = /^(?:easyanticheat.*|eosanticheat.*|beclient.*|beservice|battleye.*|vgc|vgtray|vanguard.*|riotclient.*|valorant.*|leagueclient.*|league of legends|faceit.*|esea.*|xigncode.*|gameguard.*|npggnt.*|nprotect.*|pnkbstr.*|punkbuster.*|equ8.*|anticheatexpert.*|mhyprot.*|fortniteclient.*)$/;
/** Window classes of game engines: a game draws itself, and acting on one is never PiCode's to do. */
const GAME_KINDS = /^(?:UnityWndClass|UnrealWindow|SDL_app|GLFW\d+|Valve001|CryENGINE|Direct3DWindowClass|RiotWindowClass|LWJGL|Respawn001|GameMakerWindowClass|YYGameMakerYY|Godot|RGSS Player|OgreGLWindow|FNA_GAME|raylib window)$/;
const BROWSERS = /^(?:chrome|msedge|firefox|brave|opera|vivaldi|arc|iexplore|chromium|librewolf|waterfox|zen|thorium)$/;
/** Where typing runs commands: terminals, editors with one inside, and remote desktops. */
const VIEW_ONLY = /^(?:windowsterminal|wt|cmd|powershell|pwsh|conhost|openconsole|mintty|alacritty|wezterm.*|hyper|tabby|putty|bash|code|code - insiders|code - oss|code-oss|kiro|trae|positron|void|warp|cursor|windsurf|vscodium|devenv|idea64|pycharm64|webstorm64|rider64|zed|powershell_ise|conemu.*|cmder|kitty|wsl|wslhost|ubuntu.*|debian|kali.*|ghostty|rio|wave|nu|systemsettings|taskmgr|mstsc|vmconnect|teamviewer|anydesk|parsecd)$/;
const CONSOLE_KINDS = /^(?:ConsoleWindowClass|CASCADIA_HOSTING_WINDOW_CLASS)$/;

export function computerTier(window: ComputerWindow): ComputerTier {
	const app = window.app.toLowerCase();
	// An unnamed program cannot be judged.
	if (app === '' || window.elevated || window.anticheat === true || BLOCKED.test(app) || ANTICHEAT_APPS.test(app) || GAME_KINDS.test(window.kind)) {
		return 'blocked';
	}
	// Explorer also draws the taskbar and the desktop, and its dialogs include "Run": only its folder
	// windows are used.
	if (BROWSERS.test(app) || VIEW_ONLY.test(app) || CONSOLE_KINDS.test(window.kind) || (app === 'explorer' && window.kind !== 'CabinetWClass')) {
		return 'view';
	}
	return 'full';
}
