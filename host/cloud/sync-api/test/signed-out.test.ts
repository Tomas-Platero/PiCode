import assert from "node:assert/strict";
import test from "node:test";
import { isSignedOutBrowser } from "../src/lib/signed-out.ts";

const token = (sign_in_provider: string, auth_time = 5) => ({ auth_time, firebase: { sign_in_provider } });

test("a browser signed out from the account page is refused, and its newer sign-ins are not", async () => {
  const isListed = async (authTime: number) => authTime === 5;
  assert.equal(await isSignedOutBrowser(token("password"), isListed), true);
  assert.equal(await isSignedOutBrowser(token("google.com"), isListed), true);
  assert.equal(await isSignedOutBrowser(token("password", 6), isListed), false);
});

test("an editor never costs a database read", async () => {
  assert.equal(await isSignedOutBrowser(token("custom"), async () => assert.fail("read")), false);
});
