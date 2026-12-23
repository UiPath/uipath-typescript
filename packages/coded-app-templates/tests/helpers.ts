import type { TemplateHost } from '../src/types.internal';
import type { TemplateManifest } from '../src/types';

export const ORG = 'acme';
export const TEMPLATE_ID = 'process-tracker';
export const HOST = `${ORG}.templates.alpha.uipath.host`;
export const ROOT_URL = `https://${HOST}/${TEMPLATE_ID}/`;

export const MANIFEST: TemplateManifest = {
  id: TEMPLATE_ID,
  version: '1.2.0',
  inputs: {
    required: ['folder'],
    properties: {
      folder: { type: 'string' },
      pageSize: { type: 'integer', default: 20 },
      states: { type: 'array', items: { enum: ['Running', 'Faulted'] } },
    },
  },
};

function createMockStorage(entries = new Map<string, string>()) {
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
  };
}

export interface MockHost extends TemplateHost {
  tags: Map<string, string>;
  env: Record<string, unknown>;
  replaced: string[];
  sessionStorage: ReturnType<typeof createMockStorage>;
  /** The same tab at another address. */
  at(url: string): MockHost;
}

export const TEMPLATE_ID_TAG = 'uipath:template-id';

/** A page served with the given template id tag. */
export function createMockHost(url: string, previous?: MockHost, templateId: string = TEMPLATE_ID): MockHost {
  const { href, origin, hostname, pathname, search } = new URL(url);
  const host: MockHost = {
    location: { href, origin, hostname, pathname, search },
    sessionStorage: previous?.sessionStorage ?? createMockStorage(),
    tags: new Map([[TEMPLATE_ID_TAG, templateId]]),
    env: {},
    replaced: [],
    getMetaTag: (name) => host.tags.get(name),
    setMetaTag: (name, content) => void host.tags.set(name, content),
    getEnv: () => host.env,
    setEnv: (variables) => {
      host.env = variables;
    },
    replace: (target) => void host.replaced.push(target),
    setAddress: (target) => {
      const next = new URL(target);
      host.location = { href: next.href, origin: next.origin, hostname: next.hostname, pathname: next.pathname, search: next.search };
    },
    at: (next) => createMockHost(next, host, templateId),
  };
  return host;
}
