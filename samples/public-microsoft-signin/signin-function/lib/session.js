// @ts-check
import { sign, verify } from "./tokens.js";

/** How long a sign-in lasts. */
export const SESSION_SECONDS = 8 * 60 * 60;

/**
 * @typedef {{ sub: string, email: string, name?: string, iss: string, exp: number }} AppSession
 */

/**
 * Issues the app session token the browser sends to every protected function.
 * @param {string} secret
 * @param {Omit<AppSession, "exp">} user
 * @param {number} [now] seconds since the epoch
 */
export function issueSession(secret, user, now = Math.floor(Date.now() / 1000)) {
  const exp = now + SESSION_SECONDS;
  return { token: sign(secret, "session", { ...user, exp }), expiresAt: new Date(exp * 1000).toISOString() };
}

/** How this app signs people in. A token from another sign-in method is refused, even with the same key. */
export const ISSUER = "microsoft";

/**
 * Call this first in every protected function. Returns the signed-in user, or null when the token is
 * missing, forged, expired or issued by another sign-in method.
 * @param {string} secret
 * @param {unknown} token
 * @param {number} [now]
 * @returns {AppSession | null}
 */
export function readSession(secret, token, now) {
  const payload = verify(secret, "session", token, "", now);
  if (!payload || typeof payload.sub !== "string" || typeof payload.email !== "string" || payload.iss !== ISSUER) {
    return null;
  }
  return /** @type {AppSession} */ (payload);
}
