// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { ISSUER, SESSION_SECONDS, issueSession, readSession } from "../lib/session.js";

const secret = "x".repeat(32);
const now = 1_800_000_000;
const user = { sub: "tenant:object", email: "ana@contoso.com", name: "Ana", iss: ISSUER };

test("a session token reads back until it expires", () => {
  const { token } = issueSession(secret, user, now);
  assert.equal(readSession(secret, token, now + 1)?.sub, "tenant:object");
  assert.equal(readSession(secret, token, now + SESSION_SECONDS), null);
});

test("a token signed with another key, or changed, is refused", () => {
  const { token } = issueSession(secret, user, now);
  assert.equal(readSession("y".repeat(32), token, now + 1), null);
  const [, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...user, sub: "other", exp: now + 60 })).toString("base64url");
  assert.equal(readSession(secret, `${forged}.${signature}`, now + 1), null);
  assert.equal(readSession(secret, undefined, now + 1), null);
});

test("a session token from another sign-in method is refused, even with the same key", () => {
  const { token } = issueSession(secret, { ...user, iss: "otp" }, now);
  assert.equal(readSession(secret, token, now + 1), null);
});
