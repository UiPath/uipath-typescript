// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ConversationEventHelperManagerImpl } from '@/services/conversational-agent/helpers/conversation-event-helper-manager';
import type { SessionEventHelperImpl } from '@/services/conversational-agent/helpers/session-event-helper';
import { enableLocalRobot } from '@/services/conversational-agent/local-robot';
import { ASSISTANT_CHECK_TIMEOUT_MS, ASSISTANT_TOKEN_KEY, CONSENT_TIMEOUT_MS, DEFAULT_ASSISTANT_PORT } from '@/utils/constants/local-robot';
import { LocalRobotUnavailableReason } from '@/models/conversational-agent/conversations/types/events/protocol.types';
import type { ConversationEvent, ToolCallEndEvent, ToolCallEvent, ToolCallStartEvent } from '@/models/conversational-agent/conversations/types/events/protocol.types';
import { LOCAL_ROBOT_UNAVAILABLE_CODE } from '@/models/conversational-agent/conversations/conversations.constants';
import { MessageRole } from '@/models/conversational-agent/conversations/types/common.types';
import type { LocalRobot } from '@/models/conversational-agent/local-robot/local-robot.types';
import { LOCAL_ROBOT_TEST_CONSTANTS as C } from '@tests/utils/constants';

// ===== MOCKS =====
interface MockJob extends Promise<unknown> {
  onStatus: (cb: (status: string) => void) => MockJob;
  job: { startPromise?: Promise<unknown> };
}

const robotMocks = vi.hoisted(() => ({
  init: vi.fn(),
  sdk: {
    settings: { portNumber: 2323 }, // DEFAULT_ASSISTANT_PORT; vi.hoisted runs before imports
    getProcesses: vi.fn(),
    stopProcess: vi.fn(),
    on: vi.fn()
  }
}));

vi.mock('@uipath/robot', () => ({
  UiPathRobot: { settings: robotMocks.sdk.settings, init: robotMocks.init }
}));

const platform = vi.hoisted(() => ({ isBrowser: true }));
vi.mock('@/utils/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/platform')>()),
  get isBrowser() {
    return platform.isBrowser;
  }
}));

// ===== HELPERS =====
const LOCAL_EXECUTION = { releaseKey: C.RELEASE_KEY, processName: C.PROCESS_NAME, folderPath: C.FOLDER_PATH };

/**
 * A Robot.js job: resolves or rejects when told to, reporting a status first when it starts. Assistant accepts it
 * (`startPromise`, Robot.js's InvokeRobot) at once, or only on `accept()` / `refuse()` with `pendingStart`.
 * `noStartPromise` mimics a Robot.js that doesn't expose the start request.
 */
const createJob = ({ pendingStart = false, noStartPromise = false } = {}) => {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  let settleStart: { res: (value: unknown) => void; rej: (error: unknown) => void } | undefined;
  const startPromise = pendingStart
    ? new Promise<unknown>((res, rej) => {
      settleStart = { res, rej };
    })
    : Promise.resolve({});
  const statusHandlers: Array<(status: string) => void> = [];
  const job = Object.assign(promise, {
    job: noStartPromise ? {} : { startPromise },
    onStatus: (cb: (status: string) => void) => {
      statusHandlers.push(cb);
      return job;
    }
  }) as MockJob;
  return {
    job,
    resolve,
    reject,
    accept: () => settleStart?.res({}),
    refuse: (error: unknown) => settleStart?.rej(error),
    reportStatus: (status: string) => statusHandlers.forEach(cb => cb(status))
  };
};

const createProcess = (id: string, job = createJob()) => ({
  id,
  name: C.PROCESS_NAME,
  description: undefined,
  start: vi.fn(() => job.job),
  install: vi.fn()
});

const assistantResponse = (status: number, token?: string) =>
  new Response(null, { status, headers: token ? { [ASSISTANT_TOKEN_KEY]: token } : undefined });

const createSession = () => {
  const emitSpy = vi.fn();
  const manager = new ConversationEventHelperManagerImpl({ emit: emitSpy });
  const session = manager.startSession({ conversationId: C.CONVERSATION_ID }) as SessionEventHelperImpl;
  emitSpy.mockClear();
  const dispatchToolCall = (toolCall: Omit<ToolCallEvent, 'toolCallId'>) => manager.dispatch({
    conversationId: C.CONVERSATION_ID,
    exchange: {
      exchangeId: C.EXCHANGE_ID,
      message: {
        messageId: C.MESSAGE_ID,
        startMessage: { role: MessageRole.Assistant },
        toolCall: { toolCallId: C.TOOL_CALL_ID, ...toolCall }
      }
    }
  });
  const emitted = (): ConversationEvent[] => emitSpy.mock.calls.map(call => call[0] as ConversationEvent);
  const toolCallEnds = (): ToolCallEndEvent[] => emitted()
    .map(event => event.exchange?.message?.toolCall?.endToolCall)
    .filter((end): end is ToolCallEndEvent => end !== undefined);
  return { emitSpy, manager, session, dispatchToolCall, emitted, toolCallEnds };
};

const LOCAL_TOOL_CALL_START: ToolCallStartEvent = {
  toolName: C.TOOL_NAME,
  isClientSideTool: true,
  localExecution: LOCAL_EXECUTION
};

/** Starts an exchange through the helper, then has the agent start and execute a local robot tool call. */
const startLocalToolCall = async (robot: LocalRobot, setup: ReturnType<typeof createSession>) => {
  const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
  setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
  setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
  return exchange;
};

/** Has the agent start and execute a second local robot tool call in the same exchange. */
const startOtherLocalToolCall = (setup: ReturnType<typeof createSession>) => {
  const dispatch = (toolCall: Omit<ToolCallEvent, 'toolCallId'>) => setup.manager.dispatch({
    conversationId: C.CONVERSATION_ID,
    exchange: {
      exchangeId: C.EXCHANGE_ID,
      message: { messageId: C.MESSAGE_ID, toolCall: { toolCallId: C.OTHER_TOOL_CALL_ID, ...toolCall } }
    }
  });
  dispatch({ startToolCall: LOCAL_TOOL_CALL_START });
  dispatch({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

// ===== TEST SUITE =====
/**
 * Starts an exchange through the helper, recording the unsubscribe function of each handler the helper registers
 * on the exchange.
 */
const startTrackedExchange = async (robot: LocalRobot, setup: ReturnType<typeof createSession>) => {
  const unsubscribes: Array<ReturnType<typeof vi.fn>> = [];
  const startExchange = setup.session.startExchange.bind(setup.session);
  vi.spyOn(setup.session, 'startExchange').mockImplementationOnce(options => {
    const exchange = startExchange(options);
    const track = (register: (handler: never) => () => void) => (handler: never) => {
      const unsubscribe = vi.fn(register(handler));
      unsubscribes.push(unsubscribe);
      return unsubscribe;
    };
    const onMessageStart = track(exchange.onMessageStart.bind(exchange));
    const onExchangeEnd = track(exchange.onExchangeEnd.bind(exchange));
    vi.spyOn(exchange, 'onMessageStart').mockImplementation(onMessageStart);
    vi.spyOn(exchange, 'onExchangeEnd').mockImplementation(onExchangeEnd);
    return exchange;
  });
  const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
  return { exchange, unsubscribes };
};

describe('enableLocalRobot', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let storage: Map<string, string>;

  beforeEach(() => {
    robotMocks.init.mockReset();
    robotMocks.init.mockImplementation(() => robotMocks.sdk);
    robotMocks.sdk.getProcesses.mockReset();
    robotMocks.sdk.stopProcess.mockReset();
    robotMocks.sdk.on.mockReset();
    storage = new Map([[ ASSISTANT_TOKEN_KEY, C.ASSISTANT_TOKEN ]]);
    fetchMock = vi.fn();
    platform.isBrowser = true;
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value)
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('when disabled', () => {
    it('should do nothing when the agent has no local robot tools', async () => {
      const setup = createSession();

      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: false });
      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(robot.enabled).toBe(false);
      expect(await robot.exchangeOptions()).toEqual({});
      expect(exchange.exchangeId).toBe(C.EXCHANGE_ID);
      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should just end the exchange on endExchange', async () => {
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: false });
      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });

      robot.endExchange(exchange, { metaData: { reason: C.EXCHANGE_END_REASON } });

      expect(exchange.ended).toBe(true);
      expect(setup.emitted()[1].exchange?.endExchange).toEqual({ metaData: { reason: C.EXCHANGE_END_REASON } });
    });

    it('should do nothing when hasLocalRobotTools is omitted', () => {
      const robot = enableLocalRobot(createSession().session);

      expect(robot.enabled).toBe(false);
    });

    it('should do nothing outside a browser', () => {
      platform.isBrowser = false;

      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true });

      expect(robot.enabled).toBe(false);
    });
  });

  describe('exchangeOptions', () => {
    it('should return localRobotAvailable when Assistant approved this site, and keep a refreshed token', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200, C.REFRESHED_ASSISTANT_TOKEN));
      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true });

      const options = await robot.exchangeOptions();

      expect(options).toEqual({ localRobotAvailable: true });
      expect(fetchMock).toHaveBeenCalledWith(`http://localhost:${DEFAULT_ASSISTANT_PORT}/GetPort`, expect.objectContaining({
        credentials: 'include',
        headers: { [ASSISTANT_TOKEN_KEY]: C.ASSISTANT_TOKEN }
      }));
      expect(storage.get(ASSISTANT_TOKEN_KEY)).toBe(C.REFRESHED_ASSISTANT_TOKEN);
    });

    it('should return localRobotAvailable when Assistant runs but has not approved this site', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true });

      expect(await robot.exchangeOptions()).toEqual({ localRobotAvailable: true });
    });

    it('should return no options when Assistant is not running', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true });

      expect(await robot.exchangeOptions()).toEqual({});
    });

    it('should return no options when Assistant answers with an error status', async () => {
      fetchMock.mockResolvedValue(assistantResponse(500));
      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true });

      expect(await robot.exchangeOptions()).toEqual({});
    });
    it('should return no options when Assistant doesn\'t answer before the timeout', async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException(C.FETCH_FAILED, 'AbortError')));
      }));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const options = robot.exchangeOptions();
      await vi.advanceTimersByTimeAsync(ASSISTANT_CHECK_TIMEOUT_MS);

      expect(await options).toEqual({});
    });

    it('should warn and still check Assistant when localStorage is unavailable', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const storageError = new Error(C.STORAGE_ERROR);
      vi.stubGlobal('localStorage', {
        getItem: () => { throw storageError; },
        setItem: () => { throw storageError; }
      });
      fetchMock.mockResolvedValue(assistantResponse(200, C.REFRESHED_ASSISTANT_TOKEN));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      expect(await robot.exchangeOptions()).toEqual({ localRobotAvailable: true });
      expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: undefined }));
      expect(warn).toHaveBeenCalledWith(storageError); // reading, then keeping the refreshed token
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('startExchange', () => {
    it('should send localRobotAvailable along with the caller\'s options', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await robot.startExchange({ exchangeId: C.EXCHANGE_ID, clientSideTools: [{ name: C.CLIENT_SIDE_TOOL_NAME }] });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({
        clientSideTools: [{ name: C.CLIENT_SIDE_TOOL_NAME }],
        localRobotAvailable: true
      });
    });

    it('should not send localRobotAvailable when Assistant is not running', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await robot.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
    });
  });

  describe('local robot tool calls', () => {
    it('should end the tool call with the job output when the process completes', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY.toLowerCase(), job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledWith(C.TOOL_INPUT));
      job.reportStatus(C.JOB_STATUS);
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should end with localExecutionUnavailable when Assistant is not running, without loading the process list', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.RobotUnavailable },
        isError: true,
        localExecutionUnavailable: true
      }]));
      expect(robotMocks.sdk.getProcesses).not.toHaveBeenCalled();
    });

    it('should run the process once the user allows this site in the consent prompt', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should end with localExecutionUnavailable when the user declines the consent prompt', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      robotMocks.sdk.getProcesses.mockRejectedValue(new Error(C.CONSENT_DECLINED));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.ConsentNotGiven },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should end with localExecutionUnavailable when the consent prompt is ignored until the timeout', async () => {
      vi.useFakeTimers();
      fetchMock.mockResolvedValue(assistantResponse(401));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.advanceTimersByTimeAsync(CONSENT_TIMEOUT_MS - 1);
      expect(setup.toolCallEnds()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);

      expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.ConsentNotGiven },
        isError: true,
        localExecutionUnavailable: true
      }]);
    });

    it('should end with localExecutionUnavailable when the process is not on the robot', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockResolvedValue([ createProcess(C.OTHER_RELEASE_KEY) ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.ProcessNotVisible },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should end with the error and no localExecutionUnavailable when the process starts and then fails', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.reportStatus(C.JOB_STATUS);
      job.reject(new Error(C.JOB_ERROR));

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_ERROR, isError: true }]));
    });

    it('should end with Assistant\'s error message when the started job fails', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.reportStatus(C.JOB_STATUS);
      // Robot.js rejects a failed job with Assistant's error object, not an Error
      job.reject({ ...C.ASSISTANT_JOB_ERROR });

      await vi.waitFor(() => expect(setup.toolCallEnds())
        .toEqual([{ output: C.ASSISTANT_JOB_ERROR.Message, isError: true }]));
    });

    it('should end with localExecutionUnavailable when Assistant refuses the job after this site lost its approval', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      fetchMock.mockResolvedValue(assistantResponse(401));
      job.refuse(new Error(C.JOB_REFUSED));
      job.reject(new Error(C.JOB_REFUSED));

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.ConsentNotGiven },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should read the process list again for a process added to the robot after the first tool call', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValueOnce([ createProcess(C.OTHER_RELEASE_KEY) ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(setup.toolCallEnds()).toHaveLength(1)); // not on the robot yet
      robotMocks.sdk.getProcesses.mockResolvedValueOnce([ process ]);
      startOtherLocalToolCall(setup);

      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(1));
      expect(robotMocks.sdk.getProcesses).toHaveBeenCalledTimes(2);
    });

    it('should end with localExecutionUnavailable when Assistant disconnects before the job starts', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      job.refuse(new Error(C.CONNECTION_LOST));
      job.reject(new Error(C.CONNECTION_LOST));

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.AssistantDisconnected },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should ignore client-side tool calls without localExecution', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { toolName: C.TOOL_NAME, isClientSideTool: true } });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      robot.cancelAll();

      expect(fetchMock).toHaveBeenCalledTimes(1); // only the exchange start check
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should run tool calls in exchanges the agent starts', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const setup = createSession();
      enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, startExchange: {} } });
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toHaveLength(1));
      expect(setup.toolCallEnds()[0].localExecutionUnavailable).toBe(true);
    });

    it('should stop the local job and ignore its result when the agent ends the tool call', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should fall back as robot-unavailable when Assistant refuses the job while it runs', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.refuse(new Error(C.JOB_ERROR));
      job.reject(new Error(C.JOB_ERROR));

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.RobotUnavailable },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should not fall back for a started job when a concurrent job fails to start after Assistant disconnects', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const started = createJob();
      const notStarted = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, started);
      process.start.mockReturnValueOnce(started.job).mockReturnValueOnce(notStarted.job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      startOtherLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(2));
      // Assistant goes away: the second job was never accepted, the first one was already running
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const missingComponents = robotMocks.sdk.on.mock.calls.find(([ event ]) => event === 'missing-components')?.[1];
      missingComponents();
      notStarted.refuse(new Error(C.CONNECTION_LOST));
      notStarted.reject(new Error(C.CONNECTION_LOST));
      started.reject(new Error(C.CONNECTION_LOST));

      await vi.waitFor(() => expect(setup.toolCallEnds()).toHaveLength(2));
      const ends = setup.emitted()
        .map(event => event.exchange?.message?.toolCall)
        .filter(toolCall => toolCall?.endToolCall);
      expect(ends.find(toolCall => toolCall?.toolCallId === C.TOOL_CALL_ID)?.endToolCall)
        .toEqual({ output: C.CONNECTION_LOST, isError: true });
      expect(ends.find(toolCall => toolCall?.toolCallId === C.OTHER_TOOL_CALL_ID)?.endToolCall).toEqual({
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.AssistantDisconnected },
        isError: true,
        localExecutionUnavailable: true
      });
    });

    it('should stop the local job without ending the tool call when the agent ends the exchange', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, endExchange: {} } });
      job.reject(new Error(C.JOB_STOPPED));

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      await flush();
      expect(setup.toolCallEnds()).toEqual([]);
    });
  });

  describe('endExchange', () => {
    it('should end a running tool call as cancelled before the exchange end, stop its job and ignore the late result', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      robot.endExchange(exchange);
      job.resolve({ ...C.JOB_OUTPUT });

      // The cancelled end goes out before the exchange end, so the server records it
      const toolCallEndIndex = setup.emitted().findIndex(event => event.exchange?.message?.toolCall?.endToolCall);
      const exchangeEndIndex = setup.emitted().findIndex(event => event.exchange?.endExchange);
      expect(toolCallEndIndex).toBeGreaterThanOrEqual(0);
      expect(toolCallEndIndex).toBeLessThan(exchangeEndIndex);
      expect(exchange.ended).toBe(true);
      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });

    it('should stop a job that Assistant accepts only after Stop', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      robot.endExchange(exchange);
      await flush();
      // Assistant has no job to stop yet
      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();

      job.accept();

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
      expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1);
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });

    it('should not stop a job that Assistant never accepted', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ pendingStart: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      robot.endExchange(exchange);
      job.refuse(new Error(C.JOB_REFUSED));
      job.reject(new Error(C.JOB_REFUSED));
      await flush();

      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });

    it('should stop each run\'s job only once', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockRejectedValue(new Error('404'));
      const logger = { info: vi.fn(), warn: vi.fn() };
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, logger });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      robot.endExchange(exchange);
      robot.cancelAll();
      robot.dispose();
      job.reject(new Error(C.JOB_STOPPED));
      await flush();

      expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1);
      expect(logger.warn.mock.calls.filter(([ message ]) => String(message).startsWith('Couldn\'t stop'))).toHaveLength(1);
    });

    it('should stop at once when Robot.js doesn\'t expose the start request', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob({ noStartPromise: true });
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      robot.endExchange(exchange);

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
    });

    it('should leave a tool call awaiting confirmation to the app', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      robot.endExchange(exchange);

      expect(setup.toolCallEnds()).toEqual([]);
      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
    });

    it('should send no tool call end on Stop after the user declined the confirmation', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      setup.dispatchToolCall({ confirmToolCall: { approved: false } });
      robot.endExchange(exchange);

      expect(setup.toolCallEnds()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1); // only the exchange start check; the process never ran
    });

    it('should track tool calls with the same toolCallId in different messages separately', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await startLocalToolCall(robot, setup);
      // Same toolCallId in another message: the protocol only makes it unique within a message
      const dispatchInOtherMessage = (toolCall: Omit<ToolCallEvent, 'toolCallId'>) => setup.manager.dispatch({
        conversationId: C.CONVERSATION_ID,
        exchange: {
          exchangeId: C.EXCHANGE_ID,
          message: {
            messageId: C.OTHER_MESSAGE_ID,
            startMessage: { role: MessageRole.Assistant },
            toolCall: { toolCallId: C.TOOL_CALL_ID, ...toolCall }
          }
        }
      });
      dispatchInOtherMessage({ startToolCall: LOCAL_TOOL_CALL_START });
      dispatchInOtherMessage({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      robot.endExchange(exchange);

      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }, { cancelled: true }]);
    });

    it('should only cancel tool calls of the exchange being ended', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      const otherExchange = await robot.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID });
      robot.endExchange(otherExchange);

      expect(setup.toolCallEnds()).toEqual([]);
      robot.cancelAll();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });
    it('should remove the handlers it registered on the exchange', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const { exchange, unsubscribes } = await startTrackedExchange(robot, setup);
      robot.endExchange(exchange);
      await flush();

      expect(unsubscribes).toHaveLength(2); // onMessageStart and onExchangeEnd
      unsubscribes.forEach(unsubscribe => expect(unsubscribe).toHaveBeenCalledTimes(1));
    });

    it('should not throw when the agent already ended the exchange', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, endExchange: {} } });

      expect(() => robot.endExchange(exchange)).not.toThrow();
    });
  });

  describe('cancelAll', () => {
    it('should not start the job when cancelled while waiting for the process list', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      let resolveProcesses!: (processes: unknown[]) => void;
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(resolve => {
        resolveProcesses = resolve;
      }));
      const process = createProcess(C.RELEASE_KEY);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(robotMocks.sdk.getProcesses).toHaveBeenCalled());
      robot.cancelAll();
      resolveProcesses([ process ]);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(process.start).not.toHaveBeenCalled();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });
  });

  describe('onToolCallEnd', () => {
    it('should be called with the end the helper sent', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const onToolCallEnd = vi.fn();
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, onToolCallEnd });

      await startLocalToolCall(robot, setup);

      await vi.waitFor(() => expect(onToolCallEnd).toHaveBeenCalledTimes(1));
      const [ toolCall, endEvent ] = onToolCallEnd.mock.calls[0];
      expect(toolCall.toolCallId).toBe(C.TOOL_CALL_ID);
      expect(endEvent).toEqual(setup.toolCallEnds()[0]);
      expect(endEvent.localExecutionUnavailable).toBe(true);
    });

    it('should not be called for an end the agent sends', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const onToolCallEnd = vi.fn();
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, onToolCallEnd });

      await startLocalToolCall(robot, setup);
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      robot.cancelAll();

      expect(onToolCallEnd).not.toHaveBeenCalled();
    });

    it('should not be called when the exchange ended before the helper could send the end', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const onToolCallEnd = vi.fn();
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, onToolCallEnd });

      const exchange = await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();
      job.resolve({ ...C.JOB_OUTPUT });
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(setup.toolCallEnds()).toEqual([]);
      expect(onToolCallEnd).not.toHaveBeenCalled();
    });

    it('should log, not throw, when the callback throws', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const logger = { info: vi.fn(), warn: vi.fn() };
      const onToolCallEnd = vi.fn(() => {
        throw new Error(C.APP_CALLBACK_ERROR);
      });
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, logger, onToolCallEnd });

      await startLocalToolCall(robot, setup);

      expect(() => robot.cancelAll()).not.toThrow();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('onToolCallEnd threw'), expect.anything());
    });
  });

  describe('Robot.js loading', () => {
    it('should retry loading Robot.js after a failed load', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.init.mockImplementationOnce(() => {
        throw new Error('Robot.js failed to initialize');
      });
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(setup.toolCallEnds()).toHaveLength(1));
      expect(setup.toolCallEnds()[0]).toMatchObject({ localExecutionUnavailable: true, output: { reason: LocalRobotUnavailableReason.RobotUnavailable } });

      // A later tool call loads Robot.js again and runs the process
      setup.manager.dispatch({
        conversationId: C.CONVERSATION_ID,
        exchange: {
          exchangeId: C.EXCHANGE_ID,
          message: { messageId: C.MESSAGE_ID, toolCall: { toolCallId: C.OTHER_TOOL_CALL_ID, startToolCall: LOCAL_TOOL_CALL_START } }
        }
      });
      setup.manager.dispatch({
        conversationId: C.CONVERSATION_ID,
        exchange: {
          exchangeId: C.EXCHANGE_ID,
          message: { messageId: C.MESSAGE_ID, toolCall: { toolCallId: C.OTHER_TOOL_CALL_ID, executingToolCall: { input: { ...C.TOOL_INPUT } } } }
        }
      });

      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      expect(robotMocks.init).toHaveBeenCalledTimes(2);
    });
  });

  describe('dispose', () => {
    it('should cancel open tool calls and stop watching new exchanges', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      await startLocalToolCall(robot, setup);
      robot.dispose();

      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
      expect(await robot.exchangeOptions()).toEqual({});
    });

    it('should remove the handlers it registered on an exchange when disposed', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const { unsubscribes } = await startTrackedExchange(robot, setup);
      robot.dispose();
      await flush();

      expect(unsubscribes).toHaveLength(2); // onMessageStart and onExchangeEnd
      unsubscribes.forEach(unsubscribe => expect(unsubscribe).toHaveBeenCalledTimes(1));
    });

    it('should not skip the app\'s later handlers when disposed from inside an exchange handler', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });
      const appExchangeEnd = vi.fn();

      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onExchangeEnd(() => robot.dispose());
      exchange.onExchangeEnd(appExchangeEnd);
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, endExchange: {} } });

      expect(appExchangeEnd).toHaveBeenCalledTimes(1);
    });

    it('should not send localRobotAvailable when disposed during the exchange start check', async () => {
      let answerAssistant!: (response: Response) => void;
      fetchMock.mockReturnValue(new Promise<Response>(resolve => (answerAssistant = resolve)));
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const starting = robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      robot.dispose();
      answerAssistant(assistantResponse(200));
      await starting;

      expect(setup.emitted()[0].exchange?.startExchange).not.toHaveProperty('localRobotAvailable');
    });

    it('should not run a tool call the user approves after the exchange ended', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      const exchange = await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      robot.endExchange(exchange);
      // Approved after Stop: the session drops the ended exchange's late executingToolCall
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      await flush();

      expect(process.start).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1); // only the exchange start check
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should not run a tool call the user approves after dispose', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });

      await robot.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      robot.dispose();
      // Approved after the helper was disposed: executingToolCall still arrives
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      await flush();

      expect(process.start).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1); // only the exchange start check
      expect(setup.toolCallEnds()).toEqual([]);
    });
  });

  describe('session end', () => {
    it('should stop running jobs without ending their tool calls, and stop watching the session', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const sessionEnded = vi.fn();
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true });
      setup.session.onSessionEnd(sessionEnded);

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, endSession: {} });
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      await flush();
      expect(setup.toolCallEnds()).toEqual([]);
      // The app's own session end handler, registered after the helper's, still runs
      expect(sessionEnded).toHaveBeenCalledTimes(1);
      expect(await robot.exchangeOptions()).toEqual({});
    });
  });

  describe('logger', () => {
    it('should send diagnostic messages to the given logger', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const logger = { info: vi.fn(), warn: vi.fn() };
      const robot = enableLocalRobot(createSession().session, { hasLocalRobotTools: true, logger });

      await robot.exchangeOptions();

      expect(logger.info).toHaveBeenCalledWith('Assistant check (exchange start): approved', expect.objectContaining({ httpStatus: 200 }));
    });

    it('should still end tool calls when the logger throws', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const logger = {
        info: vi.fn(() => {
          throw new Error(C.LOGGER_ERROR);
        }),
        warn: vi.fn(() => {
          throw new Error(C.LOGGER_ERROR);
        })
      };
      const setup = createSession();
      const robot = enableLocalRobot(setup.session, { hasLocalRobotTools: true, logger });

      await startLocalToolCall(robot, setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.reportStatus(C.JOB_STATUS);
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
      expect(logger.info).toHaveBeenCalled();
    });
  });
});
