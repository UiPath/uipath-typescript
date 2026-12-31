// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// Imported through the subpath barrel, the way consumers reach it — this also catches a
// barrel that stops re-exporting the class or the enums as runtime values.
import {
  Directory,
  PlatformDirectoryEntityType,
  PlatformDirectorySource,
} from '../../../../src/services/platform/directory';
import { ApiClient } from '../../../../src/core/http/api-client';
import { ValidationError } from '../../../../src/core/errors';
import {
  createBasicRawPlatformDirectoryEntry,
  createBasicRawPlatformDirectoryGroup,
  createMockError,
  PLATFORM_TEST_CONSTANTS,
  PLATFORM_USER_TEST_CONSTANTS,
  PLATFORM_GROUP_TEST_CONSTANTS,
  PLATFORM_DIRECTORY_TEST_CONSTANTS,
} from '../../../utils/mocks';
import { createServiceTestDependencies, createMockApiClient, getPrivateSDK } from '../../../utils/setup';
import { IDENTITY_DIRECTORY_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { DIRECTORY_RESOLVE_BATCH_SIZE } from '@/models/platform/directory.constants';

// ===== MOCKING =====
vi.mock('../../../../src/core/http/api-client');

// ===== TEST SUITE =====
describe('Directory Service Unit Tests', () => {
  let directoryService: Directory;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  const organizationId = PLATFORM_TEST_CONSTANTS.ORGANIZATION_ID;
  const userId = PLATFORM_USER_TEST_CONSTANTS.USER_ID;
  const groupId = PLATFORM_GROUP_TEST_CONSTANTS.GROUP_ID;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies({ organizationId });
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient as unknown as ApiClient; });

    directoryService = new Directory(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('barrel exports', () => {
    it('should expose the service class and enums as runtime values through the subpath barrel', () => {
      // A barrel using `export type *` would drop these and break every documented example
      expect(typeof Directory).toBe('function');
      expect(PlatformDirectoryEntityType.Group).toBe('group');
      expect(PlatformDirectorySource.LocalGroups).toBe('localGroups');
    });
  });

  describe('search', () => {
    it('should share one organization id resolver between services built on the same instance', async () => {
      const { instance } = createServiceTestDependencies({ organizationId });
      mockApiClient.get.mockResolvedValue([]);

      await new Directory(instance).search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);
      const resolver = getPrivateSDK(instance).organizationIdResolver;
      await new Directory(instance).search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);

      expect(resolver).toBeDefined();
      expect(getPrivateSDK(instance).organizationIdResolver).toBe(resolver);
      expect(mockApiClient.get.mock.calls[1][0]).toBe(IDENTITY_DIRECTORY_ENDPOINTS.SEARCH(organizationId));
    });

    it('should GET the search endpoint and apply the transform pipeline', async () => {
      mockApiClient.get.mockResolvedValue([createBasicRawPlatformDirectoryEntry()]);

      const results = await directoryService.search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);

      expect(mockApiClient.get.mock.calls[0][0]).toBe(IDENTITY_DIRECTORY_ENDPOINTS.SEARCH(organizationId));
      expect(results).toHaveLength(1);
      const entry = results[0];
      // Semantic renames carry their values
      expect(entry.id).toBe(PLATFORM_USER_TEST_CONSTANTS.USER_ID);
      expect(entry.name).toBe(PLATFORM_DIRECTORY_TEST_CONSTANTS.ENTRY_NAME);
      // Original wire fields are gone
      expect((entry as any).identifier).toBeUndefined();
      expect((entry as any).identityName).toBeUndefined();
      expect((entry as any).objectType).toBeUndefined();
      // Numeric code is mapped to the enum
      expect(entry.type).toBe(PlatformDirectoryEntityType.User);
    });

    it('should map group and application type codes', async () => {
      mockApiClient.get.mockResolvedValue([
        createBasicRawPlatformDirectoryEntry({ type: 1, objectType: 'DirectoryGroup' }),
        createBasicRawPlatformDirectoryEntry({ type: 2, objectType: 'Application' }),
      ]);

      const results = await directoryService.search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);

      expect(results[0].type).toBe(PlatformDirectoryEntityType.Group);
      expect(results[1].type).toBe(PlatformDirectoryEntityType.Application);
    });

    it('should send filters under the wire param names', async () => {
      mockApiClient.get.mockResolvedValue([]);

      await directoryService.search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX, {
        entityType: PlatformDirectoryEntityType.Group,
        sources: [PlatformDirectorySource.LocalGroups, PlatformDirectorySource.DirectoryGroups],
      });

      const spec = mockApiClient.get.mock.calls[0][1] as { params: Record<string, unknown> };
      expect(spec.params.startsWith).toBe(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);
      expect(spec.params.entityType).toBe('group');
      expect(spec.params.sourceFilter).toEqual(['localGroups', 'directoryGroups']);
      expect(spec.params).not.toHaveProperty('sources');
    });

    it('should send only the prefix when no options are given', async () => {
      mockApiClient.get.mockResolvedValue([]);

      await directoryService.search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);

      const spec = mockApiClient.get.mock.calls[0][1] as { params: Record<string, unknown> };
      expect(spec.params.startsWith).toBe(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX);
      expect(spec.params).not.toHaveProperty('entityType');
      expect(spec.params).not.toHaveProperty('sourceFilter');
    });

    it('should return an empty array when nothing matches', async () => {
      mockApiClient.get.mockResolvedValue([]);

      const results = await directoryService.search('zzz');

      expect(results).toEqual([]);
    });

    it.each([
      ['empty', ''],
      ['whitespace-only', '   '],
    ])('should throw ValidationError when startsWith is %s — the API requires a search term', async (_label, term) => {
      await expect(directoryService.search(term)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(PLATFORM_DIRECTORY_TEST_CONSTANTS.ERROR_DIRECTORY_FORBIDDEN));

      await expect(directoryService.search(PLATFORM_DIRECTORY_TEST_CONSTANTS.SEARCH_PREFIX)).rejects.toThrow(
        PLATFORM_DIRECTORY_TEST_CONSTANTS.ERROR_DIRECTORY_FORBIDDEN
      );
    });
  });

  describe('getByIds', () => {
    const { UNRESOLVED_ID, ERROR_DIRECTORY_FORBIDDEN } = PLATFORM_DIRECTORY_TEST_CONSTANTS;

    it('should POST the ids and return the entries that resolved', async () => {
      const { domain: _domain, ...raw } = createBasicRawPlatformDirectoryEntry();
      mockApiClient.post.mockResolvedValue({ [userId]: { ...raw, city: 'Bellevue' }, [UNRESOLVED_ID]: null });

      const entries = await directoryService.getByIds([userId.toUpperCase(), userId, UNRESOLVED_ID]);

      const [endpoint, body] = mockApiClient.post.mock.calls[0];
      expect(endpoint).toBe(IDENTITY_DIRECTORY_ENDPOINTS.BULK_RESOLVE(organizationId));
      expect(body).toEqual({ entityIds: [userId.toLowerCase(), UNRESOLVED_ID], entityTypes: ['user'] });
      expect(entries).toHaveLength(1);
      expect(entries[0].id).toBe(userId);
      expect(entries[0].name).toBe(PLATFORM_DIRECTORY_TEST_CONSTANTS.ENTRY_NAME);
      expect(entries[0].type).toBe(PlatformDirectoryEntityType.User);
      expect(entries[0].domain).toBeNull();
      expect(entries[0]).not.toHaveProperty('city');
      expect(entries[0]).not.toHaveProperty('identifier');
      expect(entries[0]).not.toHaveProperty('identityName');
      expect(entries[0]).not.toHaveProperty('objectType');
    });

    it.each([
      ['LocalUser', PlatformDirectoryEntityType.User],
      ['DirectoryGroup', PlatformDirectoryEntityType.Group],
      ['DirectoryApplication', PlatformDirectoryEntityType.Application],
    ])('should read the kind of an entry without a type code from its object type %s', async (objectType, type) => {
      const { type: _code, ...raw } = createBasicRawPlatformDirectoryEntry({ objectType });
      mockApiClient.post.mockResolvedValue({ [userId]: raw });

      const [entry] = await directoryService.getByIds([userId]);

      expect(entry.type).toBe(type);
      expect(entry).not.toHaveProperty('objectType');
    });

    it('should send the requested principal kinds', async () => {
      mockApiClient.post.mockResolvedValue({});

      await directoryService.getByIds([groupId], { entityTypes: [PlatformDirectoryEntityType.Group] });

      expect(mockApiClient.post.mock.calls[0][1]).toEqual({ entityIds: [groupId], entityTypes: ['group'] });
    });

    it('should split more ids than one request takes and combine the results', async () => {
      const ids = Array.from({ length: DIRECTORY_RESOLVE_BATCH_SIZE + 1 }, (_, index) => `id-${index}`);
      mockApiClient.post.mockImplementation((_endpoint: string, { entityIds }: { entityIds: string[] }) =>
        Promise.resolve(Object.fromEntries(
          entityIds.map(id => [id, createBasicRawPlatformDirectoryEntry({ identifier: id })])
        ))
      );

      const entries = await directoryService.getByIds(ids);

      expect(mockApiClient.post).toHaveBeenCalledTimes(2);
      expect(entries.map(entry => entry.id)).toEqual(ids);
    });

    it.each([
      ['no ids', []],
      ['an empty id', [userId, '']],
    ])('should throw ValidationError for %s', async (_label, ids) => {
      await expect(directoryService.getByIds(ids)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(ERROR_DIRECTORY_FORBIDDEN));

      await expect(directoryService.getByIds([userId])).rejects.toThrow(ERROR_DIRECTORY_FORBIDDEN);
    });
  });

  describe('getGroupMembership', () => {
    it('should POST the user and group IDs and apply the transform pipeline', async () => {
      mockApiClient.post.mockResolvedValue([createBasicRawPlatformDirectoryGroup()]);

      const memberships = await directoryService.getGroupMembership(userId, [groupId]);

      const [endpoint, body] = mockApiClient.post.mock.calls[0];
      expect(endpoint).toBe(IDENTITY_DIRECTORY_ENDPOINTS.GROUP_MEMBERSHIP(organizationId));
      expect(body).toEqual({ userId, groupIds: [groupId] });

      expect(memberships).toHaveLength(1);
      const group = memberships[0];
      expect(group.id).toBe(groupId);
      expect(group.name).toBe(PLATFORM_GROUP_TEST_CONSTANTS.GROUP_NAME);
      expect((group as any).identifier).toBeUndefined();
      expect((group as any).objectType).toBeUndefined();
    });

    it('should return an empty array when the user is in none of the groups', async () => {
      mockApiClient.post.mockResolvedValue([]);

      const memberships = await directoryService.getGroupMembership(userId, [groupId]);

      expect(memberships).toEqual([]);
    });

    it('should throw ValidationError when userId is empty', async () => {
      await expect(
        directoryService.getGroupMembership('', [groupId])
      ).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when groupIds is empty', async () => {
      await expect(
        directoryService.getGroupMembership(userId, [])
      ).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(PLATFORM_DIRECTORY_TEST_CONSTANTS.ERROR_DIRECTORY_FORBIDDEN));

      await expect(
        directoryService.getGroupMembership(userId, [groupId])
      ).rejects.toThrow(PLATFORM_DIRECTORY_TEST_CONSTANTS.ERROR_DIRECTORY_FORBIDDEN);
    });
  });
});
