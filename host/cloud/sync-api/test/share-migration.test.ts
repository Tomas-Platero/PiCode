/*
 * Moving a link made before R2 out of Firestore, without ever being able to lose the file:
 *
 *   node --test test/share-migration.test.ts
 */

import assert from "node:assert/strict";
import test from "node:test";

const { moveShareToR2 } = await import("../src/lib/share-migration.ts");

const BYTES = Buffer.from("an old shared file");

function steps(overrides: Record<string, unknown> = {}) {
  const log: string[] = [];
  let stored: Buffer | undefined;
  return {
    log,
    deps: {
      size: BYTES.length,
      readOld: async () => BYTES,
      writeNew: async (bytes: Buffer) => { log.push("write"); stored = bytes; },
      readNew: async () => stored!,
      markMoved: async () => { log.push("mark"); },
      removeNew: async () => { log.push("remove new"); },
      removeOld: async () => { log.push("remove old"); },
      ...overrides,
    },
  };
}

test("the old copy is removed only after the new one is written, checked and recorded", async () => {
  const { log, deps } = steps();
  await moveShareToR2(deps);
  assert.deepEqual(log, ["write", "mark", "remove old"]);
});

test("an incomplete old file is left exactly as it is", async () => {
  const { log, deps } = steps({ readOld: async () => BYTES.subarray(1) });
  await assert.rejects(moveShareToR2(deps), /incomplete/);
  assert.deepEqual(log, []);
});

test("a new copy that reads back different never replaces the old one", async () => {
  const { log, deps } = steps({ readNew: async () => Buffer.from("something else") });
  await assert.rejects(moveShareToR2(deps), /does not match/);
  assert.deepEqual(log, ["write"]);
});

test("a link deleted during the move does not leave its file behind", async () => {
  const { log, deps } = steps({ markMoved: async () => { throw new Error("gone"); } });
  await assert.rejects(moveShareToR2(deps), /gone/);
  assert.deepEqual(log, ["write", "remove new"]);
});
