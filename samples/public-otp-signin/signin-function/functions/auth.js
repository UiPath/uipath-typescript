// @ts-check
import { defineFunction, logger } from "@uipath/coded-functions-js-sdk";
import { readAsset, readSessionKey } from "../lib/assets.js";
import { sendCodeEmail } from "../lib/mailer.js";
import { CODE_SECONDS, checkChallenge, createChallenge, normalizeEmail } from "../lib/otp.js";
import { ISSUER, issueSession, readSession } from "../lib/session.js";

/**
 * Signs visitors in with a code sent to their email, and shows how a protected action checks the
 * session token. The browser reads this function's output, so it never returns a code or a secret, and
 * treats every input as untrusted.
 *
 * Schema bounds must be literal numbers: the extractor drops a schema that uses an identifier.
 */
export default defineFunction({
  name: "auth",
  description: "Email code sign-in for a public coded app.",
  input: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["sendCode", "verifyCode", "profile"] },
      email: { type: "string", maxLength: 254 },
      challenge: { type: "string", maxLength: 1024 },
      code: { type: "string", maxLength: 16 },
      token: { type: "string", maxLength: 2048 },
    },
    required: ["action"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      error: { type: "string", enum: ["invalid_request", "invalid_code", "signed_out", "unavailable"] },
      challenge: { type: "string" },
      token: { type: "string" },
      expiresAt: { type: "string" },
      user: {
        type: "object",
        properties: { email: { type: "string" } },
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
      case "sendCode": {
        const email = normalizeEmail(input.email);
        if (!email) return fail("invalid_request");
        const { code, challenge } = createChallenge(secret, email);
        // A disallowed email gets the same answer and no email. Response timing still differs (see the
        // README's Security notes).
        if (await isAllowed(ctx, email)) {
          try {
            await sendCodeEmail(ctx, email, code, CODE_SECONDS / 60);
          } catch (error) {
            logger.error(`Could not send the sign-in code: ${String(error)}`);
            return fail("unavailable");
          }
        }
        return { ok: true, challenge };
      }

      case "verifyCode": {
        const email = checkChallenge(secret, input.challenge, input.code);
        if (!email) return fail("invalid_code");
        const { token, expiresAt } = issueSession(secret, { sub: email, email, iss: ISSUER });
        return { ok: true, token, expiresAt, user: { email } };
      }

      // The protected action. Copy this shape into your own actions or functions: check the token
      // first, then act only for that user.
      case "profile": {
        const session = readSession(secret, input.token);
        if (!session) return fail("signed_out");
        return { ok: true, user: { email: session.email } };
      }

      default:
        return fail("invalid_request");
    }
  },
});

/** @param {"invalid_request" | "invalid_code" | "signed_out" | "unavailable"} error */
const fail = (error) => ({ ok: false, error });

/**
 * The optional `AllowedEmailDomains` Text asset limits sign-in to some domains, such as
 * `contoso.com, fabrikam.com`. Without it, any email can sign in.
 * @param {import("@uipath/coded-functions-js-sdk").JobContext} ctx
 * @param {string} email
 */
async function isAllowed(ctx, email) {
  const list = await readAsset(ctx, "AllowedEmailDomains", { optional: true });
  if (!list) return true;
  const domain = email.split("@")[1];
  return list
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(domain);
}
