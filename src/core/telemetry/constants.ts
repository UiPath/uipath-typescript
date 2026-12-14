/**
 * SDK Telemetry constants.
 *
 * The SDK's identity (version, service name, role name, …) lives here. The
 * Application Insights connection string is injected into
 * `@uipath/core-telemetry` itself at publish time. The generic attribute keys
 * (`Version`, `Service`, `CloudOrganizationName`, …) are owned by
 * `@uipath/core-telemetry`; the SDK names only the tenant and user keys, to
 * report each coded function invocation's own values on the shared client.
 * None of them are part of the SDK's public API.
 */

/** SDK version placeholder — patched by the SDK publish workflow. */
export const SDK_VERSION = '$SDK_VERSION';

export const CLOUD_ROLE_NAME = 'uipath-ts-sdk';
export const SDK_SERVICE_NAME = 'UiPath.TypeScript.Sdk';
export const SDK_LOGGER_NAME = 'uipath-ts-sdk-telemetry';

export const SDK_RUN_EVENT = 'Sdk.Run';

/** The `@uipath/core-telemetry` attribute keys that describe an event's tenant and user. */
export const TENANT_ATTRIBUTES = {
  CLOUD_URL: 'CloudUrl',
  ORGANIZATION_NAME: 'CloudOrganizationName',
  TENANT_NAME: 'CloudTenantName',
  ORGANIZATION_ID: 'CloudOrganizationId',
  TENANT_ID: 'CloudTenantId',
  USER_ID: 'CloudUserId',
  REDIRECT_URI: 'CloudRedirectUri',
  CLIENT_ID: 'CloudClientId',
} as const;

/** The value `@uipath/core-telemetry` reports for an attribute it has no value for. */
export const UNKNOWN_ATTRIBUTE = '';
