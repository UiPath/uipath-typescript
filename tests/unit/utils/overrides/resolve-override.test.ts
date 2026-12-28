import { describe, it, expect, afterEach } from 'vitest';
import { resolveConnectionOverride, resolveOverride } from '@/utils/overrides/resolve-override';
import type { ResourceOverrides } from '../../../../src/utils/overrides/overrides.types';
import { OVERRIDE_TEST_CONSTANTS } from '../../../utils/constants/overrides';
import { IS_TEST_CONSTANTS } from '@tests/utils/constants/integration-service';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { ValidationError } from '@/core/errors';

const KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);

// Keys are the publisher's: `asset` is Orchestrator's type prefix, `MyAsset` the design-time name.
const ASSET: ResourceOverrides = {
  'asset.MyAsset': { name: 'Prod-MyAsset', folderPath: 'Finance/Prod' },
};

function install(source: () => ResourceOverrides | undefined): void {
  (globalThis as Record<symbol, unknown>)[KEY] = source;
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[KEY];
});

describe('resolveOverride', () => {
  it('redirects a name-addressed lookup to the configured resource', () => {
    install(() => ASSET);
    expect(resolveOverride('Asset', 'MyAsset')).toEqual({
      name: 'Prod-MyAsset',
      folderPath: 'Finance/Prod',
    });
  });

  it('maps the SDK resource label to the type prefix the publisher spells', () => {
    install(() => ({ 'bucket.Reports': { name: 'B' }, 'process.Invoices': { name: 'P' } }));
    expect(resolveOverride('Bucket', 'Reports')?.name).toBe('B');
    expect(resolveOverride('Process', 'Invoices')?.name).toBe('P');
  });

  it('matches names case-sensitively — the publisher owns the spelling', () => {
    install(() => ASSET);
    expect(resolveOverride('Asset', 'myasset')).toBeUndefined();
    expect(resolveOverride('Asset', 'MYASSET')).toBeUndefined();
  });

  it('keeps entries differing only in case distinct', () => {
    install(() => ({ 'asset.A': { name: 'upper' }, 'asset.a': { name: 'lower' } }));
    expect(resolveOverride('Asset', 'A')?.name).toBe('upper');
    expect(resolveOverride('Asset', 'a')?.name).toBe('lower');
  });

  it('lowercases the SDK label so publisher keys with the raw prefix still match', () => {
    install(() => ({ 'taskcatalog.Catalog': { name: 'X' } }));
    expect(resolveOverride('TaskCatalog', 'Catalog')?.name).toBe('X');
  });

  it('misses when no key matches the lowercase resource-type prefix', () => {
    install(() => ({ 'taskcatalog.Catalog': { name: 'X' } }));
    expect(resolveOverride('Function', 'Catalog')).toBeUndefined();
  });

  it('projects only the fields the SDK acts on, leaving the rest of the bag behind', () => {
    install(() => ({ 'asset.A': { name: 'A', folderPath: 'Finance', ConnectionId: 'c-1' } }));
    expect(resolveOverride('Asset', 'A')).toEqual({ name: 'A', folderPath: 'Finance' });
  });

  it('matches the folder-scoped entry when the caller names a folder', () => {
    install(() => ({
      'asset.A': { name: 'unscoped' },
      'asset.A.Shared/Apps': { name: 'scoped' },
    }));
    expect(resolveOverride('Asset', 'A', 'Shared/Apps')?.name).toBe('scoped');
  });

  it('matches the scoped folder segment case-sensitively too', () => {
    install(() => ({
      'asset.A.Shared/Apps': { name: 'scoped' },
    }));
    expect(resolveOverride('Asset', 'A', 'shared/apps')).toBeUndefined();
  });

  it('falls back to the unscoped entry when the scoped key is not published — solution-inline shape', () => {
    install(() => ({ 'asset.A': { name: 'unscoped' } }));
    expect(resolveOverride('Asset', 'A', 'Shared/Apps')?.name).toBe('unscoped');
  });

  it('does not narrow an unscoped call to a folder-scoped entry either', () => {
    install(() => ({ 'asset.A.Shared/Apps': { name: 'scoped' } }));
    expect(resolveOverride('Asset', 'A')).toBeUndefined();
  });

  it('addresses an entry by type and name alone — the target folder rides in the value', () => {
    install(() => ({ 'asset.A': { name: 'A', folderPath: 'Finance/Prod' } }));
    expect(resolveOverride('Asset', 'A')?.folderPath).toBe('Finance/Prod');
  });

  it('reports undefined for an unlisted resource, leaving the caller on its own name', () => {
    install(() => ASSET);
    expect(resolveOverride('Asset', 'Other')).toBeUndefined();
    expect(resolveOverride('Bucket', 'MyAsset')).toBeUndefined();
  });

  it('reports undefined when no host published a table', () => {
    expect(resolveOverride('Asset', 'MyAsset')).toBeUndefined();
  });

  it('re-reads the channel per lookup, so a host installed later is seen', () => {
    expect(resolveOverride('Asset', 'MyAsset')).toBeUndefined();

    install(() => ASSET);
    expect(resolveOverride('Asset', 'MyAsset')?.name).toBe('Prod-MyAsset');
  });

  it('asks the host per lookup, so a pooled process answers each invocation from its own table', () => {
    let current: ResourceOverrides | undefined;
    install(() => current);

    current = { 'asset.Shared': { name: 'user-A' } };
    expect(resolveOverride('Asset', 'Shared')?.name).toBe('user-A');
    current = { 'asset.Shared': { name: 'user-B' } };
    expect(resolveOverride('Asset', 'Shared')?.name).toBe('user-B');
  });

  it('degrades to no overrides when the host source throws, instead of failing the lookup', () => {
    install(() => {
      throw new Error('host broke');
    });
    expect(resolveOverride('Asset', 'MyAsset')).toBeUndefined();
  });
});

describe('resolveOverride — unavailable entries', () => {
  const { UNAVAILABLE_REASON_PREVIEW, UNAVAILABLE_REASON_UNKNOWN } = OVERRIDE_TEST_CONSTANTS;
  const PREVIEW: ResourceOverrides = { 'process.Invoices': { unavailable: UNAVAILABLE_REASON_PREVIEW } };
  const PREVIEW_MESSAGE =
    'Process "Invoices" is part of this solution and is not available in preview. Debug or deploy the solution to use it.';

  it('stops a lookup that names no folder with a ValidationError that says to debug or deploy the solution', () => {
    install(() => PREVIEW);
    expect(() => resolveOverride('Process', 'Invoices')).toThrow(ValidationError);
    expect(() => resolveOverride('Process', 'Invoices')).toThrow(PREVIEW_MESSAGE);
  });

  it("stops a lookup that names '.', the folder the code runs in", () => {
    install(() => PREVIEW);
    expect(() => resolveOverride('Process', 'Invoices', '.')).toThrow(PREVIEW_MESSAGE);
  });

  it("stops a lookup that names the Solution's own folder, as its tooling spells it", () => {
    install(() => PREVIEW);
    expect(() => resolveOverride('Process', 'Invoices', 'solution_folder')).toThrow(PREVIEW_MESSAGE);
  });

  it('lets a lookup that names a folder by path through, without redirecting it', () => {
    install(() => PREVIEW);
    expect(resolveOverride('Process', 'Invoices', TEST_CONSTANTS.FOLDER_PATH)).toEqual({ name: undefined, folderPath: undefined });
  });

  it('lets a lookup that names a folder by key or id through, though the key carries no folder', () => {
    install(() => PREVIEW);
    expect(resolveOverride('Process', 'Invoices', undefined, { folderKey: TEST_CONSTANTS.FOLDER_KEY })).toEqual({
      name: undefined,
      folderPath: undefined,
    });
    expect(resolveOverride('Process', 'Invoices', undefined, { folderId: TEST_CONSTANTS.FOLDER_ID })).toEqual({
      name: undefined,
      folderPath: undefined,
    });
  });

  it('judges by the folder it is given, not the one the key carries', () => {
    install(() => PREVIEW);
    expect(() => resolveOverride('Process', 'Invoices', undefined, {})).toThrow(PREVIEW_MESSAGE);
  });

  it('names a handle kind with a capital, as the services label it', () => {
    install(() => PREVIEW);
    expect(() => resolveOverride('process', 'Invoices')).toThrow(PREVIEW_MESSAGE);
  });

  it('words a reason it does not know generically', () => {
    install(() => ({ 'queue.Orders': { unavailable: UNAVAILABLE_REASON_UNKNOWN } }));
    expect(() => resolveOverride('Queue', 'Orders')).toThrow('Queue "Orders" is not available where this app runs.');
  });

  it('treats an empty reason as no mark', () => {
    install(() => ({ 'process.Invoices': { unavailable: '' } }));
    expect(resolveOverride('Process', 'Invoices')).toEqual({ name: undefined, folderPath: undefined });
  });
});

describe('resolveConnectionOverride', () => {
  const { CONNECTION_ID, CONNECTION_ID_2, FOLDER_KEY } = IS_TEST_CONSTANTS;
  const { TARGET_CONNECTION_ID, TARGET_CONNECTION_FOLDER_KEY } = OVERRIDE_TEST_CONSTANTS;

  it('reads the target id from ConnectionId and its folder from folderKey', () => {
    install(() => ({
      [`connection.${CONNECTION_ID}`]: { ConnectionId: TARGET_CONNECTION_ID, folderKey: TARGET_CONNECTION_FOLDER_KEY },
    }));
    expect(resolveConnectionOverride(CONNECTION_ID)).toEqual({
      connectionId: TARGET_CONNECTION_ID,
      folderKey: TARGET_CONNECTION_FOLDER_KEY,
    });
  });

  it('falls back to connectionId when the entry spells the id property in camelCase', () => {
    install(() => ({ [`connection.${CONNECTION_ID}`]: { connectionId: TARGET_CONNECTION_ID } }));
    expect(resolveConnectionOverride(CONNECTION_ID)).toEqual({ connectionId: TARGET_CONNECTION_ID, folderKey: undefined });
  });

  it('prefers ConnectionId when an entry carries both spellings', () => {
    install(() => ({
      [`connection.${CONNECTION_ID}`]: { ConnectionId: TARGET_CONNECTION_ID, connectionId: CONNECTION_ID_2 },
    }));
    expect(resolveConnectionOverride(CONNECTION_ID)?.connectionId).toBe(TARGET_CONNECTION_ID);
  });

  it('treats empty properties as absent', () => {
    install(() => ({ [`connection.${CONNECTION_ID}`]: { ConnectionId: '', folderKey: '' } }));
    expect(resolveConnectionOverride(CONNECTION_ID)).toEqual({ connectionId: undefined, folderKey: undefined });
  });

  it('matches a key whose GUID differs from the caller id only in case', () => {
    install(() => ({ [`connection.${CONNECTION_ID}`]: { ConnectionId: TARGET_CONNECTION_ID } }));
    expect(resolveConnectionOverride(CONNECTION_ID.toUpperCase())?.connectionId).toBe(TARGET_CONNECTION_ID);

    install(() => ({ [`connection.${CONNECTION_ID.toUpperCase()}`]: { ConnectionId: TARGET_CONNECTION_ID } }));
    expect(resolveConnectionOverride(CONNECTION_ID)?.connectionId).toBe(TARGET_CONNECTION_ID);
  });

  it('prefers the exact key over one that differs only in case', () => {
    install(() => ({
      [`connection.${CONNECTION_ID.toUpperCase()}`]: { ConnectionId: CONNECTION_ID_2 },
      [`connection.${CONNECTION_ID}`]: { ConnectionId: TARGET_CONNECTION_ID },
    }));
    expect(resolveConnectionOverride(CONNECTION_ID)?.connectionId).toBe(TARGET_CONNECTION_ID);
  });

  it('reads only connection entries, not another kind keyed by the same text', () => {
    install(() => ({ [`asset.${CONNECTION_ID}`]: { ConnectionId: TARGET_CONNECTION_ID, folderKey: FOLDER_KEY } }));
    expect(resolveConnectionOverride(CONNECTION_ID)).toBeUndefined();
  });

  it('reports undefined for an unlisted connection, and when no host published a table', () => {
    expect(resolveConnectionOverride(CONNECTION_ID)).toBeUndefined();

    install(() => ({ [`connection.${CONNECTION_ID_2}`]: { ConnectionId: TARGET_CONNECTION_ID } }));
    expect(resolveConnectionOverride(CONNECTION_ID)).toBeUndefined();
  });

  it('degrades to no override when the host source throws', () => {
    install(() => {
      throw new Error('host broke');
    });
    expect(resolveConnectionOverride(CONNECTION_ID)).toBeUndefined();
  });
});
