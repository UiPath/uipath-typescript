import { expect } from 'vitest';
import { isNetworkError, isNotFoundError, isRateLimitError, isServerError } from '@/core/errors';
import { CaseInstanceSortBy, CaseInstanceSortOrder, InstanceStatus } from '@/models/maestro';
import type { CaseInstanceGetResponse, MaestroProcessStatsRequest, RawProcessInstanceGetResponse } from '@/models/maestro';
import type { IntegrationConfig } from '@tests/integration/config/test-config';
import { getServices, getTestConfig } from '@tests/integration/config/unified-setup';
import { wait } from '@tests/integration/utils/helpers';

/**
 * How long the engine gets to move an instance to an expected status. Most transitions take
 * seconds; a job has waited over 100 s to start after the tenant sat idle.
 */
export const STATUS_TIMEOUT_MS = 180_000;
/** Budget for a test or hook that waits for one status change on top of a few calls. */
export const ONE_TRANSITION_TIMEOUT_MS = STATUS_TIMEOUT_MS + 60_000;
/** Budget for a test that waits for two status changes. */
export const TWO_TRANSITIONS_TIMEOUT_MS = 2 * STATUS_TIMEOUT_MS + 60_000;

/** Short enough to see the timer case Running, which lasts about 45 s. */
const POLL_INTERVAL_MS = 1000;
const OPERATION_ATTEMPTS = 3;
const START_ATTEMPTS = 3;
/** No use waiting longer: the timer case has completed by then. */
const MESSAGE_TIMEOUT_MS = 45_000;
const OPERATION_RETRY_MS = 2000;
/** Below the 90 s hook timeout, so a cleanup call the platform holds up cannot fail a suite that passed. */
const CLEANUP_TIMEOUT_MS = 60_000;
const INSIGHTS_WINDOW_DAYS = 7;

/** An instance in one of these states does not run again on its own. */
export const ENDED_STATUSES: readonly string[] = [
  InstanceStatus.COMPLETED,
  InstanceStatus.FAULTED,
  InstanceStatus.CANCELLED,
];

type InstanceField = 'instanceId' | 'folderKey' | 'packageId' | 'packageVersion';

type MaestroConfigKey =
  | 'maestroTestProcessKey'
  | 'maestroIncidentsProcessKey'
  | 'maestroCaseProcessKey'
  | 'maestroCompletedCaseProcessKey';

const CONFIG_ENV_NAMES = {
  maestroTestProcessKey: 'MAESTRO_TEST_PROCESS_KEY',
  maestroIncidentsProcessKey: 'MAESTRO_TEST_INCIDENTS_PROCESS_KEY',
  maestroCaseProcessKey: 'MAESTRO_TEST_CASE_PROCESS_KEY',
  maestroCompletedCaseProcessKey: 'MAESTRO_TEST_COMPLETED_CASE_PROCESS_KEY',
} satisfies Record<MaestroConfigKey, string>;

function requireConfig(key: keyof IntegrationConfig & string, envName: string): string {
  const value = getTestConfig()[key];
  if (typeof value !== 'string' || !value) {
    throw new Error(`${envName} is not configured`);
  }
  return value;
}

/** Key of one of the deployed fixture processes; see `IntegrationConfig` for what each one does. */
export function fixtureProcessKey(key: MaestroConfigKey): string {
  return requireConfig(key, CONFIG_ENV_NAMES[key]);
}

export function fixtureFolderKey(): string {
  return requireConfig('folderKey', 'INTEGRATION_TEST_FOLDER_KEY');
}

/** The timer case that defines a case role. It is deployed in its own folder, so it is found by name. */
const ROLE_CASE_NAME = 'SDK.Timer.Case';

export type RoleCase = { processKey: string; folderId: number; folderKey: string };

/**
 * A case that completes on its own after about 45 s, has an SLA on the case and on its stage, and
 * on which the CI user holds a role with every case permission. Explore, the SLA summaries, the
 * Case App routes and Business Apps answer only for cases like this one.
 */
export async function findRoleCase(): Promise<RoleCase> {
  const { items } = await getServices().processes.getAll({ filter: `name eq '${ROLE_CASE_NAME}'` });
  if (items.length !== 1) {
    throw new Error(`Expected one process named ${ROLE_CASE_NAME}, found ${items.length}`);
  }
  const [{ key, folderId, folderKey }] = items;
  return { processKey: key, folderId, folderKey };
}

/** The one stage of the role case. */
export const ROLE_CASE_STAGE_NAME = 'Stage 1';

/**
 * Ids of the two oldest completed instances of the role case, in id order. Insights takes minutes to
 * list a new instance, so its tests read these: no test changes them, and later runs only add newer ones.
 */
export async function settledRoleCaseIds({ processKey }: RoleCase): Promise<[string, string]> {
  const { items } = await getServices().caseInstances.getAll({
    processKey,
    statuses: [InstanceStatus.COMPLETED],
    sortBy: CaseInstanceSortBy.StartedTime,
    order: CaseInstanceSortOrder.Asc,
    pageSize: 2,
  });
  if (items.length !== 2) throw new Error(`${ROLE_CASE_NAME} needs two completed instances, found ${items.length}`);
  const [first, second] = items.map(({ instanceId }) => instanceId).sort();
  return [first, second];
}

const defaultFolderId = () => Number(requireConfig('folderId', 'INTEGRATION_TEST_FOLDER_ID'));

/**
 * Starts an instance of a fixture process. The Orchestrator release key is the Maestro process
 * key, and the started job's key is the instance id.
 */
export async function startInstance(processKey: string, folderId: number = defaultFolderId()): Promise<string> {
  const [job] = await getServices().processes.start({ processKey }, { folderId });
  return job.key;
}

/** Not visible yet, or a passing platform failure. A 400, 401 or 403 never clears by waiting. */
const isTransient = (error: unknown): boolean =>
  isNotFoundError(error) || isServerError(error) || isRateLimitError(error) || isNetworkError(error);

/**
 * Reads until `accept` holds. Fails with the last value or error seen, so a timeout says what
 * the platform was answering.
 */
export async function pollUntil<T>(
  description: string,
  read: () => Promise<T>,
  accept: (value: T) => boolean,
  timeoutMs: number = STATUS_TIMEOUT_MS,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = 'nothing read';
  while (Date.now() < deadline) {
    try {
      const value = await read();
      if (accept(value)) return value;
      last = JSON.stringify(value)?.slice(0, 300) ?? 'undefined';
    } catch (error) {
      if (!isTransient(error)) throw error;
      last = String(error);
    }
    await wait(POLL_INTERVAL_MS);
  }
  throw new Error(`${description} did not happen within ${timeoutMs / 1000} s; last seen: ${last}`);
}

/**
 * Runs an operation on an instance, repeating it on a server error. PIMS can answer 500 to an
 * operation sent just after a status change, and accepts the same one a moment later.
 */
export async function runOperation<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isServerError(error) || attempt === OPERATION_ATTEMPTS) throw error;
      console.warn(`Operation failed on attempt ${attempt}:`, error);
      await wait(OPERATION_RETRY_MS);
    }
  }
}

/**
 * Waits for an instance to reach one of `expected`. Fails at once when it ends in another state,
 * since no more waiting would help.
 */
export async function waitForStatus(
  instanceId: string,
  expected: InstanceStatus | InstanceStatus[],
  folderKey: string = fixtureFolderKey(),
): Promise<string> {
  const { processInstances } = getServices();
  const wanted: readonly string[] = [expected].flat();
  const status = await pollUntil(
    `Instance ${instanceId} reaching ${wanted.join(' or ')}`,
    async () => (await processInstances.getById(instanceId, folderKey)).latestRunStatus,
    (current) => wanted.includes(current) || ENDED_STATUSES.includes(current),
  );
  if (!wanted.includes(status)) {
    throw new Error(`Instance ${instanceId} ended ${status} instead of reaching ${wanted.join(' or ')}`);
  }
  return status;
}

/**
 * Runs `steps` on an instance of the timer case that is Running. The case completes by itself after
 * about 45 s, and calls the platform holds up can outlast that, so when the case has completed under
 * the steps they start over on a new instance. Any other failure is thrown at once.
 */
export async function withRunning(
  start: () => Promise<string>,
  steps: (instanceId: string) => Promise<void>,
  folderKey: string = fixtureFolderKey(),
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const instanceId = await start();
    try {
      await waitForStatus(instanceId, InstanceStatus.RUNNING, folderKey);
      return await steps(instanceId);
    } catch (error) {
      const { latestRunStatus } = await runOperation(() => getServices().processInstances.getById(instanceId, folderKey));
      if (latestRunStatus !== InstanceStatus.COMPLETED || attempt === START_ATTEMPTS) throw error;
      console.warn(`Instance ${instanceId} completed before attempt ${attempt} was through:`, error);
    }
  }
}

/**
 * Sends a message to a running case. The case starts listening a moment after it is Running, and
 * answers 404 until then.
 */
export async function deliverMessage(send: () => Promise<void>): Promise<void> {
  await pollUntil('The case accepting a message', send, () => true, MESSAGE_TIMEOUT_MS);
}

/**
 * Waits for a completed case to run again after a reopen. A second completion proves it too, so a
 * slow read that misses the run in between does not fail the test.
 */
export async function waitForRerun({ instanceId, folderKey, completedTime }: Pick<CaseInstanceGetResponse, 'instanceId' | 'folderKey' | 'completedTime'>): Promise<void> {
  await pollUntil(
    `Instance ${instanceId} running again`,
    () => getServices().caseInstances.getById(instanceId, folderKey),
    (current) => current.latestRunStatus === InstanceStatus.RUNNING
      || (current.completedTime != null && current.completedTime !== completedTime),
  );
}

/** Cancels an instance unless it has ended. For cleanup, so a failure or a slow answer is reported, not thrown. */
export async function cancelIfActive(instanceId: string, folderKey: string = fixtureFolderKey()): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${CLEANUP_TIMEOUT_MS / 1000} s`)), CLEANUP_TIMEOUT_MS);
  });
  try {
    await Promise.race([cancelUnlessEnded(instanceId, folderKey), timeout]);
  } catch (error) {
    console.warn(`Could not clean up instance ${instanceId}:`, error);
  } finally {
    clearTimeout(timer);
  }
}

async function cancelUnlessEnded(instanceId: string, folderKey: string): Promise<void> {
  const { processInstances } = getServices();
  const { latestRunStatus } = await runOperation(() => processInstances.getById(instanceId, folderKey));
  if (!ENDED_STATUSES.includes(latestRunStatus) && latestRunStatus !== InstanceStatus.CANCELING) {
    await runOperation(() => processInstances.cancel(instanceId, folderKey));
  }
}

/** Newest instance of a fixture process or case in the test folder. The process list leaves cases out. */
async function latestInstance(processKey: string): Promise<Pick<RawProcessInstanceGetResponse, InstanceField>> {
  const { processInstances, caseInstances } = getServices();
  const lists = await Promise.all([
    processInstances.getAll({ processKey, pageSize: 10 }),
    caseInstances.getAll({ processKey, pageSize: 10 }),
  ]);
  const instance = lists.flatMap(({ items }): Array<Pick<RawProcessInstanceGetResponse, InstanceField>> => items).find((item) => item.folderKey === fixtureFolderKey());
  if (!instance) {
    throw new Error(`Process ${processKey} has no instance in the test folder`);
  }
  return instance;
}

/** The last week, which holds the instances the daily run starts. */
export function insightsWindow(): { startTime: Date; endTime: Date } {
  const endTime = new Date();
  return { startTime: new Date(endTime.getTime() - INSIGHTS_WINDOW_DAYS * 24 * 60 * 60 * 1000), endTime };
}

/** Stats request for the package version a fixture process last ran. */
export async function statsRequest(processKey: string): Promise<MaestroProcessStatsRequest> {
  const { packageId, packageVersion } = await latestInstance(processKey);
  return { processKey, packageId, packageVersion, ...insightsWindow() };
}

/** Asserts there are rows and hands them back, for reads whose fixture guarantees data. */
export function expectRows<T>(rows: T[]): T[] {
  expect(Array.isArray(rows)).toBe(true);
  expect(rows.length).toBeGreaterThan(0);
  return rows;
}

/** Asserts the named fields of a response are all numbers. */
export function expectNumbers(value: object, fields: readonly string[]): void {
  expect(value).toMatchObject(Object.fromEntries(fields.map((field) => [field, expect.any(Number)])));
}

export const DURATION_FIELDS = [
  'minDurationMs', 'maxDurationMs', 'avgDurationMs', 'p50DurationMs', 'p95DurationMs', 'p99DurationMs',
] as const;
export const ELEMENT_COUNT_FIELDS = [
  'successCount', 'failCount', 'terminatedCount', 'pausedCount', 'inProgressCount',
] as const;
export const INSTANCE_COUNT_FIELDS = [
  'totalCount', 'runningCount', 'transitioningCount', 'pausedCount',
  'faultedCount', 'completedCount', 'cancelledCount',
] as const;
