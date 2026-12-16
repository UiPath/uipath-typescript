import { describe, it, expect } from 'vitest';
import { MAESTRO_ENDPOINTS } from '@/utils/constants/endpoints';
import { PIMS_BASE } from '@/utils/constants/endpoints/base';
import { MAESTRO_TEST_CONSTANTS } from '@tests/utils/constants';

describe('MAESTRO_ENDPOINTS', () => {
  it('builds the process settings route from the process key', () => {
    expect(MAESTRO_ENDPOINTS.PROCESSES.GET_SETTINGS(MAESTRO_TEST_CONSTANTS.PROCESS_KEY))
      .toBe(`${PIMS_BASE}/api/v1/processes/${MAESTRO_TEST_CONSTANTS.PROCESS_KEY}/settings`);
  });

  it('builds the process incidents route from the process key', () => {
    expect(MAESTRO_ENDPOINTS.INCIDENTS.GET_BY_PROCESS(MAESTRO_TEST_CONSTANTS.PROCESS_KEY))
      .toBe(`${PIMS_BASE}/api/v1/incidents/process/${MAESTRO_TEST_CONSTANTS.PROCESS_KEY}`);
  });

  it('builds the instance incidents route from the instance id', () => {
    expect(MAESTRO_ENDPOINTS.INCIDENTS.GET_BY_INSTANCE(MAESTRO_TEST_CONSTANTS.INSTANCE_ID))
      .toBe(`${PIMS_BASE}/api/v1/instances/${MAESTRO_TEST_CONSTANTS.INSTANCE_ID}/incidents`);
  });
});
