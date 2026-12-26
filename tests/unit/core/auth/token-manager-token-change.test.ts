import { describe, it, expect, vi, afterEach } from 'vitest';
import { TokenManager } from '@/core/auth/token-manager';
import { ExecutionContext } from '@/core/context/execution';
import type { Config } from '@/core/config/config';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { WEBSOCKET_TEST_CONSTANTS } from '@tests/utils/constants';

// Plain (non-embedded, non-Action-Center) environment
vi.mock('@/utils/platform', () => ({
  isBrowser: false,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
}));

function makeSecretManager() {
  const config: Config = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
  };
  return new TokenManager(new ExecutionContext(), config);
}

describe('TokenManager — onTokenChange', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls the listener with the current token, then on each change', () => {
    const manager = makeSecretManager();
    manager.setToken({ token: WEBSOCKET_TEST_CONSTANTS.TOKEN, type: 'secret' });
    const listener = vi.fn();

    manager.onTokenChange(listener);
    manager.setToken({ token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN, type: 'secret' });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN })
    );
  });

  it('stops calling the listener after it is removed', () => {
    const manager = makeSecretManager();
    const listener = vi.fn();

    const removeListener = manager.onTokenChange(listener);
    removeListener();
    manager.setToken({ token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN, type: 'secret' });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('still notifies the next listener when one removes itself', () => {
    const manager = makeSecretManager();
    const removeSelf: { current?: () => void } = {};
    const selfRemoving = vi.fn(() => removeSelf.current?.());
    const next = vi.fn();
    removeSelf.current = manager.onTokenChange(selfRemoving);
    manager.onTokenChange(next);
    next.mockClear();

    manager.setToken({ token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN, type: 'secret' });

    expect(next).toHaveBeenCalledTimes(1);
  });
});
