/*
 * Shared files in Cloudflare R2: the client, run against a fake fetch so it needs no credentials:
 *
 *   node --test test/r2.test.ts
 */

import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register(
  "data:text/javascript," +
    encodeURIComponent(
      "export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (s.startsWith('.') && !s.endsWith('.ts')) return next(s + '.ts', c); throw e; } }",
    ),
);

const { createR2, r2ConfigFrom } = await import("../src/lib/r2.ts");

const ENV = {
  R2_ENDPOINT: "https://account.eu.r2.cloudflarestorage.com/",
  R2_BUCKET: "picode-shares",
  R2_ACCESS_KEY_ID: "test-key",
  R2_SECRET_ACCESS_KEY: "test-secret",
};

function fakeStore() {
  const objects = new Map<string, Uint8Array>();
  const requests: Request[] = [];
  const send = async (request: Request): Promise<Response> => {
    requests.push(request);
    if (request.method === "PUT") {
      objects.set(request.url, new Uint8Array(await request.arrayBuffer()));
      return new Response(null, { status: 200 });
    }
    if (request.method === "DELETE") {
      objects.delete(request.url);
      return new Response(null, { status: 204 });
    }
    const body = objects.get(request.url);
    return body ? new Response(body, { status: 200 }) : new Response("missing", { status: 404 });
  };
  return { objects, requests, send };
}

test("without all four variables there is no R2, so links keep using Firestore", () => {
  assert.equal(r2ConfigFrom({}), null);
  assert.equal(r2ConfigFrom({ ...ENV, R2_SECRET_ACCESS_KEY: "" }), null);
});

test("a file is written, read back and deleted under the bucket, with signed requests", async () => {
  const store = fakeStore();
  const r2 = createR2(r2ConfigFrom(ENV)!, store.send);
  const bytes = Buffer.from("hello");

  await r2.put("shares/abc", bytes, "text/plain");
  assert.deepEqual([...store.objects.keys()], ["https://account.eu.r2.cloudflarestorage.com/picode-shares/shares/abc"]);
  assert.match(store.requests[0]!.headers.get("authorization") ?? "", /^AWS4-HMAC-SHA256 Credential=test-key\//);
  assert.equal(store.requests[0]!.headers.get("content-type"), "text/plain");

  assert.deepEqual(await r2.get("shares/abc"), bytes);

  await r2.remove("shares/abc");
  assert.equal(store.objects.size, 0);
});

test("a refusal says why, with the code R2 gave", async () => {
  const refusal = "<?xml version=\"1.0\"?><Error><Code>SignatureDoesNotMatch</Code><Message>no</Message></Error>";
  const r2 = createR2(r2ConfigFrom(ENV)!, async () => new Response(refusal, { status: 403 }));
  await assert.rejects(r2.put("shares/abc", Buffer.from("x"), "text/plain"), /403 \(SignatureDoesNotMatch\)/);
});

test("a refusal from R2 is an error, never an empty file", async () => {
  const r2 = createR2(r2ConfigFrom(ENV)!, async () => new Response("denied", { status: 403 }));
  await assert.rejects(r2.put("shares/abc", Buffer.from("x"), "text/plain"), /403/);
  await assert.rejects(r2.get("shares/abc"), /403/);
  await assert.rejects(r2.remove("shares/abc"), /403/);
});
