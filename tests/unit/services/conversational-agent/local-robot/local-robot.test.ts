// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ConversationEventHelperManagerImpl } from '@/services/conversational-agent/helpers/conversation-event-helper-manager';
import type { SessionEventHelperImpl } from '@/services/conversational-agent/helpers/session-event-helper';
import { enableLocalRobot } from '@/services/conversational-agent/local-robot/local-robot';
import { resetRobotState } from '@/services/conversational-agent/local-robot/robot-runner';
import { getLocalRobotHooks } from '@/services/conversational-agent/helpers/local-robot-hooks';
import { ConversationEventInvalidOperationError } from '@/services/conversational-agent/helpers/conversation-event-helper-common';
import { ASSISTANT_CHECK_TIMEOUT_MS, ASSISTANT_TOKEN_KEY, CONSENT_TIMEOUT_MS, DEFAULT_ASSISTANT_PORT } from '@/utils/constants/local-robot';
import { LocalRobotUnavailableReason } from '@/models/conversational-agent/conversations/types/events/protocol.types';
import type { ConversationEvent, ToolCallEndEvent, ToolCallEvent, ToolCallStartEvent } from '@/models/conversational-agent/conversations/types/events/protocol.types';
import { LOCAL_ROBOT_UNAVAILABLE_CODE } from '@/models/conversational-agent/conversations/conversations.constants';
import { MessageRole } from '@/models/conversational-agent/conversations/types/common.types';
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

const createSession = ({ echo = false } = {}) => {
  const emitSpy = vi.fn();
  const manager = new ConversationEventHelperManagerImpl({ emit: emitSpy });
  const session = manager.startSession({ conversationId: C.CONVERSATION_ID, echo }) as SessionEventHelperImpl;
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

/** Starts an exchange, then has the agent start and execute a local robot tool call. */
const startLocalToolCall = async (setup: ReturnType<typeof createSession>) => {
  const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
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

/** Enables the local robot as `startSession({ localRobot: true })` does, and waits for its first Assistant check. */
const enable = async (setup: ReturnType<typeof createSession>, logger?: { info: () => void; warn: () => void }) => {
  enableLocalRobot(setup.session, logger);
  await flush();
};

// ===== TEST SUITE =====
describe('local robot sessions', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let storage: Map<string, string>;

  beforeEach(() => {
    resetRobotState();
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

  describe('when not enabled', () => {
    it('should leave exchanges unchanged and never contact Assistant', () => {
      const setup = createSession();

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.sendExchangeEnd({ metaData: { reason: C.EXCHANGE_END_REASON } });

      expect(getLocalRobotHooks(setup.session)).toBeUndefined();
      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
      expect(setup.emitted()[1].exchange?.endExchange).toEqual({ metaData: { reason: C.EXCHANGE_END_REASON } });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should do nothing outside a browser', () => {
      platform.isBrowser = false;
      const setup = createSession();

      enableLocalRobot(setup.session);

      expect(getLocalRobotHooks(setup.session)).toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('Assistant check', () => {
    it('should check Assistant when enabled, send localRobotAvailable once approved, and keep a refreshed token', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200, C.REFRESHED_ASSISTANT_TOKEN));
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({ localRobotAvailable: true });
      expect(fetchMock).toHaveBeenCalledWith(`http://localhost:${DEFAULT_ASSISTANT_PORT}/GetPort`, expect.objectContaining({
        credentials: 'include',
        headers: { [ASSISTANT_TOKEN_KEY]: C.ASSISTANT_TOKEN }
      }));
      expect(storage.get(ASSISTANT_TOKEN_KEY)).toBe(C.REFRESHED_ASSISTANT_TOKEN);
    });

    it('should send localRobotAvailable when Assistant runs but has not approved this site', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({ localRobotAvailable: true });
    });

    it.each([
      [ 'is not running', () => Promise.reject(new TypeError(C.FETCH_FAILED)) ],
      [ 'answers with an error status', () => Promise.resolve(assistantResponse(500)) ]
    ])('should not send localRobotAvailable when Assistant %s', async (_case, answer) => {
      fetchMock.mockImplementation(answer);
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
    });

    it('should not send localRobotAvailable when Assistant doesn\'t answer before the timeout', async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException(C.FETCH_FAILED, 'AbortError')));
      }));
      const setup = createSession();
      enableLocalRobot(setup.session);

      await vi.advanceTimersByTimeAsync(ASSISTANT_CHECK_TIMEOUT_MS);
      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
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
      await enable(setup);

      expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: undefined }));
      expect(warn).toHaveBeenCalledWith(storageError); // reading, then keeping the refreshed token
      expect(warn).toHaveBeenCalledTimes(2);
      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      expect(setup.emitted()[0].exchange?.startExchange).toEqual({ localRobotAvailable: true });
    });

    it('should use the last check: an exchange started before the first check finishes runs its tools on the server', async () => {
      let answerAssistant!: (response: Response) => void;
      fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => (answerAssistant = resolve)));
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      enableLocalRobot(setup.session);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      answerAssistant(assistantResponse(200));
      await flush();
      setup.session.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
      expect(setup.emitted()[1].exchange?.startExchange).toEqual({ localRobotAvailable: true });
    });

    it('should check again after each exchange start, so Assistant started later is used from the next exchange', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError(C.FETCH_FAILED)); // session start
      fetchMock.mockResolvedValue(assistantResponse(200)); // the user started Assistant
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      await flush();
      setup.session.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({});
      expect(setup.emitted()[1].exchange?.startExchange).toEqual({ localRobotAvailable: true });
    });

    it('should check again when the window regains focus, and stop listening when the session ends', async () => {
      const listeners = new Map<string, () => void>();
      vi.stubGlobal('addEventListener', (type: string, listener: () => void) => listeners.set(type, listener));
      const removeEventListener = vi.fn();
      vi.stubGlobal('removeEventListener', removeEventListener);
      fetchMock.mockRejectedValueOnce(new TypeError(C.FETCH_FAILED));
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      listeners.get('focus')?.();
      await flush();
      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.session.sendSessionEnd();
      await flush();

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({ localRobotAvailable: true });
      expect(removeEventListener).toHaveBeenCalledWith('focus', listeners.get('focus'));
    });

    it('should run one check at a time', async () => {
      fetchMock.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      enableLocalRobot(setup.session);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.session.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID });

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should keep the caller\'s options, and the caller\'s own localRobotAvailable', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID, clientSideTools: [{ name: C.CLIENT_SIDE_TOOL_NAME }] });
      setup.session.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID, localRobotAvailable: false });

      expect(setup.emitted()[0].exchange?.startExchange).toEqual({
        clientSideTools: [{ name: C.CLIENT_SIDE_TOOL_NAME }],
        localRobotAvailable: true
      });
      expect(setup.emitted()[1].exchange?.startExchange).toEqual({ localRobotAvailable: false });
    });

    it('should enable only once per session', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);
      const hooks = getLocalRobotHooks(setup.session);

      enableLocalRobot(setup.session);

      expect(getLocalRobotHooks(setup.session)).toBe(hooks);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('local robot tool calls', () => {
    it('should end the tool call with the job output when the process completes', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY.toLowerCase(), job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledWith(C.TOOL_INPUT));
      job.reportStatus(C.JOB_STATUS);
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should end with localExecutionUnavailable when Assistant is not running, without loading the process list', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);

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
      await enable(setup);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should end with localExecutionUnavailable when the user declines the consent prompt', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      robotMocks.sdk.getProcesses.mockRejectedValue(new Error(C.CONSENT_DECLINED));
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{
        output: { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: LocalRobotUnavailableReason.ConsentNotGiven },
        isError: true,
        localExecutionUnavailable: true
      }]));
    });

    it('should end with localExecutionUnavailable when the consent prompt is ignored until the timeout', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      await enable(setup);
      vi.useFakeTimers();

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);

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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { toolName: C.TOOL_NAME, isClientSideTool: true } });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      setup.session.sendSessionEnd();

      expect(fetchMock).toHaveBeenCalledTimes(2); // only the session and exchange start checks
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should refuse an end from the app for a tool call it runs, and still send the job output', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      await enable(setup);
      let appEndError: unknown;
      setup.session.onExchangeStart(exchange => exchange.onMessageStart(message => message.onToolCallStart(toolCall => {
        // An app handling every client-side tool call, without skipping localExecution
        toolCall.onExecutingToolCall(() => {
          try {
            toolCall.sendToolCallEnd({ output: 'unknown tool', isError: true });
          } catch (error) {
            appEndError = error;
          }
        });
      })));

      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, startExchange: {} } });
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });

      expect(appEndError).toBeInstanceOf(ConversationEventInvalidOperationError);
      expect((appEndError as Error).message).toContain('is run by the local robot');
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.resolve({ ...C.JOB_OUTPUT });
      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should let the app end client-side tool calls without localExecution', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { toolName: C.TOOL_NAME, isClientSideTool: true } });
      exchange.getMessage(C.MESSAGE_ID)?.getToolCall(C.TOOL_CALL_ID)?.sendToolCallEnd({ output: 'done' });

      expect(setup.toolCallEnds()).toEqual([{ output: 'done' }]);
    });

    it('should run tool calls in exchanges the agent starts', async () => {
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED));
      const setup = createSession();
      enableLocalRobot(setup.session);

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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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
      await enable(setup);

      await startLocalToolCall(setup);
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

    it('should not stop a process another tool call is still running, and ignore the ended call\'s result', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const first = createJob();
      const second = createJob();
      const process = createProcess(C.RELEASE_KEY, first);
      process.start.mockReturnValueOnce(first.job).mockReturnValueOnce(second.job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
      startOtherLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(2));
      // The agent gives up on the first call only
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      await flush();
      first.resolve({ ...C.JOB_OUTPUT });
      second.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
    });

    it('should stop a shared process once every call running it is cancelled', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const first = createJob();
      const second = createJob();
      const process = createProcess(C.RELEASE_KEY, first);
      process.start.mockReturnValueOnce(first.job).mockReturnValueOnce(second.job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      startOtherLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(2));
      exchange.sendExchangeEnd();

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }, { cancelled: true }]);
    });

    it('should stop a shared process whose stop was skipped once the other call finishes', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const first = createJob();
      const second = createJob();
      const process = createProcess(C.RELEASE_KEY, first);
      process.start.mockReturnValueOnce(first.job).mockReturnValueOnce(second.job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
      startOtherLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(2));
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      await flush();
      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
      second.resolve({ ...C.JOB_OUTPUT });

      // The first call's job is still running and no other call wants the process any more
      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process);
    });

    it('should not stop another session\'s job of the same process', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const first = createJob();
      const second = createJob();
      const process = createProcess(C.RELEASE_KEY, first);
      process.start.mockReturnValueOnce(first.job).mockReturnValueOnce(second.job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      const other = createSession();
      await enable(setup);
      await enable(other);

      await startLocalToolCall(setup);
      await startLocalToolCall(other);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalledTimes(2));
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      await flush();

      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
      second.resolve({ ...C.JOB_OUTPUT });
      await vi.waitFor(() => expect(other.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
    });

    it('should stop the local job without ending the tool call when the agent ends the exchange', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, endExchange: {} } });
      job.reject(new Error(C.JOB_STOPPED));

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      await flush();
      expect(setup.toolCallEnds()).toEqual([]);
    });
  });

  describe('ending an exchange', () => {
    it('should end a running tool call as cancelled before the exchange end, stop its job and ignore the late result', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();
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
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();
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
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();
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
      await enable(setup, logger);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();
      setup.session.sendSessionEnd();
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
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      exchange.sendExchangeEnd();

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledWith(process));
    });

    it('should not end or run a tool call still awaiting confirmation when the exchange ends', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      exchange.sendExchangeEnd();

      expect(setup.toolCallEnds()).toEqual([]);
      expect(robotMocks.sdk.stopProcess).not.toHaveBeenCalled();
    });

    it('should send no tool call end on Stop after the user declined the confirmation', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      setup.dispatchToolCall({ confirmToolCall: { approved: false } });
      exchange.sendExchangeEnd();

      expect(setup.toolCallEnds()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(2); // only the session and exchange start checks; the process never ran
    });

    it('should track tool calls with the same toolCallId in different messages separately', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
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
      exchange.sendExchangeEnd();

      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }, { cancelled: true }]);
    });

    it('should only cancel tool calls of the exchange being ended', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      const otherExchange = setup.session.startExchange({ exchangeId: C.OTHER_EXCHANGE_ID });
      otherExchange.sendExchangeEnd();

      expect(setup.toolCallEnds()).toEqual([]);
      exchange.sendExchangeEnd();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });

  });

  describe('cancelling', () => {
    it('should not start the job when cancelled while waiting for the process list', async () => {
      fetchMock.mockResolvedValue(assistantResponse(401));
      let resolveProcesses!: (processes: unknown[]) => void;
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(resolve => {
        resolveProcesses = resolve;
      }));
      const process = createProcess(C.RELEASE_KEY);
      const setup = createSession();
      await enable(setup);

      const exchange = await startLocalToolCall(setup);
      await vi.waitFor(() => expect(robotMocks.sdk.getProcesses).toHaveBeenCalled());
      exchange.sendExchangeEnd();
      resolveProcesses([ process ]);
      await flush();

      expect(process.start).not.toHaveBeenCalled();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
    });
  });

  describe('app onToolCallEnd handlers', () => {
    it('should receive the end the session sent, without echo', async () => {
      fetchMock.mockResolvedValueOnce(assistantResponse(200)); // session start
      fetchMock.mockRejectedValue(new TypeError(C.FETCH_FAILED)); // Assistant closed before the run
      const onToolCallEnd = vi.fn();
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onMessageStart(message => message.onToolCallStart(toolCall => toolCall.onToolCallEnd(onToolCallEnd)));
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });

      await vi.waitFor(() => expect(onToolCallEnd).toHaveBeenCalledTimes(1));
      expect(onToolCallEnd).toHaveBeenCalledWith(setup.toolCallEnds()[0]);
      expect(setup.toolCallEnds()[0].localExecutionUnavailable).toBe(true);
    });

    it('should receive the end once in an echo session', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const onToolCallEnd = vi.fn();
      const setup = createSession({ echo: true });
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onMessageStart(message => message.onToolCallStart(toolCall => toolCall.onToolCallEnd(onToolCallEnd)));
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      exchange.sendExchangeEnd();

      expect(onToolCallEnd).toHaveBeenCalledTimes(1);
      expect(onToolCallEnd).toHaveBeenCalledWith({ cancelled: true });
    });

    it('should not be called twice for an end the agent sends', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const onToolCallEnd = vi.fn();
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onMessageStart(message => message.onToolCallStart(toolCall => toolCall.onToolCallEnd(onToolCallEnd)));
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      setup.dispatchToolCall({ endToolCall: { isError: true } });
      exchange.sendExchangeEnd();

      expect(onToolCallEnd).toHaveBeenCalledTimes(1);
      expect(onToolCallEnd).toHaveBeenCalledWith({ isError: true });
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should still run later handlers when one unsubscribes itself', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const later = vi.fn();
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onMessageStart(message => message.onToolCallStart(toolCall => {
        const unsubscribe = toolCall.onToolCallEnd(() => unsubscribe());
        toolCall.onToolCallEnd(later);
      }));
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      exchange.sendExchangeEnd();

      expect(later).toHaveBeenCalledWith({ cancelled: true });
    });

    it('should log, not throw, when an app handler throws', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const logger = { info: vi.fn(), warn: vi.fn() };
      const setup = createSession();
      await enable(setup, logger);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onMessageStart(message => message.onToolCallStart(toolCall => toolCall.onToolCallEnd(() => {
        throw new Error(C.APP_CALLBACK_ERROR);
      })));
      setup.dispatchToolCall({ startToolCall: LOCAL_TOOL_CALL_START });
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });

      expect(() => exchange.sendExchangeEnd()).not.toThrow();
      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
      expect(logger.warn).toHaveBeenCalledWith(`Ending tool call ${C.TOOL_CALL_ID} threw`, { error: expect.objectContaining({ message: C.APP_CALLBACK_ERROR }) });
    });
  });

  describe('Robot.js loading', () => {
    it('should load Robot.js once for every session on the page', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      const setup = createSession();
      const other = createSession();
      await enable(setup);
      await enable(other);

      await startLocalToolCall(setup);
      await startLocalToolCall(other);
      await vi.waitFor(() => expect(robotMocks.sdk.getProcesses).toHaveBeenCalledTimes(2));

      expect(robotMocks.init).toHaveBeenCalledTimes(1);
      expect(robotMocks.sdk.on).toHaveBeenCalledTimes(1);
    });

    it('should retry loading Robot.js after a failed load', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      robotMocks.init.mockImplementationOnce(() => {
        throw new Error('Robot.js failed to initialize');
      });
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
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

  describe('ending the session', () => {
    it('should cancel open tool calls before the session end, and stop', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);

      robotMocks.sdk.getProcesses.mockReturnValue(new Promise(() => undefined));
      await startLocalToolCall(setup);
      setup.session.sendSessionEnd();

      expect(setup.toolCallEnds()).toEqual([{ cancelled: true }]);
      const toolCallEndIndex = setup.emitted().findIndex(event => event.exchange?.message?.toolCall?.endToolCall);
      const sessionEndIndex = setup.emitted().findIndex(event => event.endSession);
      expect(toolCallEndIndex).toBeLessThan(sessionEndIndex);
      expect(getLocalRobotHooks(setup.session)?.exchangeStartOptions()).toEqual({});
    });
    it('should not skip the app\'s later handlers when the session ends from inside an exchange handler', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const setup = createSession();
      await enable(setup);
      const appExchangeEnd = vi.fn();

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      exchange.onExchangeEnd(() => setup.session.sendSessionEnd());
      exchange.onExchangeEnd(appExchangeEnd);
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, exchange: { exchangeId: C.EXCHANGE_ID, endExchange: {} } });

      expect(appExchangeEnd).toHaveBeenCalledTimes(1);
    });

    it('should not run a tool call the user approves after the exchange ended', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      await enable(setup);

      const exchange = setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      exchange.sendExchangeEnd();
      // Approved after Stop: the session drops the ended exchange's late executingToolCall
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      await flush();

      expect(process.start).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(2); // only the session and exchange start checks
      expect(setup.toolCallEnds()).toEqual([]);
    });

    it('should not run a tool call the user approves after the session ended', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const process = createProcess(C.RELEASE_KEY);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      const setup = createSession();
      await enable(setup);

      setup.session.startExchange({ exchangeId: C.EXCHANGE_ID });
      setup.dispatchToolCall({ startToolCall: { ...LOCAL_TOOL_CALL_START, requireConfirmation: true } });
      setup.session.sendSessionEnd();
      // Approved after the session ended: executingToolCall still arrives
      setup.dispatchToolCall({ executingToolCall: { input: { ...C.TOOL_INPUT } } });
      await flush();

      expect(process.start).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(2); // only the session and exchange start checks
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
      await enable(setup);
      setup.session.onSessionEnd(sessionEnded);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.manager.dispatch({ conversationId: C.CONVERSATION_ID, endSession: {} });
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      await flush();
      expect(setup.toolCallEnds()).toEqual([]);
      // The app's own session end handler, registered after the local robot's, still runs
      expect(sessionEnded).toHaveBeenCalledTimes(1);
      expect(getLocalRobotHooks(setup.session)?.exchangeStartOptions()).toEqual({});
    });
  });

  describe('session replaced', () => {
    it('should stop running jobs and stop listening when a new session for the conversation replaces it', async () => {
      const removeEventListener = vi.fn();
      vi.stubGlobal('addEventListener', vi.fn());
      vi.stubGlobal('removeEventListener', removeEventListener);
      fetchMock.mockResolvedValue(assistantResponse(200));
      const job = createJob();
      const process = createProcess(C.RELEASE_KEY, job);
      robotMocks.sdk.getProcesses.mockResolvedValue([ process ]);
      robotMocks.sdk.stopProcess.mockResolvedValue(undefined);
      const setup = createSession();
      await enable(setup);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      setup.manager.startSession({ conversationId: C.CONVERSATION_ID });
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(robotMocks.sdk.stopProcess).toHaveBeenCalledTimes(1));
      await flush();
      expect(setup.toolCallEnds()).toEqual([]);
      expect(removeEventListener).toHaveBeenCalledWith('focus', expect.any(Function));
      expect(getLocalRobotHooks(setup.session)?.exchangeStartOptions()).toEqual({});
    });
  });

  describe('logger', () => {
    it('should send diagnostic messages to the given logger', async () => {
      fetchMock.mockResolvedValue(assistantResponse(200));
      const logger = { info: vi.fn(), warn: vi.fn() };

      await enable(createSession(), logger);

      expect(logger.info).toHaveBeenCalledWith('Assistant check (session start): approved', expect.objectContaining({ httpStatus: 200 }));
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
      await enable(setup, logger);

      await startLocalToolCall(setup);
      await vi.waitFor(() => expect(process.start).toHaveBeenCalled());
      job.reportStatus(C.JOB_STATUS);
      job.resolve({ ...C.JOB_OUTPUT });

      await vi.waitFor(() => expect(setup.toolCallEnds()).toEqual([{ output: C.JOB_OUTPUT }]));
      expect(logger.info).toHaveBeenCalled();
    });
  });
});
