/*
 * Shared links: a Pro account publishes one file it made with pi and gets a link anyone can open.
 * The policy (which files, how big, how many, how the bytes are split for Firestore and how they
 * are served back) has no Firestore in it, so it runs with no credentials:
 *
 *   node --test test/share-policy.test.ts
 */

import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

// The library imports its siblings without an extension (the Next.js way); under plain node
// they resolve to their `.ts` file.
register(
  "data:text/javascript," +
    encodeURIComponent(
      "export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (s.startsWith('.') && !s.endsWith('.ts')) return next(s + '.ts', c); throw e; } }",
    ),
);

const { assertMayShare,
  MAX_SHARE_BYTES,
  MAX_SHARES_PER_USER,
  SHARE_CHUNK_BYTES,
  isShareId,
  joinChunks,
  newShareId,
  rawHeaders,
  splitChunks,
  validateShare, MAX_COMMENTS_PER_SHARE, validateComment } = await import("../src/lib/share-policy.ts");

test("a document or a picture can be shared; code and unknown types cannot", () => {
  assert.equal(validateShare({ name: "plan.md", size: 10, existing: 0 }).contentType, "text/markdown; charset=utf-8");
  assert.equal(validateShare({ name: "cat.PNG", size: 10, existing: 0 }).contentType, "image/png");
  assert.equal(validateShare({ name: "page.html", size: 10, existing: 0 }).contentType, "text/html; charset=utf-8");
  assert.throws(() => validateShare({ name: "main.ts", size: 10, existing: 0 }), { status: 415 });
  assert.throws(() => validateShare({ name: "", size: 10, existing: 0 }), { status: 400 });
});

test("an empty file, a file over the limit and one share too many are refused", () => {
  assert.throws(() => validateShare({ name: "a.md", size: 0, existing: 0 }), { status: 400 });
  assert.throws(() => validateShare({ name: "a.md", size: MAX_SHARE_BYTES + 1, existing: 0 }), { status: 413 });
  assert.doesNotThrow(() => validateShare({ name: "a.md", size: MAX_SHARE_BYTES, existing: 0 }));
  assert.throws(() => validateShare({ name: "a.md", size: 1, existing: MAX_SHARES_PER_USER }), { status: 429 });
});

test("the name keeps only what a file name may hold", () => {
  assert.equal(validateShare({ name: "../../etc/report.pdf", size: 1, existing: 0 }).name, "report.pdf");
  assert.equal(validateShare({ name: "C:\\Users\\me\\brief.docx", size: 1, existing: 0 }).name, "brief.docx");
  assert.equal(validateShare({ name: "a\u0000b\r\n.md", size: 1, existing: 0 }).name, "ab.md");
});

test("a share id is long and random", () => {
  const one = newShareId();
  const two = newShareId();
  assert.match(one, /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(one, two);
  assert.ok(isShareId(one));
  assert.ok(!isShareId(".."));
  assert.ok(!isShareId("__x__"));
});

test("bytes split into chunks that fit a Firestore document and join back the same", () => {
  const bytes = Buffer.alloc(SHARE_CHUNK_BYTES * 2 + 17, 7);
  bytes[SHARE_CHUNK_BYTES] = 1;
  const chunks = splitChunks(bytes);
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every(chunk => chunk.length <= SHARE_CHUNK_BYTES));
  assert.ok(SHARE_CHUNK_BYTES < 1_000_000);
  assert.deepEqual(joinChunks(chunks), bytes);
});

test("raw content is served sandboxed: no script reaches the site, no type sniffing", () => {
  const headers = rawHeaders({ name: "page.html", contentType: "text/html; charset=utf-8", size: 5 }, false);
  assert.match(headers["Content-Security-Policy"], /\bsandbox\b/);
  assert.doesNotMatch(headers["Content-Security-Policy"], /allow-same-origin/);
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Content-Type"], "text/html; charset=utf-8");
  assert.equal(headers["X-Robots-Tag"], "noindex");
  assert.match(headers["Content-Disposition"], /^inline; filename="page.html"/);
  assert.match(rawHeaders({ name: "page.html", contentType: "text/html", size: 5 }, true)["Content-Disposition"], /^attachment;/);
  // A PDF opens in the browser's viewer (a sandbox would block it) but still runs nothing of ours.
  const pdf = rawHeaders({ name: "a.pdf", contentType: "application/pdf", size: 5 }, false);
  assert.match(pdf["Content-Security-Policy"], /default-src 'none'/);
  // A page may use a CDN's styles and scripts: its origin is opaque, so that reaches nothing of ours.
  assert.match(headers["Content-Security-Policy"], /default-src 'self' https:/);
  // RFC 5987: the encoded name escapes what encodeURIComponent leaves.
  assert.match(rawHeaders({ name: "it's (1).md", contentType: "text/markdown", size: 1 }, false)["Content-Disposition"], /filename\*=UTF-8''it%27s%20%281%29\.md$/);
  assert.equal(pdf["X-Content-Type-Options"], "nosniff");
});

test("a comment needs words, keeps a valid point and cuts a long name", () => {
  assert.deepEqual(validateComment({ text: "  Bigger title  ", author: "Ana\n Ruiz", x: 0.5, y: 0.25 }, 0), { text: "Bigger title", author: "Ana Ruiz", x: 0.5, y: 0.25 });
  assert.deepEqual(validateComment({ text: "ok", x: 4, y: 0.2 }, 0), { text: "ok", author: "", x: null, y: null });
  assert.equal(validateComment({ text: "ok", author: "a".repeat(90) }, 0).author.length, 60);
});

test("empty, endless and one-too-many comments are refused", () => {
  assert.throws(() => validateComment({ text: "   " }, 0), { status: 400 });
  assert.throws(() => validateComment(null, 0), { status: 400 });
  assert.throws(() => validateComment({ text: "a".repeat(1001) }, 0), { status: 413 });
  assert.throws(() => validateComment({ text: "hi" }, MAX_COMMENTS_PER_SHARE), { status: 429 });
});

test("a free account keeps three links, on a verified address and with file storage", () => {
  const free = { plan: "free" as const, emailVerified: true, hasStore: true, freeLinks: 2 };
  assert.doesNotThrow(() => assertMayShare(free));
  assert.throws(() => assertMayShare({ ...free, freeLinks: 3 }), { status: 429, code: "FreeLimit" });
  assert.throws(() => assertMayShare({ ...free, emailVerified: false }), { status: 403 });
  assert.throws(() => assertMayShare({ ...free, hasStore: false }), { status: 402 });
  assert.doesNotThrow(() => assertMayShare({ plan: "pro", emailVerified: false, hasStore: false, freeLinks: 50 }));
});
