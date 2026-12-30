// ===== IMPORTS =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MaestroProcessesService } from '../../../../src/services/maestro/processes';
import { MAESTRO_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { ApiClient } from '../../../../src/core/http/api-client';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { TimeInterval } from '../../../../src/models/maestro';
import {
  MAESTRO_TEST_CONSTANTS,
  BPMN_INCIDENT_TEST_CONSTANTS,
  createMockProcess,
  createMockProcessesApiResponse,
  createMockTopRunCountResponse,
  createMockInstanceStatusTimeline,
  createMockIncidentTimelineResponse,
  createMockTopFaultedCountResponse,
  createMockTopDurationResponse,
  createMockTopElementFailedCountResponse,
  createMockError,
  TEST_CONSTANTS
} from '../../../utils/mocks';
import { createServiceTestDependencies, createMockApiClient } from '../../../utils/setup';

// ===== MOCKING =====
// Mock the dependencies
vi.mock('../../../../src/core/http/api-client');

// ===== TEST SUITE =====
describe('MaestroProcessesService', () => {
  let service: MaestroProcessesService;
  let mockApiClient: any;

  beforeEach(async () => {
    // Create mock instances using centralized setup
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    // Mock the ApiClient constructor
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    service = new MaestroProcessesService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getAll', () => {
    it('should return all processes with instance statistics', async () => {

      const mockApiResponse = createMockProcessesApiResponse([
        createMockProcess(),
        createMockProcess({
          processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY_2,
          packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
          name: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2
        })
      ]);
      mockApiClient.get.mockResolvedValue(mockApiResponse);


      const result = await service.getAll();


      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
        { params: {} }
      );

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
        name: MAESTRO_TEST_CONSTANTS.PACKAGE_ID, // name should be set to packageId
        folderKey: MAESTRO_TEST_CONSTANTS.FOLDER_KEY,
        folderName: 'Test Folder'
      });

      expect(result[1]).toMatchObject({
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY_2,
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
        name: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
        folderKey: MAESTRO_TEST_CONSTANTS.FOLDER_KEY,
        folderName: 'Test Folder'
      });
    });

    it('should handle empty processes array', async () => {

      const mockApiResponse = { processes: [] };
      mockApiClient.get.mockResolvedValue(mockApiResponse);


      const result = await service.getAll();


      expect(result).toEqual([]);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
        { params: {} }
      );
    });

    it('should handle undefined processes in response', async () => {

      const mockApiResponse = {};
      mockApiClient.get.mockResolvedValue(mockApiResponse);


      const result = await service.getAll();


      expect(result).toEqual([]);
    });

    it('should handle response without processes property', async () => {

      const mockApiResponse = {
        // Response has data but no processes property
        someOtherProperty: MAESTRO_TEST_CONSTANTS.OTHER_PROPERTY,
        metadata: { count: 0 }
      };
      mockApiClient.get.mockResolvedValue(mockApiResponse);


      const result = await service.getAll();


      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
        { params: {} }
      );
      expect(result).toEqual([]);
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(0);
    });

    it('should handle API errors', async () => {

      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);


      await expect(service.getAll()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should set name field to packageId for each process', async () => {

      const mockApiResponse = createMockProcessesApiResponse([
        createMockProcess({
          processKey: MAESTRO_TEST_CONSTANTS.CUSTOM_PROCESS_KEY,
          packageId: MAESTRO_TEST_CONSTANTS.CUSTOM_PACKAGE_ID
        })
      ]);

      mockApiClient.get.mockResolvedValue(mockApiResponse);


      const result = await service.getAll();


      expect(result[0].name).toBe(MAESTRO_TEST_CONSTANTS.CUSTOM_PACKAGE_ID);
    });

    it('should forward filter options as query params and convert dates to ISO strings', async () => {
      const startTime = new Date('2026-04-01T00:00:00Z');
      const endTime = new Date('2026-05-01T00:00:00Z');
      mockApiClient.get.mockResolvedValue({ processes: [] });

      await service.getAll({
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
        startTime,
        endTime,
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
        {
          params: {
            processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
            startedTimeUtcStart: startTime.toISOString(),
            startedTimeUtcEnd: endTime.toISOString(),
          },
        }
      );
    });

    it('should omit undefined filters from query params', async () => {
      mockApiClient.get.mockResolvedValue({ processes: [] });

      await service.getAll({ packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
        { params: { packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID } }
      );
    });
  });

  describe('getIncidents', () => {
    const incident = {
      instanceId: BPMN_INCIDENT_TEST_CONSTANTS.INSTANCE_ID,
      elementId: BPMN_INCIDENT_TEST_CONSTANTS.TASK_ELEMENT_ID,
      errorTimeUtc: BPMN_INCIDENT_TEST_CONSTANTS.ERROR_TIME_UTC,
    };

    it('should fetch the process incidents and annotate them with BPMN element details', async () => {
      mockApiClient.get
        .mockResolvedValueOnce([incident])
        .mockResolvedValueOnce(BPMN_INCIDENT_TEST_CONSTANTS.BPMN_XML);

      const result = await service.getIncidents(MAESTRO_TEST_CONSTANTS.PROCESS_KEY, BPMN_INCIDENT_TEST_CONSTANTS.FOLDER_KEY);

      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        1,
        MAESTRO_ENDPOINTS.INCIDENTS.GET_BY_PROCESS(MAESTRO_TEST_CONSTANTS.PROCESS_KEY),
        { headers: expect.objectContaining({ [FOLDER_KEY]: BPMN_INCIDENT_TEST_CONSTANTS.FOLDER_KEY }) }
      );
      expect(result).toHaveLength(1);
      expect(result[0].errorTime).toBe(BPMN_INCIDENT_TEST_CONSTANTS.ERROR_TIME_UTC);
      expect(result[0].incidentElementActivityName).toBe(BPMN_INCIDENT_TEST_CONSTANTS.TASK_ELEMENT_NAME);
      // The route returns neither key
      expect(result[0].processKey).toBe(MAESTRO_TEST_CONSTANTS.PROCESS_KEY);
      expect(result[0].folderKey).toBe(BPMN_INCIDENT_TEST_CONSTANTS.FOLDER_KEY);
    });

    it('should return no incidents when the response carries none', async () => {
      mockApiClient.get.mockResolvedValueOnce(null);

      await expect(
        service.getIncidents(MAESTRO_TEST_CONSTANTS.PROCESS_KEY, BPMN_INCIDENT_TEST_CONSTANTS.FOLDER_KEY)
      ).resolves.toEqual([]);
    });

    it('should handle API errors', async () => {
      mockApiClient.get.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        service.getIncidents(MAESTRO_TEST_CONSTANTS.PROCESS_KEY, BPMN_INCIDENT_TEST_CONSTANTS.FOLDER_KEY)
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getTopRunCount', () => {
    const mockResponse = [
      createMockTopRunCountResponse(),
      createMockTopRunCountResponse({
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
        runCount: MAESTRO_TEST_CONSTANTS.RUN_COUNT_PROCESS_2,
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY_2
      })
    ];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve top processes by run count', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getTopRunCount(startDate, endDate);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_BY_RUN_COUNT,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false
          }
        },
        {}
      );
      expect(result).toHaveLength(2);
      expect(result[0].packageId).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].name).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].runCount).toBe(MAESTRO_TEST_CONSTANTS.RUN_COUNT_PROCESS_1);
    });

    it('should return empty array when API returns null', async () => {
      mockApiClient.post.mockResolvedValue(null);

      const result = await service.getTopRunCount(startDate, endDate);

      expect(result).toEqual([]);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        service.getTopRunCount(startDate, endDate)
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getInstanceStatusTimeline', () => {
    const mockResponse = [
      createMockInstanceStatusTimeline(),
      createMockInstanceStatusTimeline({
        startTime: MAESTRO_TEST_CONSTANTS.INSIGHTS_DATE_2,
        status: MAESTRO_TEST_CONSTANTS.INSIGHTS_STATUS_FAULTED,
        count: MAESTRO_TEST_CONSTANTS.INSIGHTS_COUNT_1,
      }),
    ];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve instance status by date', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getInstanceStatusTimeline(startDate, endDate);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_STATUS_BY_DATE,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false,
          },
          timeSliceUnit: TimeInterval.Day,
          timezoneOffset: new Date().getTimezoneOffset() * -1,
        },
        {},
      );
      expect(result).toHaveLength(2);
      expect(result[0].startTime).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_DATE_1);
      expect(result[0].status).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_STATUS_COMPLETED);
      expect(result[0].count).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_COUNT_2);
    });

    it('should pass groupBy as timeSliceUnit to the API', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      await service.getInstanceStatusTimeline(startDate, endDate, {
        groupBy: TimeInterval.Hour,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_STATUS_BY_DATE,
        expect.objectContaining({
          timeSliceUnit: TimeInterval.Hour,
        }),
        {},
      );
    });

    it('should forward packageId, version, and processKeys filters into commonParams', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      await service.getInstanceStatusTimeline(startDate, endDate, {
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
        version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
        processKeys: [MAESTRO_TEST_CONSTANTS.PROCESS_KEY],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_STATUS_BY_DATE,
        expect.objectContaining({
          commonParams: expect.objectContaining({
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
            version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
            processKeys: [MAESTRO_TEST_CONSTANTS.PROCESS_KEY],
          }),
        }),
        {},
      );
    });

    it('should return empty array when API returns null', async () => {
      mockApiClient.post.mockResolvedValue(null);

      const result = await service.getInstanceStatusTimeline(startDate, endDate);

      expect(result).toEqual([]);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(
        createMockError(MAESTRO_TEST_CONSTANTS.ERROR_INSIGHTS_FAILED),
      );

      await expect(
        service.getInstanceStatusTimeline(startDate, endDate),
      ).rejects.toThrow(MAESTRO_TEST_CONSTANTS.ERROR_INSIGHTS_FAILED);
    });
  });

  describe('getIncidentsTimeline', () => {
    const mockApiResponse = {
      dataPoints: [
        createMockIncidentTimelineResponse(),
        createMockIncidentTimelineResponse({
          startTime: MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_BUCKET_START_2,
          endTime: MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_BUCKET_END_2,
          count: MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_COUNT_2,
        }),
      ],
    };

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve incidents timeline and unwrap dataPoints', async () => {
      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.getIncidentsTimeline(startDate, endDate);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INCIDENTS_BY_TIME_WINDOW,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false,
          },
          timeSliceUnit: TimeInterval.Day,
          timezoneOffset: new Date().getTimezoneOffset() * -1,
        },
        {},
      );
      expect(result).toHaveLength(2);
      expect(result[0].startTime).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_BUCKET_START_1);
      expect(result[0].endTime).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_BUCKET_END_1);
      expect(result[0].count).toBe(MAESTRO_TEST_CONSTANTS.INSIGHTS_INCIDENT_COUNT_1);
    });

    it('should pass groupBy as timeSliceUnit to the API', async () => {
      mockApiClient.post.mockResolvedValue(mockApiResponse);

      await service.getIncidentsTimeline(startDate, endDate, {
        groupBy: TimeInterval.Week,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INCIDENTS_BY_TIME_WINDOW,
        expect.objectContaining({
          timeSliceUnit: TimeInterval.Week,
        }),
        {},
      );
    });

    it('should forward packageId, version, and processKeys filters into commonParams', async () => {
      mockApiClient.post.mockResolvedValue(mockApiResponse);

      await service.getIncidentsTimeline(startDate, endDate, {
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
        version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
        processKeys: [MAESTRO_TEST_CONSTANTS.PROCESS_KEY],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INCIDENTS_BY_TIME_WINDOW,
        expect.objectContaining({
          commonParams: expect.objectContaining({
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
            version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
            processKeys: [MAESTRO_TEST_CONSTANTS.PROCESS_KEY],
          }),
        }),
        {},
      );
    });

    it('should return empty array when API returns null', async () => {
      mockApiClient.post.mockResolvedValue(null);

      const result = await service.getIncidentsTimeline(startDate, endDate);

      expect(result).toEqual([]);
    });

    it('should return empty array when dataPoints is missing', async () => {
      mockApiClient.post.mockResolvedValue({});

      const result = await service.getIncidentsTimeline(startDate, endDate);

      expect(result).toEqual([]);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(
        createMockError(MAESTRO_TEST_CONSTANTS.ERROR_INCIDENTS_TIMELINE_FAILED),
      );

      await expect(
        service.getIncidentsTimeline(startDate, endDate),
      ).rejects.toThrow(MAESTRO_TEST_CONSTANTS.ERROR_INCIDENTS_TIMELINE_FAILED);
    });
  });

  describe('getTopFaultedCount', () => {
    const mockResponse = [
      createMockTopFaultedCountResponse(),
      createMockTopFaultedCountResponse({
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
        runCount: MAESTRO_TEST_CONSTANTS.FAULTED_COUNT_PROCESS_2,
      })
    ];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve top processes by failure count and rename runCount to faultedCount', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getTopFaultedCount(startDate, endDate, {
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_WITH_FAILURE,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false,
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
          }
        },
        {}
      );
      expect(result).toHaveLength(2);
      expect(result[0].packageId).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].name).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].faultedCount).toBe(MAESTRO_TEST_CONSTANTS.FAULTED_COUNT_PROCESS_1);
      expect((result[0] as any).runCount).toBeUndefined();
      expect(result[0].processKey).toBeNull();
    });

    it('should report the process key it was filtered by', async () => {
      mockApiClient.post.mockResolvedValue([createMockTopFaultedCountResponse()]);

      const [row] = await service.getTopFaultedCount(new Date('2026-04-01T00:00:00Z'), new Date('2026-05-01T00:00:00Z'), {
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
      });

      expect(row.processKey).toBe(MAESTRO_TEST_CONSTANTS.PROCESS_KEY);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        service.getTopFaultedCount(startDate, endDate)
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getTopElementFailedCount', () => {
    const mockResponse = [
      createMockTopElementFailedCountResponse(),
      createMockTopElementFailedCountResponse({
        elementName: MAESTRO_TEST_CONSTANTS.ELEMENT_NAME_2,
        elementType: MAESTRO_TEST_CONSTANTS.ELEMENT_TYPE_2,
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY_2,
        count: MAESTRO_TEST_CONSTANTS.ELEMENT_FAILED_COUNT_2,
      })
    ];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve top elements by failure count', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getTopElementFailedCount(startDate, endDate, {
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.TOP_ELEMENTS_WITH_FAILURE,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false,
            processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
          }
        },
        {}
      );
      expect(result).toHaveLength(2);
      expect(result[0].elementName).toBe(MAESTRO_TEST_CONSTANTS.ELEMENT_NAME_1);
      expect(result[0].elementType).toBe(MAESTRO_TEST_CONSTANTS.ELEMENT_TYPE_1);
      expect(result[0].failedCount).toBe(MAESTRO_TEST_CONSTANTS.ELEMENT_FAILED_COUNT_1);
      expect((result[0] as any).count).toBeUndefined();
      expect(result[0].processKey).toBe(MAESTRO_TEST_CONSTANTS.PROCESS_KEY);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        service.getTopElementFailedCount(startDate, endDate)
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getTopExecutionDuration', () => {
    const mockResponse = [
      createMockTopDurationResponse(),
      createMockTopDurationResponse({
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID_2,
        duration: MAESTRO_TEST_CONSTANTS.DURATION_PROCESS_2,
        processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY_2
      })
    ];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');

    it('should retrieve top processes by duration', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getTopExecutionDuration(startDate, endDate, {
        packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_BY_DURATION,
        {
          commonParams: {
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            isCaseManagement: false,
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
          }
        },
        {}
      );
      expect(result).toHaveLength(2);
      expect(result[0].packageId).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].name).toBe(MAESTRO_TEST_CONSTANTS.PACKAGE_ID);
      expect(result[0].duration).toBe(MAESTRO_TEST_CONSTANTS.DURATION_PROCESS_1);
    });
  });

  describe('getElementStats', () => {
    const mockResponse = [...MAESTRO_TEST_CONSTANTS.MOCK_ELEMENT_STATS];

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');
    const statsRequest = {
      processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
      packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
      packageVersion: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
      startTime: startDate,
      endTime: endDate,
    };

    it('should retrieve element stats', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getElementStats(statsRequest);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.ELEMENT_COUNT_BY_STATUS,
        {
          commonParams: {
            processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION
          }
        },
        {}
      );
      expect(result).toHaveLength(2);
      expect(result[0].elementId).toBe('Event_start');
      expect(result[0].successCount).toBe(2);
      expect(result[0].avgDurationMs).toBe(855);
      expect(result[1].failCount).toBe(1);
      expect(result[1].p95DurationMs).toBe(1107);
    });

    it('should return empty array when API returns null', async () => {
      mockApiClient.post.mockResolvedValue(null);

      const result = await service.getElementStats(statsRequest);

      expect(result).toEqual([]);
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getElementStats(statsRequest)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getInstanceStats', () => {
    const mockResponse = MAESTRO_TEST_CONSTANTS.MOCK_INSTANCE_STATS;

    const startDate = new Date('2026-04-01T00:00:00Z');
    const endDate = new Date('2026-05-01T00:00:00Z');
    const statsRequest = {
      processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
      packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
      packageVersion: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION,
      startTime: startDate,
      endTime: endDate,
    };

    it('should retrieve instance stats', async () => {
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await service.getInstanceStats(statsRequest);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_COUNT_BY_STATUS,
        {
          commonParams: {
            processKey: MAESTRO_TEST_CONSTANTS.PROCESS_KEY,
            packageId: MAESTRO_TEST_CONSTANTS.PACKAGE_ID,
            startTime: startDate.getTime(),
            endTime: endDate.getTime(),
            version: MAESTRO_TEST_CONSTANTS.PACKAGE_VERSION
          }
        },
        {}
      );
      expect(result.totalCount).toBe(276);
      expect(result.completedCount).toBe(275);
      expect(result.transitioningCount).toBe(1);
      expect(result.avgDurationMs).toBe(3992314);
      expect(result.minDurationMs).toBe(763);
      expect(result.maxDurationMs).toBe(8702314);
      expect(result.p50DurationMs).toBe(3500000);
      expect(result.p95DurationMs).toBe(6500000);
      expect(result.p99DurationMs).toBe(8000000);
      expect((result as any).countOfAllInstances).toBeUndefined();
      expect((result as any).countOfRunning).toBeUndefined();
    });

    it('should handle API errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getInstanceStats(statsRequest)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });
});
