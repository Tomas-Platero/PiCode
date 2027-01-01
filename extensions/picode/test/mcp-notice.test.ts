import * as assert from 'assert';
import { test } from 'node:test';
import { mcpNotice, mcpNoticeLine, mcpNoticeRow } from '../src/mcp-notice.ts';

const line = (...servers: string[]) => {
	const notice = mcpNotice(`MCP servers need attention:\n${servers.join('\n')}\nRun /mcp to fix.`);
	assert.ok(notice);
	return mcpNoticeLine(notice, 'picode.mcp.signInServer', 'open.connectors');
};
const VIEW = '[View connectors](command:open.connectors?%5B%22servers%22%5D)';

test('a list of broken servers is one sentence with its count', () => {
	assert.equal(line('docs: failed: spawn npx ENOENT', 'paid: failed: MCP request timed out after 60000ms', 'files: failed'), `3 connectors aren't working. ${VIEW}`);
});

test('a single broken server is named, without the raw error', () => {
	assert.equal(line('firebase: failed: MCP request timed out after 60000ms'), `firebase isn't working. ${VIEW}`);
});

test('a single sign-in is one click away', () => {
	assert.equal(line('sentry: needs sign-in'), `sentry needs you to sign in. [Sign in](command:picode.mcp.signInServer?%5B%22sentry%22%5D) ${VIEW}`);
});

test('several of both read as two sentences', () => {
	assert.equal(line('a: needs sign-in', 'b: unauthorized (401)', 'c: failed', 'd: disabled'), `2 connectors aren't working. 2 connectors need you to sign in. ${VIEW}`);
});

test('a name is text, never markdown', () => {
	assert.ok(line('my_[srv]: failed').startsWith("my\\_\\[srv\\] isn't working."));
});

test('other notices are not redrawn', () => {
	assert.strictEqual(mcpNotice('Something else happened'), undefined);
	assert.strictEqual(mcpNotice('MCP servers need attention:\nRun /mcp to fix.'), undefined);
});

test('what pi may write for a sign-in', () => {
	assert.deepEqual(['needs sign-in', 'unauthorized (401)', 'login required', 'failed', 'disabled'].map(raw => mcpNoticeRow('a', raw).needsSignIn), [true, true, true, false, false]);
});

test('the same set of servers has the same key, whatever the order pi listed them in', () => {
	const a = mcpNotice('MCP servers need attention:\nsentry: needs sign-in\nvercel: needs sign-in');
	const b = mcpNotice('MCP servers need attention:\nvercel: needs sign-in\nsentry: needs sign-in');
	assert.ok(a && b);
	assert.equal(a.key, b.key);
});

test('a server that works with a remark about its tools is not one that fails', () => {
	const remark = 'docs: search only reachable from codemode (parameter names providers reject)';
	assert.deepEqual(mcpNotice(`MCP servers need attention:\n${remark}\nRun /mcp to fix.`)?.rows, []);
	assert.equal(line(remark, 'files: failed'), `files isn't working. ${VIEW}`);
});
