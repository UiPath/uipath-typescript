// @ts-check
import { createHmac, timingSafeEqual } from "node:crypto";

// Signed tokens: base64url(JSON payload) + "." + base64url(HMAC-SHA256). Each kind of token signs with
// its own key, derived from the app's secret, so an email challenge can never pass as a session token.

/** @param {string} secret @param {string} kind */
const keyFor = (secret, kind) => createHmac("sha256", secret).update(`public-app:${kind}`).digest();

/** @param {Buffer | string} key @param {string} data */
const mac = (key, data) => createHmac("sha256", key).update(data).digest("base64url");

/**
 * @param {string} secret
 * @param {string} kind
 * @param {Record<string, unknown>} payload
 * @param {string} [extra] mixed into the signature but not stored in the token, such as an email code
 */
export function sign(secret, kind, payload, extra = "") {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(keyFor(secret, kind), `${body}.${extra}`)}`;
}

/**
 * Returns the payload when the signature matches and `exp` (seconds since the epoch) has not passed.
 * Returns null for anything else, so callers can't tell a forged token from an expired one.
 * @param {string} secret
 * @param {string} kind
 * @param {unknown} token
 * @param {string} [extra]
 * @param {number} [now] seconds since the epoch
 * @returns {Record<string, unknown> | null}
 */
export function verify(secret, kind, token, extra = "", now = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") return null;
  const [body, signature, rest] = token.split(".");
  if (!body || !signature || rest !== undefined) return null;
  const expected = Buffer.from(mac(keyFor(secret, kind), `${body}.${extra}`));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof payload !== "object" || payload === null) return null;
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
