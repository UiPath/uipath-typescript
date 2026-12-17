// @ts-check
import { randomBytes, randomInt } from "node:crypto";
import { sign, verify } from "./tokens.js";

/** How long an emailed code works. */
export const CODE_SECONDS = 10 * 60;
/** Eight digits: with no store there is no attempt counter, so the code itself must be hard to guess. */
export const CODE_DIGITS = 8;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_SEPARATORS = /[\s-]/g;
const CODE = new RegExp(`^\\d{${CODE_DIGITS}}$`);

/** @param {unknown} value @returns {string | null} */
export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** @param {unknown} value */
export const normalizeCode = (value) => (typeof value === "string" ? value.replace(CODE_SEPARATORS, "") : "");

/**
 * Makes a code and a challenge for it. The challenge goes to the browser and holds no code: only the
 * signature depends on it, so the code can't be read back from the challenge.
 * @param {string} secret
 * @param {string} email
 * @param {number} [now] seconds since the epoch
 */
export function createChallenge(secret, email, now = Math.floor(Date.now() / 1000)) {
  const code = String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0");
  const payload = { email, exp: now + CODE_SECONDS, nonce: randomBytes(12).toString("base64url") };
  return { code, challenge: sign(secret, "otp", payload, code) };
}

/**
 * Returns the email the code was sent to, or null when the code is wrong, the challenge was changed,
 * or the code has expired.
 * @param {string} secret
 * @param {unknown} challenge
 * @param {unknown} code
 * @param {number} [now]
 * @returns {string | null}
 */
export function checkChallenge(secret, challenge, code, now) {
  const digits = normalizeCode(code);
  if (!CODE.test(digits)) return null;
  const payload = verify(secret, "otp", challenge, digits, now);
  return payload && typeof payload.email === "string" ? payload.email : null;
}
