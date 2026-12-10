import type { ValidConfigKey, UiPathConfig } from './types'

/**
 * Plugin name used across all bundlers
 */
export const PLUGIN_NAME = 'coded-apps'

/**
 * SDK package name to check for in dependencies
 */
export const SDK_PACKAGE_NAME = '@uipath/uipath-typescript'

/**
 * Development mode identifier
 */
export const DEV_MODE = 'development'

/**
 * Default config file name
 */
export const CONFIG_FILE_NAME = 'uipath.json'

/**
 * Package manifest file name
 */
export const PACKAGE_JSON_FILE_NAME = 'package.json'

/**
 * Prefix for all injected meta tags: `<meta name="uipath:..." ...>`
 */
export const META_TAG_PREFIX = 'uipath'

/**
 * Well-known SDK configuration keys and their meta tag suffixes.
 *
 * These are the keys the UiPath SDK reads at runtime. The plugin uses this
 * mapping for exact suffix names; any key NOT listed here is still injected
 * — its suffix is derived by converting camelCase to kebab-case automatically
 * (e.g. `folderKey` → `uipath:folder-key`).
 *
 * ----- Deployment-time meta tags (server-side injection) -----
 * At deployment, the Apps Service (process-coded-app-package.ts) injects
 * the following meta tags into the published index.html:
 *
 *   uipath:client-id      — OAuth client ID (from uipath.json in the .nupkg)
 *   uipath:scope           — OAuth scopes (from uipath.json in the .nupkg)
 *   uipath:org-name        — Organization name
 *   uipath:tenant-name     — Tenant name
 *   uipath:base-url        — Portal base URL
 *   uipath:redirect-uri    — OAuth redirect URI (computed from routing name)
 *   uipath:cdn-base        — CDN base path (computed: /{systemName}/{folderKey}/{deployVersion}/)
 *   uipath:app-base        — App base path (computed from routing name or legacy path)
 *   uipath:folder-key      — Folder identifier where the app is deployed
 *
 * The plugin mirrors this for local dev: anything in uipath.json is injected
 * so the SDK can read the same meta tags locally as it would in production.
 */
export const UIPATH_META_TAGS: Record<ValidConfigKey, string> = {
  clientId: 'client-id',
  scope: 'scope',
  orgName: 'org-name',
  tenantName: 'tenant-name',
  baseUrl: 'base-url',
  redirectUri: 'redirect-uri'
}

/**
 * Required keys for local development (OAuth flow)
 * Derived from UIPATH_META_TAGS as single source of truth.
 */
export const REQUIRED_KEYS_DEV_LIST = Object.keys(UIPATH_META_TAGS) as ValidConfigKey[]

/**
 * Sample config for error messages
 */
export const SAMPLE_CONFIG: Partial<UiPathConfig> = {
  clientId: 'your-oauth-client-id',
  scope: 'OR.Execution OR.Folders',
  orgName: 'your-org',
  tenantName: 'your-tenant',
  baseUrl: 'https://cloud.uipath.com',
  redirectUri: 'http://localhost:5173',
}

/**
 * Error and warning messages for configuration validation
 */
export const MESSAGES = {
  // Validation errors
  INVALID_KEY_FORMAT: (key: string, suggestion: string) =>
    `❌ Invalid key "${key}" - use camelCase: "${suggestion}"`,

  // Validation warnings
  MISSING_DEV_KEYS: (keys: string[]) =>
    `⚠️  Missing keys for local development: ${keys.join(', ')}`,

  // File errors
  CONFIG_NOT_FOUND: (path: string) => `❌ Config file not found: ${path}`,
  CONFIG_CREATE_HINT: (configPath: string, sample: string) =>
    `For local development, create a ${configPath} file with:\n${sample}`,
  CONFIG_PARSE_ERROR: (path: string, error: unknown) => `❌ Failed to parse ${path}: ${error}`,

  // SDK dependency
  SDK_NOT_INSTALLED: `⚠️  SDK package "@uipath/uipath-typescript" is not in package.json, so this app cannot call UiPath services. If it needs to, run: npm install @uipath/uipath-typescript`,
  PACKAGE_JSON_NOT_FOUND: `❌ No package.json found in project root`,
  PACKAGE_JSON_READ_ERROR: (error: unknown) => `❌ Failed to read package.json: ${error}`,

  // Console output
  CONFIG_ERRORS_HEADER: (path: string) => `❌ Configuration errors in ${path}:`,
  CONFIG_WARNINGS_HEADER: (path: string) => `⚠️ Configuration warnings in ${path}:`,
  CONFIG_LOADED: (path: string) => `✓ Config loaded from ${path}`,
  CONFIG_INJECTED_AT_DEPLOYMENT: `ℹ️  Config will be injected at deployment`,
} as const

/**
 * Prefix an environment variable needs to reach the browser. Everything else in the env files
 * stays on the developer's machine.
 */
export const ENV_VARIABLE_PREFIX = 'UIPATH_APPS_'

/**
 * Global the SDK reads environment variables from. A deployment sets it from `env.js`; the dev
 * server sets it from an inline script so app code sees the same shape in both. Must equal the
 * SDK's `UIPATH_ENV_GLOBAL`; a test checks they match.
 */
export const ENV_GLOBAL = '__UIPATH_ENV__'

/**
 * Local env files for `npm run dev`, lowest precedence first, in Vite's order. Plain `.env` is the
 * CLI's own file (credentials, `UIPATH_PROJECT_ID`) and is deliberately not read.
 */
export const DEV_ENV_FILES = ['.env.local', '.env.development', '.env.development.local'] as const

export const ENV_MESSAGES = {
  ENV_FILE_READ_ERROR: (file: string, err: unknown) => `Could not read ${file}: ${err}`,
} as const
