// @ts-check
import { createPublicKey, verify } from "node:crypto";

/** Tenant id of personal Microsoft accounts (outlook.com, hotmail.com, live.com). */
export const PERSONAL_ACCOUNTS_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SKEW_SECONDS = 5 * 60;

/**
 * @typedef {{ kid?: string, kty?: string, n?: string, e?: string }} Jwk
 * @typedef {(tenantId: string) => Promise<Jwk[]>} KeySource
 * @typedef {{ sub: string, tenantId: string, objectId: string, email: string, name?: string }} MicrosoftUser
 */

/**
 * Reads the signing keys Microsoft publishes for a tenant.
 * @type {KeySource}
 */
export async function fetchSigningKeys(tenantId) {
  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`, {
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Microsoft's key endpoint answered HTTP ${res.status}.`);
  const body = await res.json();
  return Array.isArray(body?.keys) ? body.keys : [];
}

/** @param {string} part */
const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

/**
 * Checks a Microsoft identity platform (v2.0) ID token: its RS256 signature against the tenant's
 * published keys, that it was issued to this app (`aud`) by the tenant it names (`iss`), that the tenant
 * is allowed, and that it's within its lifetime. Returns the user, or null for any token that fails.
 *
 * @param {unknown} idToken
 * @param {{ clientId: string, allowedTenants?: string[], getKeys?: KeySource, now?: number }} options
 *   `allowedTenants`: tenant ids that may sign in; empty or missing allows every tenant and personal
 *   accounts. `now`: seconds since the epoch.
 * @returns {Promise<MicrosoftUser | null>}
 */
export async function verifyIdToken(idToken, { clientId, allowedTenants = [], getKeys = fetchSigningKeys, now = Math.floor(Date.now() / 1000) }) {
  if (typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;

  let header, claims;
  try {
    header = decode(parts[0]);
    claims = decode(parts[1]);
  } catch {
    return null;
  }
  if (header?.alg !== "RS256" || typeof header.kid !== "string") return null;

  // Checked before the signature, so a forged tenant id never reaches the key URL.
  const tenantId = claims?.tid;
  if (typeof tenantId !== "string" || !GUID.test(tenantId)) return null;
  if (allowedTenants.length > 0 && !allowedTenants.includes(tenantId)) return null;

  const jwk = (await getKeys(tenantId)).find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk?.n || !jwk.e) return null;
  const key = createPublicKey({ key: { kty: "RSA", n: jwk.n, e: jwk.e }, format: "jwk" });
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  if (!verify("RSA-SHA256", signed, key, Buffer.from(parts[2], "base64url"))) return null;

  if (claims.aud !== clientId) return null;
  if (claims.iss !== `https://login.microsoftonline.com/${tenantId}/v2.0`) return null;
  if (typeof claims.exp !== "number" || claims.exp + SKEW_SECONDS <= now) return null;
  if (typeof claims.nbf === "number" && claims.nbf - SKEW_SECONDS > now) return null;
  if (typeof claims.oid !== "string" || !GUID.test(claims.oid)) return null;

  // `oid` + `tid` identify the account and never change. The email or username is for display only:
  // some tenants let users set it, so never key data or access on it.
  const email = typeof claims.email === "string" ? claims.email : typeof claims.preferred_username === "string" ? claims.preferred_username : "";
  return {
    sub: `${tenantId}:${claims.oid}`,
    tenantId,
    objectId: claims.oid,
    email,
    name: typeof claims.name === "string" ? claims.name : undefined,
  };
}
