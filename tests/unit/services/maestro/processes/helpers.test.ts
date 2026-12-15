import { describe, it, expect, vi, afterEach } from 'vitest';
import { BpmnHelpers } from '@/services/maestro/processes/helpers';
import { UNKNOWN } from '@/utils/constants/common';
import { BPMN_INCIDENT_TEST_CONSTANTS as C, TEST_CONSTANTS } from '@tests/utils/constants';

/** The slice of a service that the helpers call. */
interface BpmnSource {
  getBpmn: ReturnType<typeof vi.fn<(instanceId: string, folderKey: string) => Promise<string>>>;
}

const createSource = (): BpmnSource => ({ getBpmn: vi.fn().mockResolvedValue(C.BPMN_XML) });

/** A raw incident as the API sends it. */
const rawIncident = (instanceId: string | undefined, elementId: string) => ({
  instanceId,
  elementId,
  errorTimeUtc: C.ERROR_TIME_UTC,
});

describe('BpmnHelpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('formatActivityTypeForIncidents', () => {
    it.each([
      ['serviceTask', 'Service Task'],
      ['exclusiveGateway', 'Exclusive Gateway'],
      ['task', 'Task'],
    ])('turns %s into %s', (elementType, expected) => {
      expect(BpmnHelpers.formatActivityTypeForIncidents(elementType)).toBe(expected);
    });
  });

  describe('parseBpmnElementsForIncidents', () => {
    it('maps each element id to its readable type and name, falling back to the id for a missing name', () => {
      const elements = BpmnHelpers.parseBpmnElementsForIncidents(C.BPMN_XML);

      expect(elements[C.TASK_ELEMENT_ID]).toEqual({ type: C.TASK_ELEMENT_TYPE, name: C.TASK_ELEMENT_NAME });
      expect(elements[C.GATEWAY_ELEMENT_ID]).toEqual({ type: C.GATEWAY_ELEMENT_TYPE, name: C.GATEWAY_ELEMENT_ID });
    });

    it('skips tags that carry no id', () => {
      const elements = BpmnHelpers.parseBpmnElementsForIncidents(C.BPMN_XML);

      expect(Object.keys(elements)).toEqual(['Definitions_1', 'Process_1', C.TASK_ELEMENT_ID, C.GATEWAY_ELEMENT_ID]);
    });

    it('returns an empty map for XML without BPMN elements', () => {
      expect(BpmnHelpers.parseBpmnElementsForIncidents('<root />')).toEqual({});
    });

    it('warns and returns an empty map when the XML cannot be parsed', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // @ts-expect-error -- deliberately malformed: a failed BPMN fetch can leave no text to parse
      const elements = BpmnHelpers.parseBpmnElementsForIncidents(null);

      expect(elements).toEqual({});
      expect(warn).toHaveBeenCalledWith('Failed to parse BPMN XML for incidents:', expect.any(Error));
    });
  });

  describe('enrichIncidentsWithBpmnData', () => {
    it('fetches the BPMN once for incidents of a single instance and annotates each incident', async () => {
      const source = createSource();

      const result = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(C.INSTANCE_ID, C.TASK_ELEMENT_ID), rawIncident(C.INSTANCE_ID, C.GATEWAY_ELEMENT_ID)],
        C.FOLDER_KEY,
        source
      );

      expect(source.getBpmn).toHaveBeenCalledTimes(1);
      expect(source.getBpmn).toHaveBeenCalledWith(C.INSTANCE_ID, C.FOLDER_KEY);
      expect(result.map((incident) => incident.incidentElementActivityName)).toEqual([C.TASK_ELEMENT_NAME, C.GATEWAY_ELEMENT_ID]);
      expect(result.map((incident) => incident.incidentElementActivityType)).toEqual([C.TASK_ELEMENT_TYPE, C.GATEWAY_ELEMENT_TYPE]);
    });

    it('renames errorTimeUtc to errorTime on each incident', async () => {
      const [incident] = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(C.INSTANCE_ID, C.TASK_ELEMENT_ID)],
        C.FOLDER_KEY,
        createSource()
      );

      expect(incident.errorTime).toBe(C.ERROR_TIME_UTC);
      expect(incident).not.toHaveProperty('errorTimeUtc');
    });

    it('marks the element as unknown when the BPMN has no element for the incident', async () => {
      const [incident] = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(C.INSTANCE_ID, C.MISSING_ELEMENT_ID)],
        C.FOLDER_KEY,
        createSource()
      );

      expect(incident.incidentElementActivityType).toBe(UNKNOWN);
      expect(incident.incidentElementActivityName).toBe(UNKNOWN);
    });

    it('fetches the BPMN once per instance when incidents span several instances, keeping the incident order per group', async () => {
      const source = createSource();

      const result = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [
          rawIncident(C.INSTANCE_ID, C.TASK_ELEMENT_ID),
          rawIncident(C.OTHER_INSTANCE_ID, C.GATEWAY_ELEMENT_ID),
          rawIncident(C.INSTANCE_ID, C.GATEWAY_ELEMENT_ID),
        ],
        C.FOLDER_KEY,
        source
      );

      expect(source.getBpmn).toHaveBeenCalledTimes(2);
      expect(source.getBpmn).toHaveBeenCalledWith(C.INSTANCE_ID, C.FOLDER_KEY);
      expect(source.getBpmn).toHaveBeenCalledWith(C.OTHER_INSTANCE_ID, C.FOLDER_KEY);
      expect(result).toHaveLength(3);
      expect(result.map((incident) => incident.incidentElementActivityType).sort())
        .toEqual([C.GATEWAY_ELEMENT_TYPE, C.GATEWAY_ELEMENT_TYPE, C.TASK_ELEMENT_TYPE].sort());
    });

    it('does not fetch a BPMN for incidents that have no instance and marks their elements unknown', async () => {
      const source = createSource();

      const result = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(undefined, C.TASK_ELEMENT_ID), rawIncident(C.INSTANCE_ID, C.TASK_ELEMENT_ID)],
        C.FOLDER_KEY,
        source
      );

      expect(source.getBpmn).toHaveBeenCalledTimes(1);
      expect(source.getBpmn).toHaveBeenCalledWith(C.INSTANCE_ID, C.FOLDER_KEY);
      expect(result.map((incident) => incident.incidentElementActivityName).sort())
        .toEqual([C.TASK_ELEMENT_NAME, UNKNOWN].sort());
    });

    it('does not fetch a BPMN when the only instance id is empty', async () => {
      const source = createSource();

      const [incident] = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(undefined, C.TASK_ELEMENT_ID)],
        C.FOLDER_KEY,
        source
      );

      expect(source.getBpmn).not.toHaveBeenCalled();
      expect(incident.incidentElementActivityName).toBe(UNKNOWN);
    });

    it('warns and marks elements unknown when the BPMN cannot be fetched', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const failure = new Error(C.ERROR_MESSAGE);
      const source = createSource();
      source.getBpmn.mockRejectedValue(failure);

      const [incident] = await BpmnHelpers.enrichIncidentsWithBpmnData(
        [rawIncident(C.INSTANCE_ID, C.TASK_ELEMENT_ID)],
        C.FOLDER_KEY,
        source
      );

      expect(warn).toHaveBeenCalledWith(`Failed to get BPMN for instance ${C.INSTANCE_ID}:`, failure);
      expect(incident.incidentElementActivityType).toBe(UNKNOWN);
      expect(incident.incidentElementActivityName).toBe(UNKNOWN);
    });

    it('returns no incidents when given none', async () => {
      const source = createSource();

      await expect(BpmnHelpers.enrichIncidentsWithBpmnData([], TEST_CONSTANTS.FOLDER_KEY, source)).resolves.toEqual([]);
      expect(source.getBpmn).not.toHaveBeenCalled();
    });
  });
});
