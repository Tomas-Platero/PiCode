/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
* Minimal stand-in for `pi --mode rpc`, used by tests.
* Mimics: startup UI noise, request/response, an approval dialog during `prompt`,
* and exit on stdin close. `{type:"crash"}` exits with code 3.
*/
import { existsSync } from 'node:fs';
import { JsonlSplitter, serializeRecord } from '../jsonl.js';

const out = (record: Record<string, unknown>) => process.stdout.write(serializeRecord(record));

out({ type: 'extension_ui_request', id: 'boot', method: 'setStatus', statusKey: 'x', statusText: 'ready' });

const splitter = new JsonlSplitter();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk: string) => splitter.push(chunk).forEach(handle));
process.stdin.on('end', () => process.exit(0));

function providerReady(): boolean {
	const at = process.argv.indexOf('--provider-file');
	return at < 0 || existsSync(process.argv[at + 1]);
}

/** Set by `fork`, `clone` and `new_session`: like pi, the process moves on to another transcript. */
let movedTo: { file: string; name?: string } | undefined;
let moves = 0;

function sessionFile(): string | undefined {
	if (movedTo !== undefined) return movedTo.file;
	const at = process.argv.indexOf('--session-file');
	return at < 0 ? undefined : process.argv[at + 1];
}

function respond(msg: Record<string, any>, data: unknown = {}, success = true, error?: string) {
	out({ type: 'response', id: msg.id, command: msg.type, success, data, ...(error ? { error } : {}) });
}

function handle(line: string) {
	const msg = JSON.parse(line) as Record<string, any>;
	switch (msg.type) {
		case 'get_state': {
			// `--provider-file <path>`: pi reports its placeholder model until that file exists, like a profile with no provider yet.
			const file = sessionFile();
			respond(msg, { model: providerReady() ? { id: 'fake', provider: 'fake-provider' } : { id: 'unknown', provider: 'unknown' }, isStreaming: false, ...(file === undefined ? {} : { sessionFile: file, sessionId: 'fake-session' }), ...(movedTo?.name === undefined ? {} : { sessionName: movedTo.name }) });
			break;
		}
		case 'set_session_name':
			respond(msg);
			break;
		case 'fork':
		case 'clone':
		case 'new_session': {
			const cancelled = msg.entryId === 'cancel';
			const file = sessionFile();
			if (!cancelled && file !== undefined) {
				movedTo = { file: file.replace(/(-moved\d+)?\.jsonl$/, `-moved${++moves}.jsonl`), ...(msg.type === 'new_session' ? {} : { name: 'Copied name' }) };
			}
			respond(msg, { cancelled });
			break;
		}
		case 'prompt':
			respond(msg, { disposition: 'started' });
			out({ type: 'agent_start' });
			out({
				type: 'extension_ui_request',
				id: 'ui1',
				method: 'confirm',
				title: 'Allow dangerous command?',
				message: String(msg.message),
			});
			break;
		case 'extension_ui_response':
			if (msg.id === 'ui1') {
				const delta = msg.confirmed ? 'approved' : 'denied';
				out({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } });
				out({ type: 'agent_end' });
				out({ type: 'agent_settled', aborted: false });
			}
			break;
		case 'crash':
			process.exit(3);
		default:
			respond(msg, null, false, `unknown command: ${msg.type}`);
	}
}
