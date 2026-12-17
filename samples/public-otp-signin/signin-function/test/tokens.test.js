// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE_SECONDS, checkChallenge, createChallenge, normalizeEmail } from "../lib/otp.js";
import { SESSION_SECONDS, issueSession, readSession } from "../lib/session.js";

const secret = "x".repeat(32);
const now = 1_800_000_000;

test("a code signs in only with its own challenge, before it expires", () => {
  const { code, challenge } = createChallenge(secret, "ana@contoso.com", now);
  assert.equal(checkChallenge(secret, challenge, code, now + 1), "ana@contoso.com");
  assert.equal(checkChallenge(secret, challenge, ` ${code.slice(0, 4)}-${code.slice(4)} `, now + 1), "ana@contoso.com");
  assert.equal(checkChallenge(secret, challenge, code, now + CODE_SECONDS), null);
  assert.equal(checkChallenge("y".repeat(32), challenge, code, now + 1), null);
  const wrong = String((Number(code) + 1) % 10 ** 8).padStart(8, "0");
  assert.equal(checkChallenge(secret, challenge, wrong, now + 1), null);
});

test("a challenge doesn't hold its code", () => {
  const { code, challenge } = createChallenge(secret, "ana@contoso.com", now);
  const body = Buffer.from(challenge.split(".")[0], "base64url").toString();
  assert.ok(!body.includes(code));
});

test("a changed challenge is refused", () => {
  const { code, challenge } = createChallenge(secret, "ana@contoso.com", now);
  const [, signature] = challenge.split(".");
  const forged = Buffer.from(JSON.stringify({ email: "eve@contoso.com", exp: now + 600, nonce: "n" })).toString("base64url");
  assert.equal(checkChallenge(secret, `${forged}.${signature}`, code, now + 1), null);
});

test("a session token reads back until it expires", () => {
  const { token } = issueSession(secret, { sub: "ana@contoso.com", email: "ana@contoso.com", iss: "otp" }, now);
  assert.equal(readSession(secret, token, now + 1)?.email, "ana@contoso.com");
  assert.equal(readSession(secret, token, now + SESSION_SECONDS), null);
  assert.equal(readSession("y".repeat(32), token, now + 1), null);
  assert.equal(readSession(secret, `${token}x`, now + 1), null);
  assert.equal(readSession(secret, undefined, now + 1), null);
});

test("a challenge can't pass as a session token", () => {
  const { challenge } = createChallenge(secret, "ana@contoso.com", now);
  assert.equal(readSession(secret, challenge, now + 1), null);
});

test("emails are trimmed, lowercased and checked", () => {
  assert.equal(normalizeEmail("  Ana@Contoso.com "), "ana@contoso.com");
  assert.equal(normalizeEmail("not an email"), null);
  assert.equal(normalizeEmail(42), null);
});

test("a session token from another sign-in method is refused, even with the same key", () => {
  const { token } = issueSession(secret, { sub: "tenant:object", email: "ana@contoso.com", iss: "microsoft" }, now);
  assert.equal(readSession(secret, token, now + 1), null);
});
