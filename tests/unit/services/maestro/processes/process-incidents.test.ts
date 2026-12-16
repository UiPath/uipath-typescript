import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ProcessIncidentsService } from '@/services/maestro/processes/process-incidents';
import { MAESTRO_ENDPOINTS } from '@/utils/constants/endpoints';
import { ApiClient } from '@/core/http/api-client';
import type { RawIncidentGetAllResponse } from '@/models/maestro/process-incidents.internal-types';
import { MAESTRO_TEST_CONSTANTS, PROCESS_INCIDENT_TEST_CONSTANTS } from '@tests/utils/constants';
import { createMockError } from '@tests/utils/mocks';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';

vi.mock('@/core/http/api-client');

const createRawIncident = (overrides: Partial<RawIncidentGetAllResponse> = {}): RawIncidentGetAllResponse => ({
  count: PROCESS_INCIDENT_TEST_CONSTANTS.COUNT,
  errorMessage: PROCESS_INCIDENT_TEST_CONSTANTS.ERROR_MESSAGE,
  errorCode: MAESTRO_TEST_CONSTANTS.ERROR_CODE,
  firstTimeUtc: PROCESS_INCIDENT_TEST_CONSTANTS.FIRST_TIME_UTC,
  processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
  ...overrides,
});

describe('ProcessIncidentsService', () => {
  let service: ProcessIncidentsService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    service = new ProcessIncidentsService(instance);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAll', () => {
    it('should fetch the incident summary and rename firstTimeUtc to firstOccuranceTime', async () => {
      mockApiClient.get.mockResolvedValue([createRawIncident()]);

      const result = await service.getAll();

      expect(mockApiClient.get).toHaveBeenCalledWith(MAESTRO_ENDPOINTS.INCIDENTS.GET_ALL, expect.anything());
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        count: PROCESS_INCIDENT_TEST_CONSTANTS.COUNT,
        errorMessage: PROCESS_INCIDENT_TEST_CONSTANTS.ERROR_MESSAGE,
        errorCode: MAESTRO_TEST_CONSTANTS.ERROR_CODE,
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
        firstOccuranceTime: PROCESS_INCIDENT_TEST_CONSTANTS.FIRST_TIME_UTC,
      });
      expect(result[0]).not.toHaveProperty('firstTimeUtc');
    });

    it('should return an empty array when the response body is empty', async () => {
      mockApiClient.get.mockResolvedValue(undefined);

      const result = await service.getAll();

      expect(result).toEqual([]);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(PROCESS_INCIDENT_TEST_CONSTANTS.ERROR_INCIDENTS_FAILED));

      await expect(service.getAll()).rejects.toThrow(PROCESS_INCIDENT_TEST_CONSTANTS.ERROR_INCIDENTS_FAILED);
    });
  });
});
