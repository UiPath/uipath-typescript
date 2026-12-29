import { randomBytes, randomInt } from 'crypto';
import type { EntityCreateFieldOptions, EntityCreateOptions } from '../../../src/models/data-fabric/entities.types';

/**
 * Default lookback for Insights-style suites that aggregate over a time range.
 *
 * A year is wide enough to include data seeded long ago while still bounding the
 * query. Narrower windows have found nothing in the dev tenant.
 */
export const INTEGRATION_LOOKBACK_DAYS = 365;

/**
 * Builds a time range ending now, for suites that query aggregated activity.
 *
 * Fixed date literals go stale silently: the window drifts into the past, every
 * newly created fixture falls outside it, and the suite fails with a message
 * about missing data rather than an expired window. Anchoring the end to "now"
 * keeps the range meaningful without anyone maintaining it.
 *
 * @param days - Lookback in days. Defaults to {@link INTEGRATION_LOOKBACK_DAYS}.
 * @returns Start and end of the window
 */
export function recentWindow(days: number = INTEGRATION_LOOKBACK_DAYS): { startTime: Date; endTime: Date } {
  const endTime = new Date();
  return { startTime: new Date(endTime.getTime() - days * 24 * 60 * 60 * 1000), endTime };
}

/**
 * Generates a unique test resource name with timestamp and random ID.
 *
 * @param serviceName - The name of the service (e.g., 'Queue', 'Asset', 'Bucket')
 * @returns {string} Unique resource name in format: IntegrationTest_{Service}_{Timestamp}_{RandomId}
 *
 * @example
 * ```typescript
 * const queueName = generateTestResourceName('Queue');
 * // Result: IntegrationTest_Queue_1234567890_a7f2k3
 * ```
 */
export function generateTestResourceName(serviceName: string): string {
  const timestamp = Date.now();
  const randomId = randomBytes(3).toString('hex');
  return `IntegrationTest_${serviceName}_${timestamp}_${randomId}`;
}

/**
 * Generates a random string of specified length.
 *
 * @param length - Length of the random string
 * @returns {string} Random alphanumeric string
 */
export function generateRandomString(length: number = 8): string {
  return randomBytes(Math.ceil(length / 2))
    .toString('hex')
    .slice(0, length);
}

/**
 * Waits for a specified amount of time.
 *
 * @param ms - Milliseconds to wait
 * @returns {Promise<void>}
 */
export function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retries an async operation with exponential backoff.
 *
 * @param fn - Async function to retry
 * @param maxRetries - Maximum number of retry attempts
 * @param initialDelay - Initial delay in milliseconds
 * @returns {Promise<T>} Result of the function
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 1000
): Promise<T> {
  let lastError: Error | unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        const delay = initialDelay * Math.pow(2, attempt);
        await wait(delay);
      }
    }
  }

  throw lastError;
}

/**
 * Validates that a response has the expected pagination structure.
 * Works with both NonPaginatedResponse and PaginatedResponse structures.
 *
 * @param response - Response object to validate
 * @returns {boolean} True if response has valid structure
 */
export function hasValidPagination(response: any): boolean {
  return (
    typeof response === 'object' &&
    response !== null &&
    Array.isArray(response.items) &&
    (typeof response.hasNextPage === 'boolean' || response.hasNextPage === undefined) &&
    (response.nextCursor === null ||
     response.nextCursor === undefined ||
     typeof response.nextCursor === 'object' ||
     typeof response.nextCursor === 'string')
  );
}

/**
 * Generates a cryptographically secure random integer in the range [min, max).
 *
 * @param min - Inclusive lower bound
 * @param max - Exclusive upper bound
 * @returns {number} Random integer
 */
export function generateRandomInt(min: number, max: number): number {
  return randomInt(min, max);
}

/**
 * Generates a cryptographically secure random float in the range [min, max).
 *
 * @param min - Inclusive lower bound
 * @param max - Exclusive upper bound
 * @param precision - Number of decimal places
 * @returns {number} Random float
 */
export function generateRandomFloat(min: number, max: number, precision: number = 2): number {
  const range = max - min;
  // Use 4 random bytes to get a uniform value in [0, 1)
  const randomValue = randomBytes(4).readUInt32BE(0) / 0x100000000;
  return Number.parseFloat((randomValue * range + min).toFixed(precision));
}

/**
 * Creates a simple text file content for testing file uploads.
 *
 * @param filename - Name of the file
 * @returns {string} File content
 */
export function createTestFileContent(filename: string): string {
  return `This is a test file: ${filename}\nCreated at: ${new Date().toISOString()}\nRandom data: ${generateRandomString(32)}`;
}

/**
 * Data Fabric readiness helpers. The platform propagates a newly created
 * resource asynchronously (authorization records, query indexes, and the
 * backing SQL table settle after the create/insert API returns), so a test
 * that uses a resource immediately after creating it is racing that
 * propagation — observed as 403s on getById of a just-created entity and
 * 404s uploading to a just-inserted record. These helpers wait for the
 * resource to be addressable before the test proceeds, following the
 * sanctioned transient-visibility polling pattern: the try/catch is scoped
 * to the poll, and the final attempt lets the real error propagate so a
 * genuinely broken create still fails loudly with its actual cause.
 */

interface DataFabricEntityReader {
  getById(entityId: string, options?: { folderKey?: string }): Promise<unknown>;
  getRecordById(entityId: string, recordId: string, options?: { folderKey?: string }): Promise<{ Id: string }>;
  create(
    name: string,
    fields: EntityCreateFieldOptions[],
    options?: EntityCreateOptions
  ): Promise<string>;
}

const READINESS_ATTEMPTS = 8;
const READINESS_DELAY_MS = 1500;

/**
 * Polls until a newly created entity is addressable via getById.
 */
export async function awaitEntityReady(
  entities: DataFabricEntityReader,
  entityId: string,
  options?: { folderKey?: string }
): Promise<void> {
  for (let attempt = 1; attempt <= READINESS_ATTEMPTS; attempt++) {
    try {
      await entities.getById(entityId, options);
      return;
    } catch (error) {
      if (attempt === READINESS_ATTEMPTS) {
        throw error;
      }
      console.warn(`[awaitEntityReady] entity ${entityId} not addressable yet (attempt ${attempt}/${READINESS_ATTEMPTS}):`, error);
      await wait(READINESS_DELAY_MS);
    }
  }
}

/**
 * Creates an entity and waits until it is addressable before returning its id —
 * use instead of a bare create whenever the test immediately operates on the
 * new entity (reads its metadata, binds a relationship to it, inserts records).
 */
export async function createEntityAwaitingReady(
  entities: DataFabricEntityReader,
  name: string,
  fields: EntityCreateFieldOptions[],
  options?: EntityCreateOptions
): Promise<string> {
  const entityId = await entities.create(name, fields, options);
  await awaitEntityReady(entities, entityId);
  return entityId;
}

/**
 * Polls until a newly inserted record is addressable via getRecordById —
 * use before uploading attachments to it or asserting it appears in queries.
 */
export async function awaitRecordVisible(
  entities: DataFabricEntityReader,
  entityId: string,
  recordId: string,
  options?: { folderKey?: string }
): Promise<void> {
  for (let attempt = 1; attempt <= READINESS_ATTEMPTS; attempt++) {
    try {
      await entities.getRecordById(entityId, recordId, options);
      return;
    } catch (error) {
      if (attempt === READINESS_ATTEMPTS) {
        throw error;
      }
      console.warn(`[awaitRecordVisible] record ${recordId} not visible yet (attempt ${attempt}/${READINESS_ATTEMPTS}):`, error);
      await wait(READINESS_DELAY_MS);
    }
  }
}
