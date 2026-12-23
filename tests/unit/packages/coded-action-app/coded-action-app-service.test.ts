import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOrCreateClient } from '@uipath/core-telemetry';
import { CodedActionAppService } from '../../../../packages/coded-action-app/src/coded-action-app-service';
import { CLOUD_ROLE_NAME, SDK_RUN_EVENT } from '../../../../packages/coded-action-app/src/telemetry/constants';
import { ActionCenterEventNames } from '../../../../packages/coded-action-app/src/types.internal';

const HOST_ORIGIN = 'https://cloud.uipath.com';
const USER_ID = 'user-guid-1234';
const GET_TASK_EVENT = 'CodedActionApp.GetTask';
const INIT_TIMEOUT_MS = 3000;

describe('CodedActionAppService.getTask telemetry', () => {
  let hostWindow: EventTarget;
  let calls: string[];

  const stubWindow = (search: string) => {
    vi.stubGlobal('window', {
      location: { search },
      parent: { postMessage: vi.fn() },
      addEventListener: hostWindow.addEventListener.bind(hostWindow),
      removeEventListener: hostWindow.removeEventListener.bind(hostWindow),
    });
  };

  const sendFromHost = (content: { cloudUserId?: string }, origin = HOST_ORIGIN) => {
    hostWindow.dispatchEvent(
      Object.assign(new Event('message'), {
        origin,
        data: { eventType: ActionCenterEventNames.LOADAPP, content },
      }),
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    hostWindow = new EventTarget();
    calls = [];
    const client = getOrCreateClient(CLOUD_ROLE_NAME);
    vi.spyOn(client, 'setUserId').mockImplementation((userId) => {
      calls.push(`setUserId:${userId}`);
    });
    vi.spyOn(client, 'track').mockImplementation((eventName, name) => {
      calls.push(`track:${eventName}:${name}`);
    });
    stubWindow(`?basedomain=${encodeURIComponent(HOST_ORIGIN)}`);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should set the user id before tracking, once Action Center replies', async () => {
    const task = { cloudUserId: USER_ID };
    const result = new CodedActionAppService().getTask();
    expect(calls).toEqual([]);

    sendFromHost(task);

    await expect(result).resolves.toBe(task);
    expect(calls).toEqual([`setUserId:${USER_ID}`, `track:${GET_TASK_EVENT}:${SDK_RUN_EVENT}`]);
  });

  it('should track once and only for the reply from the host origin', async () => {
    const result = new CodedActionAppService().getTask();

    sendFromHost({ cloudUserId: 'other' }, 'https://example.com');
    expect(calls).toEqual([]);
    sendFromHost({ cloudUserId: USER_ID });
    sendFromHost({ cloudUserId: USER_ID });
    await result;
    vi.advanceTimersByTime(INIT_TIMEOUT_MS);

    expect(calls.filter((call) => call.startsWith('track:'))).toHaveLength(1);
  });

  it('should still track once, without a user id, when Action Center does not reply', async () => {
    const result = new CodedActionAppService().getTask();
    const rejection = expect(result).rejects.toThrow('Timeout');

    vi.advanceTimersByTime(INIT_TIMEOUT_MS);

    await rejection;
    expect(calls).toEqual([`track:${GET_TASK_EVENT}:${SDK_RUN_EVENT}`]);
  });

  it('should still track once when the basedomain query parameter is missing', async () => {
    stubWindow('');

    await expect(new CodedActionAppService().getTask()).rejects.toThrow('basedomain');
    expect(calls).toEqual([`track:${GET_TASK_EVENT}:${SDK_RUN_EVENT}`]);
  });
});
