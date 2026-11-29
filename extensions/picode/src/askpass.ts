/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Passwords for pi's commands, asked in the editor (VS Code 1.148's shell authentication, PiCode's
 * way). When a command pi runs needs a password, a passphrase or a yes/no — `git` over https, `ssh`,
 * `sudo -A` — it calls the askpass helper (`askpass/picode-askpass.js`), which asks this window
 * through a local channel only this window knows (a random pipe name and a random token). The
 * window asks the person in a masked box; the answer goes back to that program only. It never
 * reaches pi, the model, the chat or a log.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';

/** The largest question a program may send: prompts are one line. */
const MAX_REQUEST = 8 * 1024;

export type AskKind = 'secret' | 'text';

/** A question that asks for something secret is answered in a masked box. */
export function askKind(prompt: string): AskKind {
	return /pass(word|phrase)|pin\b|token|secret|otp|verification code/i.test(prompt) ? 'secret' : 'text';
}

export interface AskpassEndpoint {
	readonly pipe: string;
	readonly token: string;
}

/**
 * The variables that make `git`, `ssh` and `sudo -A` ask through the helper. `node` is the editor's
 * own binary, run as Node by the helper's wrapper.
 */
export function askpassEnv(endpoint: AskpassEndpoint, helperDir: string, node: string, platform: NodeJS.Platform = process.platform): Record<string, string> {
	const wrapper = path.join(helperDir, platform === 'win32' ? 'picode-askpass.cmd' : 'picode-askpass.sh');
	return {
		PICODE_ASKPASS_PIPE: endpoint.pipe,
		PICODE_ASKPASS_TOKEN: endpoint.token,
		PICODE_ASKPASS_NODE: node,
		GIT_ASKPASS: wrapper,
		SSH_ASKPASS: wrapper,
		// ssh only uses SSH_ASKPASS without a terminal when told to (OpenSSH 8.4+).
		SSH_ASKPASS_REQUIRE: 'force',
		SUDO_ASKPASS: wrapper,
	};
}

/** Where the channel lives: a named pipe on Windows, a socket in a private folder elsewhere. */
function newPipe(platform: NodeJS.Platform): string {
	const name = `picode-askpass-${randomBytes(12).toString('hex')}`;
	if (platform === 'win32') {
		return `\\\\.\\pipe\\${name}`;
	}
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-askpass-'));
	fs.chmodSync(folder, 0o700);
	return path.join(folder, 'sock');
}

function sameToken(expected: string, given: unknown): boolean {
	if (typeof given !== 'string') {
		return false;
	}
	const a = Buffer.from(expected);
	const b = Buffer.from(given);
	return a.length === b.length && timingSafeEqual(a, b);
}

export interface AskpassServer extends AskpassEndpoint {
	dispose(): void;
}

/**
 * Listens for the helper. Each connection sends one line `{ token, prompt }` and gets back one line
 * `{ answer }`, or `{ cancelled: true }` when the person cancels or the token is wrong.
 */
export async function startAskpassServer(ask: (prompt: string, kind: AskKind) => Promise<string | undefined>, platform: NodeJS.Platform = process.platform): Promise<AskpassServer> {
	const token = randomBytes(32).toString('hex');
	const pipe = newPipe(platform);
	const server = net.createServer(socket => {
		let buffer = '';
		let handled = false;
		const reply = (value: object) => {
			socket.end(`${JSON.stringify(value)}\n`);
		};
		socket.setEncoding('utf8');
		socket.on('error', () => { /* the program went away; nothing to answer */ });
		socket.on('data', chunk => {
			if (handled) {
				return;
			}
			buffer += chunk;
			if (buffer.length > MAX_REQUEST) {
				handled = true;
				reply({ cancelled: true });
				return;
			}
			const end = buffer.indexOf('\n');
			if (end < 0) {
				return;
			}
			handled = true;
			let request: { token?: unknown; prompt?: unknown } = {};
			try {
				request = JSON.parse(buffer.slice(0, end));
			} catch {
				// Not a request: refused below.
			}
			if (!sameToken(token, request.token) || typeof request.prompt !== 'string') {
				reply({ cancelled: true });
				return;
			}
			const prompt = request.prompt.trim() || 'Password:';
			void ask(prompt, askKind(prompt)).then(
				answer => reply(answer === undefined ? { cancelled: true } : { answer }),
				() => reply({ cancelled: true }),
			);
		});
	});
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(pipe, () => {
			server.off('error', reject);
			resolve();
		});
	});
	return {
		pipe,
		token,
		dispose: () => {
			server.close();
			if (platform !== 'win32') {
				fs.rmSync(path.dirname(pipe), { recursive: true, force: true });
			}
		},
	};
}
