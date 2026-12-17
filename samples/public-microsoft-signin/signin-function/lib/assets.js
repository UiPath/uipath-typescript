// @ts-check
import { FunctionError } from "@uipath/coded-functions-js-sdk";

const CAMEL_TO_SNAKE = /([a-z])([A-Z])/g;

/**
 * Reads an Orchestrator asset as the function's own robot. A Secret asset can only be read this way:
 * it's left out of the ordinary assets listing, and this endpoint needs the robot key of a running job.
 *
 * On a local run (`uip functions run`) there is no robot, so the value comes from an environment
 * variable named after the asset: `AppSessionKey` → `APP_SESSION_KEY`.
 *
 * @param {import("@uipath/coded-functions-js-sdk").JobContext} ctx
 * @param {string} name
 * @param {{ optional?: boolean }} [options]
 * @returns {Promise<string | undefined>}
 */
export async function readAsset(ctx, name, { optional = false } = {}) {
  if (!ctx.robot?.accessToken || !ctx.robot.key || !ctx.platform) {
    const value = process.env[name.replace(CAMEL_TO_SNAKE, "$1_$2").toUpperCase()];
    if (value || optional) return value || undefined;
    throw new FunctionError(`Asset '${name}' is not set.`, 500, "ASSET_MISSING");
  }

  const { baseUrl, orgId, tenantId, folderKey } = ctx.platform;
  /** @type {Record<string, string>} */
  const headers = { Authorization: `Bearer ${ctx.robot.accessToken}`, "Content-Type": "application/json" };
  if (folderKey) headers["X-UIPATH-FolderKey"] = folderKey;

  const res = await fetch(
    `${baseUrl}/${orgId}/${tenantId}/orchestrator_/odata/Assets/UiPath.Server.Configuration.OData.GetRobotAssetByNameForRobotKey`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ robotKey: ctx.robot.key, assetName: name }),
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (res.status === 404 && optional) return undefined;
  if (!res.ok) throw new FunctionError(`Could not read asset '${name}' (HTTP ${res.status}).`, 502, "ASSET_READ_FAILED");

  /** @type {Record<string, unknown>} */
  const body = await res.json();
  // A Secret asset's value is in SecretValue; its StringValue is an empty string.
  for (const key of ["SecretValue", "StringValue"]) {
    const value = body[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  if (optional) return undefined;
  throw new FunctionError(`Asset '${name}' has no value.`, 500, "ASSET_EMPTY");
}

/**
 * The key every token is signed with. Rotating the asset signs everyone out.
 * @param {import("@uipath/coded-functions-js-sdk").JobContext} ctx
 */
export async function readSessionKey(ctx) {
  const secret = /** @type {string} */ (await readAsset(ctx, "AppSessionKey"));
  if (secret.length < 32) throw new FunctionError("AppSessionKey must be at least 32 characters.", 500, "WEAK_KEY");
  return secret;
}
