/*
 * The ref that arrives in a path segment, tested as a pure function.
 *
 * Older PiCode builds stored the `ETag` header verbatim and later used it as a path segment, so
 * the server sees `"<uuid>"`. The quotes are HTTP delimiters, not part of the ref the store minted.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { normalizeRefParam, REF_PATTERN } from "../src/lib/contract.ts";

const ref = "ba9245d4-6980-4239-905b-28fc45d81c1f";

test("a quoted ETag becomes the bare ref", () => {
  assert.equal(normalizeRefParam(`"${ref}"`), ref);
});

test("a weakened ETag also loses its framing", () => {
  assert.equal(normalizeRefParam(`W/"${ref}"`), ref);
});

test("a bare ref is left alone", () => {
  assert.equal(normalizeRefParam(ref), ref);
  assert.equal(normalizeRefParam(`  ${ref}  `), ref);
});

test("something that is not a ref still fails the check", () => {
  assert.ok(!REF_PATTERN.test(normalizeRefParam('"not a ref!"')));
});
