/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIRROR_READ_ONLY, MirrorSession } from '../mirrorSession.js';
import type { EditorChatCall } from '../editorChat.js';
import type { BridgeSession, LoggedEvent } from '../session.js';

function line(record: unknown): string {
	return JSON.stringify(record) + '\n';
}

async function waitFor(condition: () => boolean, ms = 3000): Promise<void> {
	const deadline = Date.now() + ms;
	while (!condition()) {
		if (Date.now() > deadline) throw new Error('timed out');
		await new Promise((r) => setTimeout(r, 10));
	}
}

function makeMirror(file: string, extra: { pollMs?: number; logLimit?: number; onInfoChange?: (session: BridgeSession) => void; onPrompt?: (text: string) => Promise<boolean>; onChat?: (call: EditorChatCall) => Promise<unknown> } = {}) {
	return new MirrorSession({ id: 'm1', cwd: process.cwd(), file, pollMs: 20, ...extra });
}

test('starts from the transcript records, answers get_messages and tails new messages without spawning pi', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
	try {
		const file = join(dir, 'a.jsonl');
		writeFileSync(
			file,
			line({ type: 'session', id: '11111111-aaaa', cwd: process.cwd() }) +
			line({ type: 'message', message: { role: 'user', content: 'old question' } }) +
			line({ type: 'message', message: { role: 'assistant', content: [{ type: 'text', text: 'old answer' }], stopReason: 'stop' } }),
		);
		const mirror = makeMirror(file);
		const seen: LoggedEvent[] = [];
		mirror.subscribe((entry) => seen.push(entry));
		mirror.start();

		const info = mirror.info();
		assert.equal(info.sessionId, 'm1');
		assert.equal(info.name, 'old question');
		assert.equal(info.running, false);
		assert.equal(info.exited, false);
		assert.equal(info.owner, 'editor');
		assert.equal(info.lastSeq, 0);
		assert.equal(mirror.restartIfIdle(), false);

		const history = await mirror.proc.request({ type: 'get_messages' });
		assert.equal(history.success, true);
		assert.equal(history.command, 'get_messages');
		const messages = (history.data as { messages: { role: string }[] }).messages;
		assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant']);

		// The editor's chat appends a new assistant message while the phone watches.
		appendFileSync(file, line({ type: 'message', message: { role: 'assistant', content: [{ type: 'text', text: 'from the editor' }], stopReason: 'stop' } }));
		await waitFor(() => seen.length >= 2);
		assert.equal(seen[0].seq, 1);
		assert.equal(seen[0].event.type, 'message_start');
		assert.equal(seen[1].seq, 2);
		assert.equal(seen[1].event.type, 'message_end');
		const ended = seen[1].event.message as { role: string; content: { text: string }[] };
		assert.equal(ended.role, 'assistant');
		assert.equal(ended.content[0].text, 'from the editor');
		assert.equal(mirror.info().lastSeq, 2);

		const rest = await mirror.proc.request({ type: 'get_messages' });
		assert.equal((rest.data as { messages: unknown[] }).messages.length, 3);

		// A line still being written waits for its newline and is not parsed half way.
		const second = line({ type: 'message', message: { role: 'user', content: 'half question' } });
		appendFileSync(file, second.slice(0, 20));
		await new Promise((r) => setTimeout(r, 80));
		assert.equal(seen.length, 2, 'a half-written line is ignored');
		appendFileSync(file, second.slice(20));
		await waitFor(() => seen.length >= 4);
		assert.equal(seen[2].event.type, 'message_start');
		assert.equal(seen[3].event.type, 'message_end');
		assert.equal((seen[3].event.message as { content: string }).content, 'half question');
		assert.equal(mirror.info().name, 'old question', 'the first user question keeps naming the conversation');

		// Replay and `since` behave like a normal session.
		const subscription = mirror.subscribe(() => { }, 2);
		assert.equal(subscription.gap, false);
		assert.deepEqual(subscription.replay.map((entry) => entry.seq), [3, 4]);
		subscription.unsubscribe();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a name from session_info is used and a rename reaches the reporter', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
	try {
		const file = join(dir, 'b.jsonl');
		writeFileSync(
			file,
			line({ type: 'session', id: '22222222-bbbb', cwd: process.cwd() }) +
			line({ type: 'session_info', name: 'Named in PiCode' }) +
			line({ type: 'message', message: { role: 'user', content: 'another question' } }),
		);
		const changes: string[] = [];
		const mirror = makeMirror(file, { onInfoChange: (session) => changes.push(session.name ?? '') });
		mirror.start();
		assert.equal(mirror.name, 'Named in PiCode');
		assert.deepEqual(changes, [], 'the initial read is not a live change');

		appendFileSync(file, line({ type: 'session_info', name: 'Renamed in PiCode' }));
		await waitFor(() => mirror.name === 'Renamed in PiCode');
		assert.deepEqual(changes, ['Renamed in PiCode']);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('writing commands are refused with a chat notice when no PiCode chat takes the message', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
	try {
		const file = join(dir, 'c.jsonl');
		writeFileSync(file, line({ type: 'session', id: '33333333-cccc', cwd: process.cwd() }) + line({ type: 'message', message: { role: 'user', content: 'hello' } }));
		const mirror = makeMirror(file);
		const seen: LoggedEvent[] = [];
		mirror.subscribe((entry) => seen.push(entry));
		mirror.start();

		for (const type of ['prompt', 'steer', 'follow_up']) {
			const before = seen.length;
			const response = await mirror.proc.request({ type, message: 'x' });
			assert.equal(response.success, false);
			assert.equal(response.error, MIRROR_READ_ONLY);
			assert.match(String(response.error), /Could not hand/);
			assert.equal(seen.length, before + 1);
			assert.equal(seen[seen.length - 1].event.type, 'message_end');
			const notice = seen[seen.length - 1].event.message as { role: string; stopReason: string; errorMessage: string };
			assert.equal(notice.role, 'assistant');
			assert.equal(notice.stopReason, 'error');
			assert.equal(notice.errorMessage, MIRROR_READ_ONLY);
		}

		const beforeState = seen.length;
		for (const type of ['get_state', 'set_model', 'compact']) {
			const response = await mirror.proc.request({ type });
			assert.equal(response.success, false);
			assert.equal(seen.length, beforeState, `no event for ${type}`);
		}
		mirror.proc.write({ type: 'extension_ui_response', id: 'x' });
		mirror.announceApprovalResolved('x');

		mirror.proc.stop();
		const afterStop = seen.length;
		appendFileSync(file, line({ type: 'message', message: { role: 'assistant', content: [{ type: 'text', text: 'late' }] } }));
		await new Promise((r) => setTimeout(r, 80));
		assert.equal(seen.length, afterStop, 'nothing is read after stop');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a message written to a held conversation is handed to the PiCode chat that owns it', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
	try {
		const file = join(dir, 'd.jsonl');
		writeFileSync(file, line({ type: 'session', id: '44444444-dddd', cwd: process.cwd() }) + line({ type: 'message', message: { role: 'user', content: 'hello' } }));
		const handed: string[] = [];
		const mirror = makeMirror(file, { onPrompt: async (text) => { handed.push(text); return true; } });
		const seen: LoggedEvent[] = [];
		mirror.subscribe((entry) => seen.push(entry));
		mirror.start();

		const before = seen.length;
		for (const type of ['prompt', 'steer', 'follow_up']) {
			const response = await mirror.proc.request({ type, message: `from the phone ${type}` });
			assert.equal(response.success, true);
			assert.equal(response.command, type);
		}
		assert.deepEqual(handed, ['from the phone prompt', 'from the phone steer', 'from the phone follow_up']);
		assert.equal(seen.length, before, 'an accepted message adds no error notice');

		// An empty message is refused without asking the editor.
		const empty = await mirror.proc.request({ type: 'prompt', message: '   ' });
		assert.equal(empty.success, false);
		assert.equal(handed.length, 3);

		// A chat that did not take the message answers no and the phone gets the notice.
		const refused = makeMirror(file, { onPrompt: async () => false });
		const seenRefused: LoggedEvent[] = [];
		refused.subscribe((entry) => seenRefused.push(entry));
		refused.start();
		const answer = await refused.proc.request({ type: 'prompt', message: 'nobody home' });
		assert.equal(answer.success, false);
		assert.equal(answer.error, MIRROR_READ_ONLY);
		assert.equal(seenRefused[seenRefused.length - 1].event.type, 'message_end');

		mirror.proc.stop();
		refused.proc.stop();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a rename and the usage come from the PiCode chat, without paths and without touching the transcript', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
	try {
		const file = join(dir, 'chat.jsonl');
		const before = line({ type: 'session', id: '66666666-ffff', cwd: process.cwd() }) + line({ type: 'message', message: { role: 'user', content: 'hello' } });
		writeFileSync(file, before);
		const calls: EditorChatCall[] = [];
		let answer: unknown = true;
		const mirror = makeMirror(file, { onChat: async (call) => { calls.push(call); return answer; } });
		mirror.start();

		assert.equal((await mirror.proc.request({ type: 'set_session_name', name: ' New\nname ' })).success, true);
		assert.deepEqual(calls, [{ kind: 'rename', name: 'New name' }]);
		assert.equal((await mirror.proc.request({ type: 'set_session_name', name: '   ' })).success, false);
		assert.equal((await mirror.proc.request({ type: 'set_session_name', name: 7 })).success, false);
		assert.equal(calls.length, 1, 'an empty name is refused here');
		answer = false;
		assert.equal((await mirror.proc.request({ type: 'set_session_name', name: 'Other' })).success, false);

		answer = { sessionFile: 'C:/private/a.jsonl', totalMessages: 3, cost: 0.25, tokens: { input: 10, total: 40, note: 'x' }, contextUsage: { tokens: null, contextWindow: 200000, percent: null } };
		const stats = await mirror.proc.request({ type: 'get_session_stats' });
		assert.equal(stats.success, true);
		assert.deepEqual(stats.data, { totalMessages: 3, cost: 0.25, tokens: { input: 10, total: 40 }, contextUsage: { contextWindow: 200000 } });
		answer = undefined;
		assert.equal((await mirror.proc.request({ type: 'get_session_stats' })).success, false);
		assert.equal(readFileSync(file, 'utf8'), before);
		mirror.proc.stop();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
