import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '../../config/unified-setup';
import { Settings } from '../../../../src/services/platform/settings';
import { PlatformSettingKey, type PlatformSetting } from '../../../../src/models/platform';

const modes: InitMode[] = ['v1'];

const ALL_KEYS = Object.values(PlatformSettingKey);

// Marker the overwrite test appends to a value. Concurrent runs share the test user, so a
// snapshot can catch another run's marked value: stripping it keeps the true original.
const TEST_VALUE_SUFFIX = '-sdktest';
const TRAILING_TEST_VALUE_SUFFIXES = new RegExp(`(${TEST_VALUE_SUFFIX})+$`);

describeIntegration('Platform Settings - Integration Tests', 'both', modes, () => {
  let settings!: Settings;
  let userId!: string;
  // Snapshot of every stored setting, restored in afterAll so the suite leaves the
  // shared environment exactly as it found it.
  let originalSettings!: PlatformSetting[];
  // The single row the write tests round-trip.
  let originalSetting!: PlatformSetting;

  beforeAll(async () => {
    const service = getServices().settings;
    if (!service) {
      throw new Error('Settings service is not registered for this init mode');
    }
    settings = service;

    // Settings are scoped to (organization, user). The organization comes from the SDK
    // instance, so only the user has to be supplied — the SDK cannot derive the calling
    // user from a PAT.
    // `identityTestUserId` keeps its name from the already-provisioned
    // `UIPATH_IDENTITY_TEST_USER_ID` repository secret; it is test plumbing, not public API.
    const { identityTestUserId } = getTestConfig();
    if (!identityTestUserId) {
      throw new Error(
        'IDENTITY_TEST_USER_ID must be configured; platform settings are scoped to ' +
          '(organization, user) and the user cannot be derived from a PAT.'
      );
    }
    userId = identityTestUserId;

    // Any supported key with a stored value works — the write tests round-trip it and
    // restore the original, so nothing needs to be configured per environment.
    const stored = await settings.getUserSettings(ALL_KEYS, userId);
    if (stored.length === 0) {
      throw new Error(
        `No supported platform setting has a stored value for user ${userId}; the settings ` +
          'round-trip cannot be verified. Point IDENTITY_TEST_USER_ID at a user who has ' +
          'set at least one of them.'
      );
    }
    originalSettings = stored.map((s) => ({
      ...s,
      value: s.value.replace(TRAILING_TEST_VALUE_SUFFIXES, ''),
    }));
    originalSetting = originalSettings[0];
  });

  afterAll(async () => {
    if (!settings || !originalSettings?.length || !userId) return;
    // Restore from the snapshot — never hardcoded assumed values.
    await settings.updateUserSettings(
      originalSettings.map((s) => ({ key: s.key, value: s.value })),
      userId
    );
  });

  describe('getUserSettings', () => {
    it('should retrieve a setting with its value and scope fields', () => {
      expect(ALL_KEYS).toContain(originalSetting.key);
      expect(typeof originalSetting.id).toBe('number');
      expect(typeof originalSetting.value).toBe('string');
      expect(typeof originalSetting.organizationId).toBe('string');
      expect(typeof originalSetting.userId).toBe('string');
    });

    it('should expose the organization as organizationId, not the wire partitionGlobalId', () => {
      expect(originalSetting.organizationId).toBeTruthy();
      expect(originalSetting).not.toHaveProperty('partitionGlobalId');
    });

    it('should return no more rows than the number of keys requested', async () => {
      // Keys with nothing stored are omitted rather than returned with an empty value
      const result = await settings.getUserSettings(ALL_KEYS, userId);

      expect(result.length).toBeLessThanOrEqual(ALL_KEYS.length);
      result.forEach((setting) => expect(ALL_KEYS).toContain(setting.key));
    });

    it('should retrieve a single key when only that key is requested', async () => {
      const result = await settings.getUserSettings([originalSetting.key], userId);

      expect(result).toHaveLength(1);
      expect(result[0].key).toBe(originalSetting.key);
    });

    it('should scope the read to the organization the SDK was initialized against', async () => {
      // The organization is no longer a parameter — the rows must still come back
      // scoped to this organization
      const result = await settings.getUserSettings([originalSetting.key], userId);

      expect(result).toHaveLength(1);
      expect(result[0].organizationId).toBe(originalSetting.organizationId);
      expect(result[0].userId).toBe(originalSetting.userId);
    });
  });

  describe('updateUserSettings', () => {
    it('should overwrite a setting value and return the stored row', async () => {
      const newValue = `${originalSetting.value}${TEST_VALUE_SUFFIX}`;
      // A concurrent run writes the same two values to this row, so a read-back can
      // see either; the row each write returns is the proof that it was stored.
      const suiteValues = [originalSetting.value, newValue];

      const updated = await settings.updateUserSettings(
        [{ key: originalSetting.key, value: newValue }],
        userId
      );

      expect(Array.isArray(updated)).toBe(true);
      const updatedRow = updated.find((s) => s.key === originalSetting.key);
      expect(updatedRow?.value).toBe(newValue);
      expect(typeof updatedRow?.id).toBe('number');

      const afterWrite = await settings.getUserSettings([originalSetting.key], userId);
      expect(suiteValues).toContain(afterWrite.find((s) => s.key === originalSetting.key)?.value);

      // Restore immediately so a later failure cannot leave the modified value behind
      const restored = await settings.updateUserSettings(
        [{ key: originalSetting.key, value: originalSetting.value }],
        userId
      );
      expect(restored.find((s) => s.key === originalSetting.key)?.value).toBe(
        originalSetting.value
      );

      const afterRestore = await settings.getUserSettings([originalSetting.key], userId);
      expect(suiteValues).toContain(
        afterRestore.find((s) => s.key === originalSetting.key)?.value
      );
    });

    it('should upsert every submitted setting in one request', async () => {
      if (originalSettings.length < 2) {
        throw new Error(
          'Test user has fewer than 2 stored platform settings; the bulk write path cannot ' +
            'be verified without creating keys this suite has no way to remove.'
        );
      }

      // Writes each setting's existing value back, so the call is a no-op on the
      // environment while still exercising the multi-item path end to end.
      const batch = originalSettings.map((s) => ({ key: s.key, value: s.value }));

      const updated = await settings.updateUserSettings(batch, userId);

      expect(updated.length).toBe(batch.length);
      batch.forEach(({ key, value }) => {
        expect(updated.find((s) => s.key === key)?.value).toBe(value);
      });
    });

    it('should write against the same user the read returned', async () => {
      const updated = await settings.updateUserSettings(
        [{ key: originalSetting.key, value: originalSetting.value }],
        userId
      );

      expect(updated.find((s) => s.key === originalSetting.key)?.userId).toBe(userId);
    });
  });
});
