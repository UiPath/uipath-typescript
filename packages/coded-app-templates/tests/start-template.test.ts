import { describe, it, expect } from 'vitest';
import { startTemplateOnHost } from '../src/start-template';
import { TemplateMode } from '../src/types';
import { TEMPLATE_ID_TAG, createMockHost, HOST, MANIFEST, ORG, ROOT_URL, TEMPLATE_ID } from './helpers';

const CALLBACK = `${ROOT_URL}?code=abc&state=xyz`;

describe('startTemplate on a templates host', () => {
  it('adds the organization and redirect URI the SDK reads', async () => {
    const host = createMockHost(ROOT_URL);
    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.mode).toBe(TemplateMode.Template);
    expect(Object.fromEntries(host.tags)).toEqual({
      'uipath:org-name': ORG,
      'uipath:redirect-uri': ROOT_URL,
      'uipath:template-id': TEMPLATE_ID,
    });
  });

  it('uses the template root as the redirect URI on a deeper route', async () => {
    const host = createMockHost(`${ROOT_URL}runs/42?tenant=Default`);
    await startTemplateOnHost(MANIFEST, host);
    expect(host.tags.get('uipath:redirect-uri')).toBe(ROOT_URL);
  });

  it('serves the gallery from the host root', async () => {
    const host = createMockHost(`https://${HOST}/`, undefined, 'gallery');
    await startTemplateOnHost({ ...MANIFEST, id: 'gallery', inputs: undefined }, host);
    expect(host.tags.get('uipath:redirect-uri')).toBe(`https://${HOST}/`);
  });

  it('takes the tenant from the link', async () => {
    const host = createMockHost(`${ROOT_URL}?tenant=Default`);
    const context = await startTemplateOnHost(MANIFEST, host);
    expect(context.tenant).toBe('Default');
    expect(host.tags.get('uipath:tenant-name')).toBe('Default');
  });

  it.each(['Default', 'tenant_1a2b3c4d', 'My-Tenant', '3f2b8c1e-4d5a-4e6f-8a9b-0c1d2e3f4a5b'])('accepts the tenant %j', async (tenant) => {
    const host = createMockHost(`${ROOT_URL}?tenant=${tenant}`);
    expect((await startTemplateOnHost(MANIFEST, host)).tenant).toBe(tenant);
  });

  it.each(['', 'a/b', '../x', 'a b', 'a:b', 'a%2Fb', 'x'.repeat(37)])('rejects the malformed tenant %j', async (tenant) => {
    const host = createMockHost(`${ROOT_URL}?tenant=${encodeURIComponent(tenant)}`);
    await expect(startTemplateOnHost(MANIFEST, host)).rejects.toThrow('not a valid tenant');
    expect(host.tags.has('uipath:tenant-name')).toBe(false);
  });

  it('accepts an organization name with an underscore', async () => {
    const host = createMockHost('https://acme_corp.templates.uipath.host/process-tracker/');
    await startTemplateOnHost(MANIFEST, host);
    expect(host.tags.get('uipath:org-name')).toBe('acme_corp');
  });

  it('sets no tenant for a template that needs none', async () => {
    const host = createMockHost(`${ROOT_URL}?tenant=Default`);
    const context = await startTemplateOnHost({ ...MANIFEST, requiresTenant: false }, host);
    expect(context.tenant).toBeNull();
  });

  it.each([undefined, 'another-template'])('rejects a page served with the template id %j', async (templateId) => {
    const host = createMockHost(ROOT_URL);
    if (templateId) host.tags.set(TEMPLATE_ID_TAG, templateId);
    else host.tags.delete(TEMPLATE_ID_TAG);
    await expect(startTemplateOnHost(MANIFEST, host)).rejects.toThrow(TEMPLATE_ID_TAG);
  });

  it('rejects a path that is not this template', async () => {
    const host = createMockHost(`https://${HOST}/another-template/`);
    await expect(startTemplateOnHost(MANIFEST, host)).rejects.toThrow('is not served at');
  });
});

describe('startTemplate inputs', () => {
  it('publishes link inputs as env variables, typed by the manifest', async () => {
    const host = createMockHost(`${ROOT_URL}?folder=Finance&pageSize=50&states=Running&states=Faulted`);
    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.inputs).toEqual({ folder: 'Finance', pageSize: 50, states: ['Running', 'Faulted'] });
    expect(host.env).toEqual({
      UIPATH_APPS_FOLDER: 'Finance',
      UIPATH_APPS_PAGE_SIZE: '50',
      UIPATH_APPS_STATES: '["Running","Faulted"]',
    });
  });

  it('falls back to defaults and reports a required input with no value', async () => {
    const host = createMockHost(ROOT_URL);
    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.inputs).toEqual({ pageSize: 20 });
    expect(context.missing).toEqual(['folder']);
  });

  it('drops a value that does not fit its declaration', async () => {
    const host = createMockHost(`${ROOT_URL}?folder=Finance&pageSize=many&states=Deleted`);
    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.rejected).toEqual(['pageSize', 'states']);
    expect(context.inputs).toEqual({ folder: 'Finance', pageSize: 20 });
  });

  it('takes nothing from an earlier link opened in the same tab', async () => {
    const first = createMockHost(`${ROOT_URL}?tenant=Default&folder=Finance`);
    await startTemplateOnHost(MANIFEST, first);

    const next = first.at(ROOT_URL);
    const context = await startTemplateOnHost(MANIFEST, next);

    expect(context.tenant).toBeNull();
    expect(context.inputs).toEqual({ pageSize: 20 });
    expect(context.missing).toEqual(['folder']);
    expect(next.tags.has('uipath:tenant-name')).toBe(false);
  });

  it('builds a link that carries the tenant, version and inputs', async () => {
    const host = createMockHost(`${ROOT_URL}runs/42?tenant=Default&folder=Finance`);
    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.getLink({ version: '1.1.0' })).toBe(`${ROOT_URL}?tenant=Default&version=1.1.0&folder=Finance`);
    expect(context.getLink({ tenant: null, inputs: { folder: 'Sales' } })).toBe(`${ROOT_URL}?folder=Sales`);
  });

  it('leaves a value equal to its default out of a link', async () => {
    const context = await startTemplateOnHost(MANIFEST, createMockHost(`${ROOT_URL}?folder=Finance&pageSize=20`));

    expect(context.inputs.pageSize).toBe(20);
    expect(context.getLink()).toBe(`${ROOT_URL}?folder=Finance`);
    expect(context.getLink({ inputs: { folder: 'Finance', pageSize: 50 } })).toBe(`${ROOT_URL}?folder=Finance&pageSize=50`);
  });

  it('reads an empty list value as an empty list and writes it back the same way', async () => {
    const manifest = { ...MANIFEST, inputs: { properties: { states: { type: 'array', default: ['Running'] } } } };
    const context = await startTemplateOnHost(manifest, createMockHost(`${ROOT_URL}?states=`));

    expect(context.inputs.states).toEqual([]);
    expect(context.getLink()).toBe(`${ROOT_URL}?states=`);
  });

  it.each(['states=Running&states=Faulted', 'states=Running%2CFaulted', 'states=Running,Faulted', 'states=Running&states=Faulted,'])(
    'reads the list in %j, as a router may rewrite repeated values with a comma',
    async (query) => {
      const context = await startTemplateOnHost(MANIFEST, createMockHost(`${ROOT_URL}?folder=Finance&${query}`));
      expect(context.inputs.states).toEqual(['Running', 'Faulted']);
      expect(context.rejected).toEqual([]);
    },
  );

  it('converts list elements to the type the manifest declares', async () => {
    const manifest = { ...MANIFEST, inputs: { properties: { years: { type: 'array', items: { type: 'integer', enum: [2025, 2026] } } } } };

    const context = await startTemplateOnHost(manifest, createMockHost(`${ROOT_URL}?years=2025&years=2026`));
    expect(context.inputs.years).toEqual([2025, 2026]);

    const rejected = await startTemplateOnHost(manifest, createMockHost(`${ROOT_URL}?years=2025&years=1999`));
    expect(rejected.rejected).toEqual(['years']);
  });

  it.each(['0x10', '1e3', 'Infinity', '12abc', ''])('does not read %j as a number', async (pageSize) => {
    const context = await startTemplateOnHost(MANIFEST, createMockHost(`${ROOT_URL}?folder=Finance&pageSize=${pageSize}`));
    expect(context.inputs.pageSize).toBe(20);
  });

  it.each(['tenant', 'version', 'code', 'state', 'error', 'my-input', '2fast'])('rejects a manifest with an input named %j', async (name) => {
    const manifest = { ...MANIFEST, inputs: { properties: { [name]: { type: 'string' } } } };
    await expect(startTemplateOnHost(manifest, createMockHost(ROOT_URL))).rejects.toThrow('has a name that cannot be used');
  });

  it.each([
    { type: 'integer', default: 'many' },
    { type: 'string', enum: ['a', 'b'], default: 'c' },
    { type: 'array', items: { enum: ['a'] }, default: ['b'] },
  ])('rejects a manifest whose default does not fit: %j', async (schema) => {
    const manifest = { ...MANIFEST, inputs: { properties: { range: schema } } };
    await expect(startTemplateOnHost(manifest, createMockHost(ROOT_URL))).rejects.toThrow('has a default that does not fit');
  });
});

describe('startTemplate through sign-in', () => {
  it('keeps the tenant and inputs on the sign-in callback', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default&folder=Finance`);
    await startTemplateOnHost(MANIFEST, launch);

    const callback = launch.at(CALLBACK);
    const context = await startTemplateOnHost(MANIFEST, callback);

    expect(context.tenant).toBe('Default');
    expect(context.inputs.folder).toBe('Finance');
    expect(callback.tags.get('uipath:tenant-name')).toBe('Default');
    expect(callback.replaced).toEqual([]);
  });

  it('puts the link query back in the callback address, next to the callback parameters', async () => {
    const launch = createMockHost(`${ROOT_URL}settings?tenant=Default&folder=Finance`);
    await startTemplateOnHost(MANIFEST, launch);

    const callback = launch.at(`${CALLBACK}&session_state=s1&iss=issuer`);
    await startTemplateOnHost(MANIFEST, callback);

    expect(callback.location.href).toBe(`${CALLBACK}&session_state=s1&iss=issuer&tenant=Default&folder=Finance`);
    expect(callback.replaced).toEqual([]);
  });

  it('keeps only the tenant, version and declared inputs through sign-in', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default&version=1.2.0&folder=Finance&states=Running&states=Faulted&other=1&token=abc`);
    await startTemplateOnHost(MANIFEST, launch);

    expect(launch.sessionStorage.entries.get(`uipath_template_query-${TEMPLATE_ID}`)).toBe(
      'tenant=Default&version=1.2.0&folder=Finance&states=Running&states=Faulted',
    );

    const callback = launch.at(CALLBACK);
    await startTemplateOnHost(MANIFEST, callback);

    expect(callback.location.href).toBe(`${CALLBACK}&tenant=Default&version=1.2.0&folder=Finance&states=Running&states=Faulted`);
  });

  it('keeps the tenant on a reload after sign-in started on an inner page', async () => {
    const launch = createMockHost(`${ROOT_URL}settings?tenant=Default`);
    await startTemplateOnHost(MANIFEST, launch);
    const callback = launch.at(`${CALLBACK}&session_state=s1`);
    await startTemplateOnHost(MANIFEST, callback);

    // The SDK removes code and state from the address it is left with.
    const afterSignIn = new URL(callback.location.href);
    afterSignIn.searchParams.delete('code');
    afterSignIn.searchParams.delete('state');
    const context = await startTemplateOnHost(MANIFEST, callback.at(afterSignIn.toString()));

    expect(context.tenant).toBe('Default');
  });

  it('does not replace a callback parameter with a link value of the same name', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default&session_state=old`);
    await startTemplateOnHost(MANIFEST, launch);

    const callback = launch.at(`${CALLBACK}&session_state=new`);
    await startTemplateOnHost(MANIFEST, callback);

    expect(callback.location.href).toBe(`${CALLBACK}&session_state=new&tenant=Default`);
  });

  it('leaves the callback address alone when the link had no query', async () => {
    const launch = createMockHost(ROOT_URL);
    await startTemplateOnHost({ ...MANIFEST, requiresTenant: false }, launch);

    const callback = launch.at(CALLBACK);
    await startTemplateOnHost({ ...MANIFEST, requiresTenant: false }, callback);

    expect(callback.location.href).toBe(CALLBACK);
  });

  it('does not change the address of a page that is not a sign-in callback', async () => {
    const host = createMockHost(`${ROOT_URL}?tenant=Default`);
    await startTemplateOnHost(MANIFEST, host);

    expect(host.location.href).toBe(`${ROOT_URL}?tenant=Default`);
  });

  it('does not carry a link over from another template', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default`);
    await startTemplateOnHost(MANIFEST, launch);

    const otherId = 'case-viewer';
    const callback = launch.at(`https://${HOST}/${otherId}/?code=abc&state=xyz`);
    callback.tags.set(TEMPLATE_ID_TAG, otherId);
    const context = await startTemplateOnHost({ ...MANIFEST, id: otherId }, callback);
    expect(context.tenant).toBeNull();
  });

  it('reloads the pinned build when the callback lands on another version', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default&version=1.1.0`);
    await startTemplateOnHost({ ...MANIFEST, version: '1.1.0' }, launch);

    const callback = launch.at(CALLBACK);
    let settled = false;
    void startTemplateOnHost(MANIFEST, callback).then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(callback.replaced).toEqual([`${CALLBACK}&version=1.1.0`]);
    expect(settled).toBe(false);
    expect([...callback.tags.keys()]).toEqual([TEMPLATE_ID_TAG]);
  });

  it('finishes sign-in once the pinned build is loaded', async () => {
    const launch = createMockHost(`${ROOT_URL}?tenant=Default&version=1.1.0`);
    const pinned = { ...MANIFEST, version: '1.1.0' };
    await startTemplateOnHost(pinned, launch);

    const callback = launch.at(`${CALLBACK}&version=1.1.0`);
    const context = await startTemplateOnHost(pinned, callback);
    expect(context.tenant).toBe('Default');
    expect(callback.replaced).toEqual([]);
  });

  it('does not reload twice when the server ignores the pinned version', async () => {
    const launch = createMockHost(`${ROOT_URL}?version=1.1.0`);
    await startTemplateOnHost(MANIFEST, launch);

    const callback = launch.at(`${CALLBACK}&version=1.1.0`);
    await startTemplateOnHost(MANIFEST, callback);
    expect(callback.replaced).toEqual([]);
  });
});

describe('startTemplate on a deployed copy', () => {
  it.each([
    'https://acme.alpha.uipath.host/process-tracker/',
    'https://acme.uipath.host/templates/process-tracker/',
    'https://templates.alpha.uipath.host/process-tracker/',
    'https://acme.templates.example.com/process-tracker/',
    'http://localhost:5173/',
  ])('changes nothing at %s', async (url) => {
    const host = createMockHost(url);
    host.tags.set('uipath:tenant-name', 'DeployedTenant');
    host.env = { UIPATH_APPS_FOLDER: 'Finance', UIPATH_APPS_PAGE_SIZE: '50' };
    const env = host.env;

    const context = await startTemplateOnHost(MANIFEST, host);

    expect(context.mode).toBe(TemplateMode.Deployed);
    expect(context.tenant).toBe('DeployedTenant');
    expect(context.inputs).toEqual({ folder: 'Finance', pageSize: 50 });
    expect(host.env).toBe(env);
    expect([...host.tags.keys()].sort()).toEqual([TEMPLATE_ID_TAG, 'uipath:tenant-name']);
    expect(host.sessionStorage.entries.size).toBe(0);
  });

  it.each([
    ['Running,Faulted', ['Running', 'Faulted']],
    [' Running , Faulted ,', ['Running', 'Faulted']],
    ['Running', ['Running']],
    ['["Running","Faulted"]', ['Running', 'Faulted']],
    ['[]', []],
  ])('reads the list %j from an env variable', async (value, expected) => {
    const host = createMockHost('https://acme.uipath.host/my-tracker/');
    host.env = { UIPATH_APPS_FOLDER: 'Finance', UIPATH_APPS_STATES: value };
    expect((await startTemplateOnHost(MANIFEST, host)).inputs.states).toEqual(expected);
  });

  it('rejects a templates host that names no organization', async () => {
    const host = createMockHost('https://templates.templates.alpha.uipath.host/process-tracker/');
    await expect(startTemplateOnHost(MANIFEST, host)).rejects.toThrow('does not name an organization');
  });

  it('serves nothing special when templates appears deeper in the host', async () => {
    const host = createMockHost('https://acme.templates.templates.uipath.host/process-tracker/');
    expect((await startTemplateOnHost(MANIFEST, host)).mode).toBe(TemplateMode.Deployed);
  });
});

describe('TemplateManifest', () => {
  it('gives the app address as the link on a deployed copy', async () => {
    const host = createMockHost('https://acme.alpha.uipath.host/my-app/settings?tenant=Other#top', undefined, '');
    const context = await startTemplateOnHost(MANIFEST, host);
    expect(context.mode).toBe(TemplateMode.Deployed);
    expect(context.getLink({ tenant: 'Other', inputs: { folder: 'Sales' } })).toBe('https://acme.alpha.uipath.host/my-app/settings');
  });

  it('rejects a list item that holds a comma, since a link separates items with commas', async () => {
    const manifest = { ...MANIFEST, inputs: { properties: { names: { type: 'array' } } } };
    const context = await startTemplateOnHost(manifest, createMockHost(ROOT_URL));
    expect(context.getLink({ inputs: { names: ['Smith, John'] } })).toBe(ROOT_URL);
    expect(context.getLink({ inputs: { names: ['Smith', 'John'] } })).toBe(`${ROOT_URL}?names=Smith&names=John`);
  });

  it.each(['scope', 'iss'])('refuses the input name %j, which Identity adds to the address', async (name) => {
    const manifest = { ...MANIFEST, inputs: { properties: { [name]: { type: 'string' } } } };
    await expect(startTemplateOnHost(manifest, createMockHost(ROOT_URL))).rejects.toThrow('cannot be used');
  });

  it('refuses an input of a type the package does not support', async () => {
    const manifest = { ...MANIFEST, inputs: { properties: { filter: { type: 'object' } } } };
    await expect(startTemplateOnHost(manifest, createMockHost(ROOT_URL))).rejects.toThrow('not supported');
  });

  it('accepts a manifest typed the way an imported template.json is', async () => {
    // A JSON import widens every value to string, number or boolean.
    const imported: { id: string; name: string; version: string; inputs: { type: string; required: string[]; properties: Record<string, { type: string; title: string }> } } = {
      id: TEMPLATE_ID,
      name: 'Process tracker',
      version: '1.2.0',
      inputs: { type: 'object', required: [], properties: { folder: { type: 'string', title: 'Folder' } } },
    };
    const context = await startTemplateOnHost(imported, createMockHost(`${ROOT_URL}?folder=Finance`));
    expect(context.inputs).toEqual({ folder: 'Finance' });
  });
});
