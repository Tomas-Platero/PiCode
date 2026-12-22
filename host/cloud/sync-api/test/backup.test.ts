/** The database copy keeps what it was given, types included. */

import assert from "node:assert/strict";
import test from "node:test";

import { backupKey, openBackup, packBackup } from "../src/lib/backup.ts";

test("a copy opens back with its bytes and dates", () => {
  const when = new Date("2026-12-22T10:00:00.000Z");
  const docs = [{ path: "users/a/sync/x", data: { content: Buffer.from([1, 2, 3]), created: { toDate: () => when }, plan: "pro", list: [1, null] } }];
  assert.deepEqual(openBackup(packBackup(docs)), [{ path: "users/a/sync/x", data: { content: Buffer.from([1, 2, 3]), created: when, plan: "pro", list: [1, null] } }]);
});

test("each day has its own copy", () => {
  assert.equal(backupKey(Date.UTC(2026, 11, 22, 4)), "backups/2026-12-22.bin");
});
