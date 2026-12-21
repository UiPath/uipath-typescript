// @ts-check
import { FunctionError, logger } from "@uipath/coded-functions-js-sdk";
import { readAsset } from "./assets.js";

/**
 * Emails the sign-in code. This sends through SendGrid's v3 API, with the API key in the `EmailApiKey`
 * Secret asset and the sender in the `EmailFrom` Text asset. To use another provider, change only this
 * function.
 *
 * On a local run with no EMAIL_API_KEY set, the code is written to the function's log instead.
 *
 * @param {import("@uipath/coded-functions-js-sdk").JobContext} ctx
 * @param {string} to
 * @param {string} code
 * @param {number} minutes
 */
export async function sendCodeEmail(ctx, to, code, minutes) {
  const apiKey = await readAsset(ctx, "EmailApiKey", { optional: !ctx.robot });
  if (!apiKey) {
    logger.info(`Local run, no EMAIL_API_KEY: the code for ${to} is ${code}`);
    return;
  }
  const from = await readAsset(ctx, "EmailFrom");
  const appName = (await readAsset(ctx, "AppName", { optional: true })) ?? "our portal";

  const text = `Your sign-in code for ${appName} is ${code}. It works for ${minutes} minutes.\n\nIf you didn't ask for it, ignore this email.`;
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: { email: from },
      subject: `${code} is your sign-in code`,
      content: [{ type: "text/plain", value: text }],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new FunctionError(`The email service answered HTTP ${res.status}.`, 502, "EMAIL_FAILED");
}
