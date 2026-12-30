/**
 * Runs Orchestrator processes on the user's local robot (UiPath Assistant) through Robot.js (`@uipath/robot`).
 *
 * Robot.js is CommonJS, browser-only and touches `window` when it loads, so it is imported dynamically on first
 * use and never from the SDK's main entry.
 */

import type { LocalExecution, ToolCallInputValue, ToolCallOutputValue } from '@/models/conversational-agent';
import { LocalRobotUnavailableReason } from '@/models/conversational-agent/conversations/types/events/protocol.types';
import { CONSENT_TIMEOUT_MS, DEFAULT_ASSISTANT_PORT } from '@/utils/constants/local-robot';
import { AssistantStatus, checkAssistant } from './assistant';

// Derived from Robot.js's only public export, not its internal dist/ paths; types only.
type RobotApi = Pick<typeof import('@uipath/robot').UiPathRobot, 'init'>;
type IRobotSDK = ReturnType<RobotApi['init']>;
type RobotProcess = Awaited<ReturnType<IRobotSDK['getProcesses']>>[number];
type JobPromise = ReturnType<RobotProcess['start']>;

/** The Robot.js module object: CommonJS, so bundlers expose its export either directly or under `default`. */
interface RobotModule {
  UiPathRobot?: RobotApi;
  default?: { UiPathRobot?: RobotApi };
}

/** Receives the local robot's diagnostic messages. */
export interface LocalRobotLogger {
  /** Routine progress: Assistant checks, process starts, results */
  info(message: string, details?: Record<string, unknown>): void;
  /** Something unexpected that the local robot recovered from */
  warn(message: string, details?: Record<string, unknown>): void;
}

/** How a local run ended. `Fallback` means the process never started, so the server may run it instead. */
export enum LocalRunOutcome {
  Completed = 'completed',
  Failed = 'failed',
  Cancelled = 'cancelled',
  Fallback = 'fallback'
}

export type LocalRunResult =
  /** The job's output arguments */
  | { outcome: LocalRunOutcome.Completed; output: ToolCallOutputValue }
  /** The job started and failed; `output` is the error message */
  | { outcome: LocalRunOutcome.Failed; output: string }
  | { outcome: LocalRunOutcome.Cancelled }
  /** The process didn't start, so the server may run it instead */
  | { outcome: LocalRunOutcome.Fallback; reason: LocalRobotUnavailableReason };

/** One run's state, shared with the caller so it can cancel the run. */
export interface LocalRun {
  cancelled: boolean;
  /** Set once the process was found and its job is starting, so a cancel can stop it */
  process?: RobotProcess;
  /**
   * Resolves to `true` once Assistant accepted the job (Robot.js's InvokeRobot request succeeded) and to `false`
   * when it never did. Unset when this Robot.js version doesn't expose the start request.
   */
  accepted?: Promise<boolean>;
  /** Set by the first {@link RobotRunner.stop}, so a run's job is stopped at most once */
  stopRequested?: boolean;
  /** Set when a stop was skipped because another run of the same process was still wanted */
  stopDeferred?: boolean;
}

/**
 * Robot.js state shared by every session's runner: Robot.js is one per page (`init()` returns the same object), so
 * it's loaded once, and a stop must see every session's runs of a process.
 */
const robotState: {
  loading: Promise<IRobotSDK> | null;
  sdk: IRobotSDK | null;
  /** Runs whose job is starting or running */
  activeRuns: Set<LocalRun>;
} = { loading: null, sdk: null, activeRuns: new Set() };

/** Forgets the shared Robot.js state. For tests. */
export function resetRobotState(): void {
  robotState.loading = null;
  robotState.sdk = null;
  robotState.activeRuns.clear();
}

/** Robot.js sets `startPromise` on the job (InvokeRobot) before the job runs, but doesn't declare it. */
type StartableJob = JobPromise['job'] & { startPromise?: Promise<unknown> };

export class RobotRunner {
  private processes: Promise<RobotProcess[] | null> | null = null;

  constructor(private readonly logger: LocalRobotLogger) {}

  /** Asks Assistant whether it runs, on the port Robot.js uses. Never shows the consent prompt. */
  async checkAssistant(context: string): Promise<AssistantStatus> {
    const port = robotState.sdk?.settings.portNumber ?? DEFAULT_ASSISTANT_PORT;
    const { status, details } = await checkAssistant(port);
    this.logger.info(`Assistant check (${context}): ${status}`, details);
    return status;
  }

  /** Runs the process for a tool call, or returns `Fallback` when it can't start it here. */
  async run(localExecution: LocalExecution, input: ToolCallInputValue, run: LocalRun): Promise<LocalRunResult> {
    const { processName, releaseKey } = localExecution;
    // Check again right before running, in case Assistant closed since the exchange started.
    const assistant = await this.checkAssistant(`before running ${processName}`);
    if (assistant === AssistantStatus.NotRunning) return fallback(LocalRobotUnavailableReason.RobotUnavailable);
    if (assistant === AssistantStatus.NotApproved) {
      this.logger.info('Site not approved yet; Robot.js shows its consent prompt now', { timeoutMs: CONSENT_TIMEOUT_MS });
    }
    if (run.cancelled) return { outcome: LocalRunOutcome.Cancelled };

    const process = await this.findProcess(releaseKey);
    if (run.cancelled) return { outcome: LocalRunOutcome.Cancelled };
    if (process === null) {
      return fallback(assistant === AssistantStatus.NotApproved
        ? LocalRobotUnavailableReason.ConsentNotGiven
        : LocalRobotUnavailableReason.RobotUnavailable);
    }
    if (!process) {
      this.logger.info(`${processName}: release ${releaseKey} isn't among the robot's processes`, { folderPath: localExecution.folderPath });
      return fallback(LocalRobotUnavailableReason.ProcessNotVisible);
    }

    this.logger.info(`${processName}: starting local job`, { processId: process.id });
    const startedAt = Date.now();
    run.process = process;
    robotState.activeRuns.add(run);
    // Fallback for a Robot.js without startPromise: a status from Assistant means the job started.
    let statusSeen = false;
    try {
      const job = process.start(input);
      job.onStatus(status => {
        statusSeen = true;
        this.logger.info(`${processName}: ${String(status)}`);
      });
      // Only a job Assistant never accepted may fall back: one that started may have done part of its work.
      run.accepted = (job.job as StartableJob).startPromise?.then(() => true, () => false);
      const output = await job;
      this.logger.info(`${processName}: local job completed`, { durationMs: Date.now() - startedAt });
      // A JobResult is always an object of output arguments ({} without outputs).
      return { outcome: LocalRunOutcome.Completed, output: { ...output } };
    } catch (error) {
      const started = run.accepted ? await run.accepted : statusSeen;
      const details = { durationMs: Date.now() - startedAt, started, error };
      if (run.cancelled) {
        this.logger.info(`${processName}: local job cancelled`, details);
        return { outcome: LocalRunOutcome.Cancelled };
      }
      const message = errorMessage(error);
      if (!started) return this.notStarted(processName, message, details);
      this.logger.info(`${processName}: local job failed; it ran locally, so it isn't retried on the server`, details);
      return { outcome: LocalRunOutcome.Failed, output: message };
    } finally {
      robotState.activeRuns.delete(run);
      void this.stopDeferred(process);
    }
  }

  /**
   * Stops the run's job on the local robot, at most once per run. A stop requested before Assistant accepted the job
   * waits for it: until then Assistant has no job to stop, and the job would otherwise run to completion.
   *
   * Robot.js stops by process, not by job. So while another run of the same process is still wanted (not being
   * stopped), this leaves the job running and its result is ignored. The process is stopped once no run of it is
   * wanted any more: by the last run's stop, or when the last wanted run finishes. Jobs this page didn't start
   * (another tab, or one started from Assistant) aren't visible here, so a stop can still end those.
   */
  async stop(run: LocalRun): Promise<void> {
    const process = run.process;
    if (!process || run.stopRequested) return;
    run.stopRequested = true;
    if (run.accepted && !(await run.accepted)) return; // never started: nothing to stop
    if (!robotState.sdk) return;
    if (isWanted(process, run)) {
      run.stopDeferred = true;
      this.logger.info(`${process.name}: another tool call is running it, so it's stopped once that one ends`);
      return;
    }
    await this.stopProcess(process);
  }

  /** Stops a process whose stop was deferred, once no run of it is wanted any more. */
  private async stopDeferred(process: RobotProcess): Promise<void> {
    const runs = [ ...robotState.activeRuns ].filter(other => other.process?.id === process.id);
    if (isWanted(process) || !runs.some(other => other.stopDeferred)) return;
    runs.forEach(other => (other.stopDeferred = false));
    await this.stopProcess(process);
  }

  private async stopProcess(process: RobotProcess): Promise<void> {
    if (!robotState.sdk) return;
    try {
      await robotState.sdk.stopProcess(process);
    } catch (error) {
      this.logger.warn(`Couldn't stop ${process.name}`, { error });
    }
  }

  /**
   * Handles a job Assistant never accepted. The process didn't run, so the server always runs it instead; the reason
   * says why: Assistant went away, this site lost its approval, or Assistant refused the job (e.g. the robot is busy
   * with another job or isn't connected).
   */
  private async notStarted(processName: string, message: string, details: Record<string, unknown>): Promise<LocalRunResult> {
    const assistant = await this.checkAssistant(`after ${processName} didn't start`);
    if (assistant === AssistantStatus.NotRunning) {
      this.logger.info(`${processName}: Assistant disconnected before the job started`, details);
      return fallback(LocalRobotUnavailableReason.AssistantDisconnected);
    }
    if (assistant === AssistantStatus.NotApproved) {
      this.logger.info(`${processName}: this site isn't approved anymore; the job didn't start`, details);
      return fallback(LocalRobotUnavailableReason.ConsentNotGiven);
    }
    this.logger.info(`${processName}: Assistant refused the job; it didn't run, so the server runs it instead`, { ...details, error: message });
    return fallback(LocalRobotUnavailableReason.RobotUnavailable);
  }

  /**
   * Finds the robot's process for a release. Returns null when the process list couldn't be read (Assistant closed,
   * consent ignored or declined) and undefined when the process isn't on the robot.
   */
  private async findProcess(releaseKey: string): Promise<RobotProcess | null | undefined> {
    const key = releaseKey.toLowerCase();
    const match = (processes: RobotProcess[]) => processes.find(p => String(p.id).toLowerCase() === key);
    const cached = this.processes !== null;
    const processes = await this.getProcesses();
    if (!processes) return null;
    const found = match(processes);
    if (found || !cached) return found;
    // The cached list may predate the process being added to the robot, so read it once more.
    this.processes = null;
    const refreshed = await this.getProcesses();
    return refreshed ? match(refreshed) : null;
  }

  private getProcesses(): Promise<RobotProcess[] | null> {
    this.processes ??= this.load()
      .then(sdk => withTimeout(sdk.getProcesses(), CONSENT_TIMEOUT_MS))
      .then(processes => {
        this.logger.info(`Robot.js returned ${processes.length} processes`);
        return processes;
      })
      .catch((error: unknown) => {
        this.logger.info('Robot.js couldn\'t list processes (Assistant closed, consent ignored or declined)', { error });
        // Allow a later retry instead of caching the failure.
        this.processes = null;
        return null;
      });
    return this.processes;
  }

  private load(): Promise<IRobotSDK> {
    robotState.loading ??= import('@uipath/robot')
      .then((mod: RobotModule) => {
        const robot = mod.UiPathRobot ?? mod.default?.UiPathRobot;
        if (!robot) throw new Error('Robot.js didn\'t export UiPathRobot');
        const sdk = robot.init();
        // Without a handler, Robot.js shows a blocking "UiPath Assistant is required" overlay. Here a missing
        // Assistant only means the tool runs on the server; each run decides that from its own job.
        sdk.on('missing-components', () => {
          this.logger.info('Assistant not running or not installed; tools run on the server');
        });
        robotState.sdk = sdk;
        return sdk;
      })
      .catch((error: unknown) => {
        // Allow a later retry instead of caching the failure.
        robotState.loading = null;
        throw error;
      });
    return robotState.loading;
  }
}

/** Whether a run of the process, other than `except`, is starting or running and not being stopped. */
function isWanted(process: RobotProcess, except?: LocalRun): boolean {
  return [ ...robotState.activeRuns ].some(other => other !== except && !other.stopRequested && other.process?.id === process.id);
}

/**
 * The message of a run's error. Robot.js rejects a failed job with Assistant's error object, which isn't an `Error`.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error !== 'object' || error === null) return String(error);
  const { message, Message } = error as { message?: unknown; Message?: unknown };
  if (typeof message === 'string') return message;
  if (typeof Message === 'string') return Message;
  try {
    // undefined for an object whose toJSON returns undefined
    return JSON.stringify(error) ?? String(error);
  } catch (stringifyError) {
    console.warn(stringifyError);
    return String(error);
  }
}

function fallback(reason: LocalRobotUnavailableReason): LocalRunResult {
  return { outcome: LocalRunOutcome.Fallback, reason };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
