import type { TemplateStorage, TemplateHost } from './types.internal';

/** Global the SDK's `env` reads. */
export const ENV_GLOBAL = '__UIPATH_ENV__';

function getSessionStorage(): TemplateStorage | undefined {
  // Throws when the browser blocks storage
  try {
    return window.sessionStorage;
  } catch (error) {
    console.warn('[UiPath templates] sessionStorage is not available:', error);
    return undefined;
  }
}

function findMetaTag(name: string): HTMLMetaElement | null {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
}

export function createBrowserHost(): TemplateHost {
  const globals = globalThis as Record<string, unknown>;
  return {
    location: window.location,
    sessionStorage: getSessionStorage(),
    getMetaTag: (name) => findMetaTag(name)?.content || undefined,
    setMetaTag: (name, content) => {
      let tag = findMetaTag(name);
      if (!tag) {
        tag = document.createElement('meta');
        tag.name = name;
        document.head.appendChild(tag);
      }
      tag.content = content;
    },
    getEnv: () => {
      const env = globals[ENV_GLOBAL];
      return typeof env === 'object' && env !== null && !Array.isArray(env) ? (env as Record<string, unknown>) : {};
    },
    setEnv: (variables) => {
      globals[ENV_GLOBAL] = variables;
    },
    replace: (url) => window.location.replace(url),
    setAddress: (url) => window.history.replaceState(window.history.state, '', url),
  };
}
