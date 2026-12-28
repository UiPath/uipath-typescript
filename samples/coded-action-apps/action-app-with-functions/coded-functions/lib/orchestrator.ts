import { FunctionError } from '@uipath/coded-functions-js-sdk';
import type { FunctionContext } from '@uipath/coded-functions-js-sdk';

interface OrchConn {
  baseUrl: string;
  headers: Record<string, string>;
  robotKey: string;
}

/** Connects to Orchestrator as the robot running the function. Works only in a deployed run. */
export function robotConnection(ctx: FunctionContext): OrchConn {
  if (!ctx.platform) {
    throw new FunctionError(
      'Platform context unavailable. This function must run deployed, not locally.',
      500,
      'NO_PLATFORM_CONTEXT',
    );
  }
  const token = ctx.robot?.accessToken;
  const robotKey = ctx.robot?.key;
  if (!token || !robotKey) {
    throw new FunctionError(
      'No robot identity on this run. A Secret asset can only be read by a deployed job.',
      500,
      'NO_ROBOT_IDENTITY',
    );
  }

  const { baseUrl, orgId, tenantId, folderKey } = ctx.platform;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  if (folderKey) headers['X-UIPATH-FolderKey'] = folderKey;

  return { baseUrl: `${baseUrl}/${orgId}/${tenantId}/orchestrator_`, headers, robotKey };
}

/** Reads a Secret asset. Only this endpoint returns its value, and it needs a robot key. */
export async function readSecretAsset(conn: OrchConn, assetName: string): Promise<string> {
  const res = await fetch(
    `${conn.baseUrl}/odata/Assets/UiPath.Server.Configuration.OData.GetRobotAssetByNameForRobotKey`,
    {
      method: 'POST',
      headers: conn.headers,
      body: JSON.stringify({ robotKey: conn.robotKey, assetName }),
      signal: AbortSignal.timeout(8_000),
    },
  );

  if (!res.ok) {
    throw new FunctionError(
      `Could not read asset '${assetName}' (HTTP ${res.status}).`,
      502,
      'ASSET_READ_FAILED',
    );
  }

  const { SecretValue: value } = (await res.json()) as { SecretValue?: string };
  if (value) return value;

  throw new FunctionError(
    `Asset '${assetName}' returned no value. Is it a Secret asset with a value set?`,
    502,
    'ASSET_EMPTY',
  );
}
