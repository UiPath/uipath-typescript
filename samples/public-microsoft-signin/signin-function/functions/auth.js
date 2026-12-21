// @ts-check
import { defineFunction, logger } from "@uipath/coded-functions-js-sdk";
import { readAsset, readSessionKey } from "../lib/assets.js";
import { verifyIdToken } from "../lib/microsoft.js";
import { ISSUER, issueSession, readSession } from "../lib/session.js";

/**
 * Signs visitors in with their Microsoft account, and shows how a protected action checks the session
 * token. The browser gets the ID token from Microsoft with MSAL; this function checks it and issues the
 * app's own session token. The browser reads this function's output, so it never returns a secret, and
 * treats every input as untrusted.
 *
 * Schema bounds must be literal numbers: the extractor drops a schema that uses an identifier.
 */
export default defineFunction({
  name: "auth",
  description: "Microsoft account sign-in for a public coded app.",
  input: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["signIn", "profile"] },
      idToken: { type: "string", maxLength: 16384 },
      token: { type: "string", maxLength: 2048 },
    },
    required: ["action"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      error: { type: "string", enum: ["invalid_request", "not_allowed", "signed_out", "unavailable"] },
      token: { type: "string" },
      expiresAt: { type: "string" },
      user: {
        type: "object",
        properties: { email: { type: "string" }, name: { type: "string" } },
        required: ["email"],
        additionalProperties: false,
      },
    },
    required: ["ok"],
    additionalProperties: false,
  },
  handler: async (input, ctx) => {
    const secret = await readSessionKey(ctx);

    switch (input.action) {
      case "signIn": {
        const clientId = /** @type {string} */ (await readAsset(ctx, "EntraClientId"));
        const allowedTenants = ((await readAsset(ctx, "EntraAllowedTenants", { optional: true })) ?? "")
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean);

        let user;
        try {
          user = await verifyIdToken(input.idToken, { clientId, allowedTenants });
        } catch (error) {
          logger.error(`Could not check the Microsoft ID token: ${String(error)}`);
          return fail("unavailable");
        }
        if (!user) return fail("not_allowed");

        const { token, expiresAt } = issueSession(secret, { sub: user.sub, email: user.email, name: user.name, iss: ISSUER });
        return { ok: true, token, expiresAt, user: { email: user.email, ...(user.name ? { name: user.name } : {}) } };
      }

      // The protected action. Copy this shape into your own actions or functions: check the token
      // first, then act only for that user. Key the user's data on `session.sub`, not the email.
      case "profile": {
        const session = readSession(secret, input.token);
        if (!session) return fail("signed_out");
        return { ok: true, user: { email: session.email, ...(session.name ? { name: session.name } : {}) } };
      }

      default:
        return fail("invalid_request");
    }
  },
});

/** @param {"invalid_request" | "not_allowed" | "signed_out" | "unavailable"} error */
const fail = (error) => ({ ok: false, error });
