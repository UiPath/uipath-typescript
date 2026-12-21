import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getServices, getTestConfig, getActiveAuth, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import { generateRandomString } from '@tests/integration/utils/helpers';
import { isNotFoundError } from '../../../../src/core/errors';
import { resource } from '@/resources';
import { AssetValueScope, AssetValueType } from '@/models/orchestrator/assets.types';
import type { AssetGetResponse } from '../../../../src/models/orchestrator/assets.types';

const modes: InitMode[] = ['v0', 'v1'];

// The SDK exposes no create or delete for assets, so the asset the update tests work on
// is created and removed through the API directly.
async function assetsRequest(method: 'POST' | 'DELETE', path: string, folderId: number, body?: object): Promise<Response> {
  const config = getTestConfig();
  const url = `${getActiveAuth().baseUrl}/${config.orgName}/${config.tenantName}/orchestrator_/odata/Assets${path}`;
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${getActiveAuth().token}`,
      'Content-Type': 'application/json',
      'X-UIPATH-OrganizationUnitId': String(folderId),
    },
    body: body && JSON.stringify(body),
  });
}

describeIntegration('Orchestrator Assets - Integration Tests', 'both', modes, () => {
  // The update tests write a value and read it back. On an asset every run shares, another
  // run's write lands between the two, so each cell updates a Text asset of its own.
  let ownAssetName!: string;
  let ownAssetId!: number;

  beforeAll(async () => {
    const config = getTestConfig();
    // Without a folder the update tests report the missing configuration themselves
    if (!config.folderId) return;

    ownAssetName = `SdkIntegrationAsset${generateRandomString(8)}`;
    const response = await assetsRequest('POST', '', Number(config.folderId), {
      Name: ownAssetName,
      ValueScope: AssetValueScope.Global,
      ValueType: AssetValueType.Text,
      StringValue: 'initial',
    });
    if (!response.ok) {
      throw new Error(`Could not create a Text asset for the update tests (HTTP ${response.status})`);
    }
    ownAssetId = ((await response.json()) as { Id: number }).Id;
  });

  afterAll(async () => {
    if (!ownAssetId) return;
    const response = await assetsRequest('DELETE', `(${ownAssetId})`, Number(getTestConfig().folderId));
    if (!response.ok) {
      throw new Error(`Could not delete asset ${ownAssetName} (HTTP ${response.status})`);
    }
  });

  describe('getAll', () => {
    it('should retrieve all assets', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      const result = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 100,
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should retrieve assets with pagination options', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      const result = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 10,
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeLessThanOrEqual(10);
    });

    it('should retrieve assets with filter', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      const result = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 5,
        filter: "ValueType eq 'Text'",
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });
  });

  describe('getById', () => {
    it('should retrieve a specific asset by ID', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      const allAssets = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 1,
      });

      expect(allAssets.items.length, 'No assets available to test getById. Create an asset in the tenant first.').toBeGreaterThan(0);

      const assetId = allAssets.items[0].id;
      const folderId = config.folderId ? Number(config.folderId) : undefined;

      expect(folderId, 'INTEGRATION_TEST_FOLDER_ID must be configured').toBeDefined();

      const result = await assets.getById(assetId, folderId!);

      expect(result).toBeDefined();
      expect(result.id).toBe(assetId);
      expect(result.name).toBeDefined();
      expect(result.valueType).toBeDefined();
      expect(typeof result.name).toBe('string');
  });
  });

  describe('getByName', () => {
    let existing!: AssetGetResponse;

    beforeAll(async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      // One real asset in the folder gives every lookup below a name to resolve
      const allAssets = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 1,
      });
      expect(allAssets.items.length, 'No assets available to test getByName').toBeGreaterThan(0);
      existing = allAssets.items[0];
    });

    it('should retrieve an asset by name using folderKey', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      expect(config.folderKey, 'INTEGRATION_TEST_FOLDER_KEY must be configured for getByName').toBeDefined();

      const result = await assets.getByName(existing.name, { folderKey: config.folderKey });

      expect(result).toBeDefined();
      expect(result.id).toBe(existing.id);
      expect(result.name).toBe(existing.name);
      expect(result.key).toBe(existing.key);
    });

    it('should retrieve an asset by name using folderPath', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      expect(config.folderPath, 'INTEGRATION_TEST_FOLDER_PATH must be configured for getByName').toBeDefined();

      const result = await assets.getByName(existing.name, { folderPath: config.folderPath });

      expect(result).toBeDefined();
      expect(result.id).toBe(existing.id);
      expect(result.name).toBe(existing.name);
    });

    it('should retrieve an asset by a uipath_resources.ts handle', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      expect(config.folderPath, 'INTEGRATION_TEST_FOLDER_PATH must be configured for getByName').toBeDefined();

      const result = await assets.getByName(resource.asset({ name: existing.name, folderPath: config.folderPath }));

      expect(result).toBeDefined();
      expect(result.id).toBe(existing.id);
      expect(result.name).toBe(existing.name);
    });

    it('should return transformed camelCase fields (no PascalCase leaks)', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      expect(config.folderKey, 'INTEGRATION_TEST_FOLDER_KEY must be configured for getByName').toBeDefined();

      const result = await assets.getByName(existing.name, { folderKey: config.folderKey });

      // Transformed camelCase fields should be present
      expect(result.createdTime).toBeDefined();
      expect(result.valueType).toBeDefined();
      // Original PascalCase keys from the raw OData payload must be gone
      expect((result as any).CreationTime).toBeUndefined();
      expect((result as any).LastModificationTime).toBeUndefined();
      expect((result as any).ValueType).toBeUndefined();
    });

    it('should throw NotFoundError for a nonexistent asset name', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      expect(config.folderKey, 'INTEGRATION_TEST_FOLDER_KEY must be configured for getByName').toBeDefined();

      const missingName = `__uipath-sdk-nonexistent-asset-${Date.now()}`;
      await expect(
        assets.getByName(missingName, { folderKey: config.folderKey }),
      ).rejects.toSatisfy(isNotFoundError);
    });
  });

  describe('updateValueById', () => {
    it('should update an existing text asset and persist the change', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      if (!config.folderId) {
        throw new Error('INTEGRATION_TEST_FOLDER_ID must be configured to test updateValueById');
      }
      const folderId = Number(config.folderId);

      // Update the Text asset this cell created, so no other run writes to it
      const allAssets = await assets.getAll({
        folderId,
        pageSize: 20,
        filter: `name eq '${ownAssetName}'`,
      });

      if (allAssets.items.length === 0) {
        throw new Error(`Asset ${ownAssetName}, created for this cell, is not listed in the configured folder`);
      }

      const target = allAssets.items[0];
      const previousValue = target.value ?? '';
      const newValue = `sdk-test-${Date.now()}`;

      const result = await assets.updateValueById(target.id, newValue, { folderId });
      expect(result).toBeUndefined();

      const refreshed = await assets.getById(target.id, folderId);
      expect(refreshed.value).toBe(newValue);

      // Restore the asset so the suite is idempotent
      await assets.updateValueById(target.id, previousValue, { folderId });
    });
  });

  describe('getByKey', () => {
    let folderKey!: string;
    let existing!: AssetGetResponse;

    beforeAll(async () => {
      const config = getTestConfig();
      if (!config.folderKey) {
        throw new Error('INTEGRATION_TEST_FOLDER_KEY must be configured for getByKey');
      }
      folderKey = config.folderKey;

      const { assets } = getServices();
      const allAssets = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 1,
      });
      if (allAssets.items.length === 0) {
        throw new Error('No assets available in the configured folder to exercise getByKey');
      }
      existing = allAssets.items[0];
    });

    it('should retrieve an asset by its GUID key using folderKey', async () => {
      const { assets } = getServices();

      const result = await assets.getByKey(existing.key, { folderKey });

      expect(result).toBeDefined();
      expect(result.id).toBe(existing.id);
      expect(result.key).toBe(existing.key);
      expect(result.name).toBe(existing.name);

      // Transform validation — camelCase renames present, PascalCase originals absent
      expect(result.createdTime).toBeDefined();
      expect((result as any).CreationTime).toBeUndefined();
      expect((result as any).LastModificationTime).toBeUndefined();
    });

    it('should throw NotFoundError for a nonexistent asset key', async () => {
      const { assets } = getServices();

      const missingKey = '00000000-0000-0000-0000-000000000000';
      await expect(
        assets.getByKey(missingKey, { folderKey }),
      ).rejects.toSatisfy(isNotFoundError);
    });
  });

  describe('updateValue (ref-based)', () => {
    let folderId!: number;
    let folderKey!: string;
    let target!: AssetGetResponse;
    let previousValue!: string | number | boolean;

    beforeAll(async () => {
      const config = getTestConfig();
      if (!config.folderId || !config.folderKey) {
        throw new Error('INTEGRATION_TEST_FOLDER_ID and INTEGRATION_TEST_FOLDER_KEY must be configured to test updateValue');
      }
      folderId = Number(config.folderId);
      folderKey = config.folderKey;

      const { assets } = getServices();
      const allAssets = await assets.getAll({
        folderId,
        pageSize: 20,
        filter: `name eq '${ownAssetName}'`,
      });
      if (allAssets.items.length === 0) {
        throw new Error(`Asset ${ownAssetName}, created for this cell, is not listed in the configured folder`);
      }
      target = allAssets.items[0];
      previousValue = target.value ?? '';
    });

    it('should update an existing text asset via {id} ref and persist the change', async () => {
      const { assets } = getServices();
      const newValue = `sdk-test-ref-id-${Date.now()}`;

      await assets.updateValue({ id: target.id }, newValue, { folderId });

      const refreshed = await assets.getById(target.id, folderId);
      expect(refreshed.value).toBe(newValue);

      // Restore
      await assets.updateValue({ id: target.id }, previousValue, { folderId });
    });

    it('should resolve {name} via folder scoping and persist the change', async () => {
      const { assets } = getServices();
      const newValue = `sdk-test-ref-name-${Date.now()}`;

      await assets.updateValue({ name: target.name }, newValue, { folderKey });

      const refreshed = await assets.getById(target.id, folderId);
      expect(refreshed.value).toBe(newValue);

      // Restore
      await assets.updateValue({ id: target.id }, previousValue, { folderId });
    });

    it('should update through a uipath_resources.ts handle scoped to its folder', async () => {
      const { assets } = getServices();
      const config = getTestConfig();
      if (!config.folderPath) {
        throw new Error('INTEGRATION_TEST_FOLDER_PATH must be configured to update through a handle');
      }
      const newValue = `sdk-test-ref-handle-${Date.now()}`;

      await assets.updateValue(resource.asset({ name: target.name, folderPath: config.folderPath, type: 'text' }), newValue);

      const refreshed = await assets.getById(target.id, folderId);
      expect(refreshed.value).toBe(newValue);

      await assets.updateValue({ id: target.id }, previousValue, { folderId });
    });

    it('should resolve {key} (GUID) and persist the change', async () => {
      const { assets } = getServices();
      const newValue = `sdk-test-ref-key-${Date.now()}`;

      await assets.updateValue({ key: target.key }, newValue, { folderKey });

      const refreshed = await assets.getById(target.id, folderId);
      expect(refreshed.value).toBe(newValue);

      // Restore
      await assets.updateValue({ id: target.id }, previousValue, { folderId });
    });
  });

  describe('Asset structure validation', () => {
    it('should have expected fields in asset objects', async () => {
      const { assets } = getServices();
      const config = getTestConfig();

      const result = await assets.getAll({
        folderId: config.folderId ? Number(config.folderId) : undefined,
        pageSize: 1,
      });

      expect(result.items.length, 'No assets available to validate structure').toBeGreaterThan(0);

      const asset = result.items[0];

      expect(asset).toBeDefined();
      expect(asset.id).toBeDefined();
      expect(asset.name).toBeDefined();
      expect(asset.key).toBeDefined();
      expect(asset.valueType).toBeDefined();
      expect(typeof asset.id).toBe('number');
      expect(typeof asset.name).toBe('string');
      expect(typeof asset.key).toBe('string');
    });
  });
});
