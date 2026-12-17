// @ts-check
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { verifyIdToken } from "../lib/microsoft.js";

const clientId = "11111111-2222-3333-4444-555555555555";
const tid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const oid = "99999999-8888-7777-6666-555555555555";
const now = 1_800_000_000;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "key-1" };
const getKeys = async () => [jwk];

/** @param {Record<string, unknown>} overrides @param {Record<string, unknown>} [header] */
function idToken(overrides = {}, header = { alg: "RS256", kid: "key-1" }, key = privateKey) {
  const claims = {
    aud: clientId,
    iss: `https://login.microsoftonline.com/${tid}/v2.0`,
    tid,
    oid,
    preferred_username: "ana@contoso.com",
    name: "Ana",
    nbf: now - 60,
    exp: now + 3600,
    ...overrides,
  };
  const enc = (/** @type {unknown} */ part) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const data = `${enc(header)}.${enc(claims)}`;
  return `${data}.${sign("RSA-SHA256", Buffer.from(data), key).toString("base64url")}`;
}

test("a valid token gives the account's tenant and object id", async () => {
  const user = await verifyIdToken(idToken(), { clientId, getKeys, now });
  assert.deepEqual(user, { sub: `${tid}:${oid}`, tenantId: tid, objectId: oid, email: "ana@contoso.com", name: "Ana" });
});

test("tokens for another app, issuer, tenant or time are refused", async () => {
  const check = (/** @type {string} */ token, extra = {}) => verifyIdToken(token, { clientId, getKeys, now, ...extra });
  assert.equal(await check(idToken({ aud: "other-app" })), null);
  assert.equal(await check(idToken({ iss: "https://evil.example/v2.0" })), null);
  assert.equal(await check(idToken({ exp: now - 400 })), null);
  assert.equal(await check(idToken({ nbf: now + 400 })), null);
  assert.equal(await check(idToken(), { allowedTenants: ["00000000-0000-0000-0000-000000000000"] }), null);
  assert.notEqual(await check(idToken(), { allowedTenants: [tid] }), null);
});

test("a token signed with another key, or with no signature algorithm, is refused", async () => {
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  assert.equal(await verifyIdToken(idToken({}, undefined, other), { clientId, getKeys, now }), null);
  const [h, c] = idToken().split(".");
  const none = `${Buffer.from(JSON.stringify({ alg: "none", kid: "key-1" })).toString("base64url")}.${c}.`;
  assert.equal(await verifyIdToken(none, { clientId, getKeys, now }), null);
  assert.equal(await verifyIdToken(`${h}.${c}.`, { clientId, getKeys, now }), null);
});

test("a tenant id that isn't a GUID never reaches the key lookup", async () => {
  let asked = false;
  const token = idToken({ tid: "../../evil" });
  assert.equal(await verifyIdToken(token, { clientId, getKeys: async () => ((asked = true), [jwk]), now }), null);
  assert.equal(asked, false);
});
