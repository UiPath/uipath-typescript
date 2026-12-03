// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AssetService } from '../../../../src/services/orchestrator/assets';
import { createServiceTestDependencies } from '../../../utils/setup';
import { ASSET_TEST_CONSTANTS } from '../../../utils/constants/assets';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { NotFoundError, ServerError, UiPathError } from '../../../../src/core/errors';

// The ApiClient is real here, so the errors come from the transport and not from a mock.

// Everything a caller can print or log from the error
const surface = (error: UiPathError): string =>
  [error.message, String(error), JSON.stringify(error), JSON.stringify(error.getDebugInfo()), String(error.cause)].join('\n');

// ===== TEST SUITE =====
describe('AssetService.getSecretValue error surface', () => {
  const DUMMY_SECRET = ASSET_TEST_CONSTANTS.SECRET_VALUE;
  // The start of the value is enough to show a leak: a JSON parser quotes only the first characters.
  const DUMMY_SECRET_START = DUMMY_SECRET.slice(0, 6);
  const originalFetch = global.fetch;
  let assetService: AssetService;

  const respondWith = (body: string, init: ResponseInit) => {
    global.fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(body, init)));
  };

  const readSecret = (): Promise<unknown> =>
    assetService
      .getSecretValue(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderId: TEST_CONSTANTS.FOLDER_ID })
      .catch((error: unknown) => error);

  beforeEach(() => {
    const { instance } = createServiceTestDependencies({ robotKey: TEST_CONSTANTS.ROBOT_KEY });
    assetService = new AssetService(instance);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should keep a malformed response out of the error', async () => {
    respondWith(`${DUMMY_SECRET} is not JSON`, { status: 200 });

    const error = await readSecret();

    expect(error).toBeInstanceOf(ServerError);
    expect((error as ServerError).statusCode).toBe(200);
    expect(surface(error as ServerError)).not.toContain(DUMMY_SECRET_START);
  });

  it('should keep the server error text out of the error and keep the status and request ID', async () => {
    respondWith(
      JSON.stringify({ message: `Rejected ${DUMMY_SECRET}`, errorCode: 1, traceId: ASSET_TEST_CONSTANTS.ASSET_KEY }),
      { status: 500 },
    );

    const error = await readSecret();

    expect(error).toBeInstanceOf(ServerError);
    expect((error as ServerError).statusCode).toBe(500);
    expect((error as ServerError).requestId).toBe(ASSET_TEST_CONSTANTS.ASSET_KEY);
    expect(surface(error as ServerError)).not.toContain(DUMMY_SECRET_START);
  });

  it('should keep the error type of the HTTP status', async () => {
    respondWith(JSON.stringify({ message: `No asset ${DUMMY_SECRET}`, errorCode: 1002 }), { status: 404 });

    const error = await readSecret();

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as NotFoundError).statusCode).toBe(404);
    expect(surface(error as NotFoundError)).not.toContain(DUMMY_SECRET_START);
  });
});
