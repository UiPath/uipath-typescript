// Action Center task URL helpers for embedding HITL tasks in an iframe.
// The API base URL and the cloud UI URL use different hostnames, so we map
// explicitly rather than with naive string replacement (which breaks for
// staging/alpha). See the uipath-coded-apps skill: "Embedding Action Center Tasks".

/** Maps an API base URL (uipath:base-url) to the corresponding cloud UI origin. */
export function apiToCloudUrl(apiBaseUrl: string): string {
  try {
    const url = new URL(apiBaseUrl);
    // "alpha.api.uipath.com" → "alpha.uipath.com"; the bare production API host
    // "api.uipath.com" maps to "cloud.uipath.com", not "uipath.com".
    let cloudHost = url.hostname.replace('api.uipath.com', 'uipath.com');
    if (cloudHost === 'uipath.com') cloudHost = 'cloud.uipath.com';
    return `${url.protocol}//${cloudHost}`;
  } catch (e) {
    console.warn('apiToCloudUrl: invalid URL', apiBaseUrl, e);
    return apiBaseUrl;
  }
}

/** Where the app runs: the values the SDK resolved (see `useAuth`). */
export interface TaskUrlContext {
  baseUrl: string;
  org: string;
  tenant: string;
}

/** Constructs the standard Action Center task URL for a task id. */
export function buildTaskUrl(taskId: number | string, { baseUrl, org, tenant }: TaskUrlContext): string {
  const cloudHost = apiToCloudUrl(baseUrl);
  return `${cloudHost}/${org}/${tenant}/actions_/current-task/tasks/${taskId}`;
}

/**
 * Converts a standard Action Center task URL into an embeddable (chrome-free)
 * iframe URL by inserting the `embed_/` prefix after the origin. The iframe
 * loads from the same UiPath domain, so the user's session handles auth.
 */
export function getEmbedTaskUrl(taskUrl: string): string {
  try {
    const url = new URL(taskUrl);
    const parts = url.pathname.split('/');
    const org = parts[1];
    const tenant = parts[2];
    const taskId = parts[parts.length - 1];
    return `${url.origin}/embed_/${org}/${tenant}/actions_/current-task/tasks/${taskId}`;
  } catch (e) {
    console.warn('getEmbedTaskUrl: failed to parse task URL', taskUrl, e);
    return taskUrl;
  }
}
