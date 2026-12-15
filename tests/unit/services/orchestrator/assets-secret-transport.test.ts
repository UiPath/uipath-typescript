// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AssetService } from '@/services/orchestrator/assets';
import { createServiceTestDependencies } from '@tests/utils/setup';
import { ASSET_TEST_CONSTANTS } from '@tests/utils/constants/assets';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { AuthorizationError, NetworkError, NotFoundError, ServerError, UiPathError } from '@/core/errors';

// The ApiClient is real here, so the errors come from the transport and not from a mock.

// Everything a caller can print or log from the error
const surface = (error: UiPathError): string =>
  [error.message, String(error), JSON.stringify(error), JSON.stringify(error.getDebugInfo()), String(error.cause)].join('\n');

// ===== TEST SUITE =====
describe('AssetService.getSecretValue error surface', () => {
  const DUMMY_SECRET = ASSET_TEST_CONSTANTS.SECRET_VALUE;
  // The start of the value is enough to show a leak: a JSON parser quotes only the first characters.
  const DUMMY_SECRET_START = DUMMY_SECRET.slice(0, 6);
  let assetService: AssetService;

  const respondWith = (body: string, init: ResponseInit) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(new Response(body, init))));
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
    vi.unstubAllGlobals();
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

  it('should ask on the read route after a refusal and keep both refusal texts out of the error', async () => {
    respondWith(JSON.stringify({ message: `Refused ${DUMMY_SECRET}`, errorCode: 1017 }), { status: 403 });

    const error = await readSecret();

    expect(error).toBeInstanceOf(AuthorizationError);
    expect((error as AuthorizationError).statusCode).toBe(403);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(surface(error as AuthorizationError)).not.toContain(DUMMY_SECRET_START);
  });

  it('should return a network failure as it is, as no response was read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError(TEST_CONSTANTS.ERROR_MESSAGE)));

    const error = await readSecret();

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).message).toBe(TEST_CONSTANTS.ERROR_MESSAGE);
  });
});
