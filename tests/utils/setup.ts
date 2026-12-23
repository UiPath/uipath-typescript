import { vi } from 'vitest';
import { UiPathConfig } from '../../src/core/config/config';
import { ExecutionContext } from '../../src/core/context/execution';
import { TokenManager } from '../../src/core/auth/token-manager';
import type { TokenInfo } from '../../src/core/auth/types';
import type { UiPath } from '../../src/core/uipath';
import type { BaseConfig } from '../../src/core/config/sdk-config';
import { SDKInternalsRegistry, type PrivateSDK } from '../../src/core/internals';
import type { SessionLicense } from '../../src/core/licensing/session-license';

/**
 * Interface for mockable UiPath properties used in tests.
 * Only includes the public surface needed for testing services.
 */
interface MockableUiPath {
  config: Readonly<BaseConfig>;
  isAuthenticated: () => boolean;
  isInitialized: () => boolean;
}

/**
 * Interface for mockable TokenManager properties used in tests.
 */
interface MockableTokenManager {
  getToken: () => string | undefined;
  hasValidToken: () => boolean;
  getValidToken: () => Promise<string>;
  onTokenChange: (listener: (tokenInfo: TokenInfo | undefined) => void) => () => void;
  onDebugJobKey?: (listener: (jobKey: string) => void) => void;
}

// Mock console methods to avoid test output noise
global.console = {
  ...console,
  warn: vi.fn(),
  error: vi.fn(),
  log: vi.fn(),
  info: vi.fn(),
  debug: vi.fn()
};

// Mock environment variables
process.env.NODE_ENV = 'test';

import { TEST_CONSTANTS } from './constants/common';

/**
 * Creates a mock UiPathConfig object for testing
 */
const createMockConfig = (overrides?: Partial<UiPathConfig>): UiPathConfig => {
  return new UiPathConfig({
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    secret: TEST_CONSTANTS.CLIENT_SECRET,
    ...overrides,
  });
};

/**
 * Creates a mock ExecutionContext for testing
 */
const createMockExecutionContext = (): ExecutionContext => {
  return new ExecutionContext();
};

/**
 * Creates a mock TokenManager for testing
 */
const createMockTokenManager = (overrides?: Partial<MockableTokenManager>): TokenManager => {
  const mock: MockableTokenManager = {
    getToken: vi.fn().mockReturnValue('mock-access-token'),
    hasValidToken: vi.fn().mockReturnValue(true),
    getValidToken: vi.fn().mockResolvedValue(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
    onTokenChange: vi.fn(() => vi.fn()),
    onDebugJobKey: vi.fn(),
    ...overrides,
  };
  return mock as TokenManager;
};

/**
 * Mock ApiClient factory
 * @returns Mock ApiClient object
 */
export const createMockApiClient = () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  getValidToken: vi.fn().mockResolvedValue(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)
});

/**
 * Creates a mock UiPath instance for testing services
 * @param configOverrides - Optional config overrides
 * @param tokenManagerOverrides - Optional token manager overrides
 * @returns Mock UiPath object registered with SDKInternalsRegistry
 *
 * @example
 * ```typescript
 * const mockUiPath = createMockUiPath();
 * const service = new MyService(mockUiPath);
 * ```
 */
export const createMockUiPath = (
  overrides?: Partial<UiPathConfig> & { folderKey?: string; metaFolderKey?: string; robotKey?: string },
  tokenManagerOverrides?: Partial<TokenManager>
): UiPath => {
  const { folderKey, metaFolderKey, robotKey, ...configOverrides } = overrides ?? {};
  const config = createMockConfig(configOverrides);
  const executionContext = createMockExecutionContext();
  const tokenManager = createMockTokenManager(tokenManagerOverrides);

  const mockInstance = {
    config: {
      baseUrl: config.baseUrl,
      orgName: config.orgName,
      tenantName: config.tenantName ?? ''
    },
    isAuthenticated: () => true,
    isInitialized: () => true,
  } as unknown as UiPath;

  // Register with SDKInternalsRegistry
  SDKInternalsRegistry.set(mockInstance, {
    config,
    context: executionContext,
    tokenManager,
    folderKey,
    metaFolderKey,
    robotKey,
  });

  return mockInstance;
};

/**
 * Creates all common service test dependencies at once
 * @param configOverrides - Optional config overrides
 * @param tokenManagerOverrides - Optional token manager overrides
 * @returns Object containing all common mocks including UiPath mock
 *
 * @example
 * ```typescript
 * // New pattern (recommended)
 * const { instance } = createServiceTestDependencies();
 * const service = new MyService(instance);
 *
 * // Old pattern (for backward compatibility during migration)
 * const { config, executionContext, tokenManager } = createServiceTestDependencies();
 * ```
 */
export const createServiceTestDependencies = (
  overrides?: Partial<UiPathConfig> & { folderKey?: string; metaFolderKey?: string; robotKey?: string; sessionLicense?: SessionLicense },
  tokenManagerOverrides?: Partial<MockableTokenManager>
) => {
  // The folder keys are not on UiPathConfig; they live on PrivateSDK. `folderKey` is the default for
  // calls that need a folder (meta tag or coded-function context); `metaFolderKey` is the meta tag's
  // alone, which Integration Service falls back to.
  const { folderKey, metaFolderKey, robotKey, sessionLicense, ...configOverrides } = overrides ?? {};
  const config = createMockConfig(configOverrides);
  const executionContext = createMockExecutionContext();
  const tokenManager = createMockTokenManager(tokenManagerOverrides);

  // Create mock with explicit interface for type safety
  const mock: MockableUiPath = {
    config: {
      baseUrl: config.baseUrl,
      orgName: config.orgName,
      tenantName: config.tenantName ?? ''
    },
    isAuthenticated: () => true,
    isInitialized: () => true,
  };

  // Cast to UiPath for compatibility with SDKInternalsRegistry and service constructors
  const mockInstance = mock as UiPath;

  // Register with SDKInternalsRegistry
  SDKInternalsRegistry.set(mockInstance, {
    config,
    context: executionContext,
    tokenManager,
    folderKey,
    metaFolderKey,
    robotKey,
    sessionLicense,
  });

  return {
    config,
    executionContext,
    tokenManager,
    instance: mockInstance,
  };
};

/**
 * Test helper to get private SDK internals from a UiPath instance
 * @param instance - UiPath instance
 * @returns PrivateSDK internals
 */
export const getPrivateSDK = (instance: UiPath): PrivateSDK => {
  return SDKInternalsRegistry.get(instance);
};

/**
 * Test helper to get config from a UiPath instance
 * @param instance - UiPath instance
 * @returns UiPathConfig
 */
export const getConfig = (instance: UiPath): UiPathConfig => {
  return SDKInternalsRegistry.get(instance).config;
};

/**
 * Test helper to get execution context from a UiPath instance
 * @param instance - UiPath instance
 * @returns ExecutionContext
 */
export const getContext = (instance: UiPath): ExecutionContext => {
  return SDKInternalsRegistry.get(instance).context;
};

/**
 * Test helper to get token manager from a UiPath instance
 * @param instance - UiPath instance
 * @returns TokenManager
 */
export const getTokenManager = (instance: UiPath): TokenManager => {
  return SDKInternalsRegistry.get(instance).tokenManager;
};
