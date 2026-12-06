// Runtime config the SDK does not expose, read from the <meta name="uipath:*">
// tags the platform (or, locally, @uipath/coded-apps-dev from uipath.json)
// injects. Org, tenant and base URL come from `sdk.config` (see useAuth).

function meta(name: string): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector(`meta[name="${name}"]`)?.getAttribute('content')?.trim() ?? '';
}

export const ENV = {
  /** Space-separated OAuth scopes (for display). */
  scope: meta('uipath:scope'),
};
