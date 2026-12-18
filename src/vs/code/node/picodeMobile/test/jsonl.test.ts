/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JsonlSplitter, serializeRecord } from '../jsonl.js';

test("splits complete records on LF", () => {
	const s = new JsonlSplitter();
	assert.deepEqual(s.push('{"a":1}\n{"b":2}\n'), ['{"a":1}', '{"b":2}']);
});

test("buffers a partial record across chunks", () => {
	const s = new JsonlSplitter();
	assert.deepEqual(s.push('{"a":'), []);
	assert.deepEqual(s.push("1}\n"), ['{"a":1}']);
});

test("strips a preceding CR", () => {
	const s = new JsonlSplitter();
	assert.deepEqual(s.push('{"a":1}\r\n'), ['{"a":1}']);
});

test("does not split on U+2028 / U+2029 inside a record", () => {
	const s = new JsonlSplitter();
	const record = JSON.stringify({ text: "a\u2028b\u2029c" });
	const lines = s.push(record + "\n");
	assert.equal(lines.length, 1);
	assert.deepEqual(JSON.parse(lines[0]), { text: "a\u2028b\u2029c" });
});

test("skips empty lines", () => {
	const s = new JsonlSplitter();
	assert.deepEqual(s.push('\n{"a":1}\n\n'), ['{"a":1}']);
});

test("flush returns an unterminated trailing record", () => {
	const s = new JsonlSplitter();
	s.push('{"a":1}');
	assert.deepEqual(s.flush(), ['{"a":1}']);
	assert.deepEqual(s.flush(), []);
});

test("serializeRecord ends with exactly one LF", () => {
	assert.equal(serializeRecord({ a: 1 }), '{"a":1}\n');
});
