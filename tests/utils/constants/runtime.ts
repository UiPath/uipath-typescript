/**
 * Test constants for the coded-app runtime helpers (asset resolution, app base path)
 * and the platform detection flags.
 */

export const RUNTIME_TEST_CONSTANTS = {
  // Meta tag values injected at deployment
  CDN_BASE: 'https://cdn.example.com/app-1/folder',
  CDN_BASE_TRAILING_SLASH: 'https://cdn.example.com/app-1/folder/',
  APP_BASE: '/org/apps_/default/run/production/tenant/app-1/public',
  DEFAULT_APP_BASE: '/',

  // Asset paths in the forms a bundler can produce
  ASSET_PATH_DOT_RELATIVE: './assets/logo.png',
  ASSET_PATH_ROOT_RELATIVE: '/assets/logo.png',
  ASSET_PATH_BARE: 'assets/logo.png',
  ASSET_HTTP_URL: 'http://images.example.com/logo.png',
  ASSET_HTTPS_URL: 'https://images.example.com/logo.png',

  // Iframe embedding
  APP_URL: 'https://app.example.com/index.html',
  EMBEDDING_ORIGIN: 'https://host.example.com',
  EMBEDDING_BASEDOMAIN: 'https://host.example.com/some/path',
  INVALID_BASEDOMAIN: 'not a url',
  ACTION_CENTER_SOURCE: 'source=ActionCenter',
} as const;
