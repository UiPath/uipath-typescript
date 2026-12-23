import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { memorySessionStorage } from '@tests/utils/session-storage';

vi.mock('@/utils/platform', () => ({
  isBrowser: true,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
}));

import { getStorageKeyForPage } from '@/core/auth/storage-keys';
import { TokenManager } from '@/core/auth/token-manager';
import { AuthService } from '@/core/auth/service';
import { ExecutionContext } from '@/core/context/execution';
import { AUTH_STORAGE_KEYS } from '@/core/auth/constants';
import { UiPathMetaTags } from '@/utils/runtime/constants';
import type { Config } from '@/core/config/config';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';

const TEMPLATE_A = 'template-a';
const TEMPLATE_B = 'template-b';
const TOKEN_KEY = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

function setTemplateId(templateId: string | undefined): void {
  vi.stubGlobal('document', {
    querySelector: (selector: string) =>
      templateId !== undefined && selector === `meta[name="${UiPathMetaTags.TEMPLATE_ID}"]` ? { content: templateId } : null,
  });
}

function makeManager(): TokenManager {
  const config: Config = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };
  return new TokenManager(new ExecutionContext(), config, true);
}

const oauthToken = (token: string) => ({
  token,
  type: 'oauth' as const,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
});

describe('getStorageKeyForPage', () => {
  beforeEach(() => memorySessionStorage.reset());

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns the key unchanged when the page has no template id', () => {
    setTemplateId(undefined);
    expect(getStorageKeyForPage('key')).toBe('key');
  });

  it('returns the key unchanged outside a document', () => {
    expect(getStorageKeyForPage('key')).toBe('key');
  });

  it('appends the template id', () => {
    setTemplateId(TEMPLATE_A);
    expect(getStorageKeyForPage('key')).toBe(`key-${TEMPLATE_A}`);
  });

  it('stores the token under the key of the template', () => {
    setTemplateId(TEMPLATE_A);
    makeManager().setToken(oauthToken('token-a'));
    expect(memorySessionStorage.entries.has(`${TOKEN_KEY}-${TEMPLATE_A}`)).toBe(true);
    expect(memorySessionStorage.entries.has(TOKEN_KEY)).toBe(false);
  });

  it('does not load a token stored by another template on the same client', () => {
    setTemplateId(TEMPLATE_A);
    makeManager().setToken(oauthToken('token-a'));

    setTemplateId(TEMPLATE_B);
    const other = makeManager();
    expect(other.loadFromStorage()).toBe(false);
    expect(other.hasValidToken()).toBe(false);
  });

  it('clears only the token of the current template', () => {
    setTemplateId(TEMPLATE_A);
    makeManager().setToken(oauthToken('token-a'));
    setTemplateId(TEMPLATE_B);
    const other = makeManager();
    other.setToken(oauthToken('token-b'));

    other.clearToken();

    expect(memorySessionStorage.entries.has(`${TOKEN_KEY}-${TEMPLATE_B}`)).toBe(false);
    expect(memorySessionStorage.entries.has(`${TOKEN_KEY}-${TEMPLATE_A}`)).toBe(true);
  });

  it('reads the sign-in state only from the current template', () => {
    const context = {
      codeVerifier: 'verifier',
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      scope: TEST_CONSTANTS.OAUTH_SCOPE,
    };
    memorySessionStorage.entries.set(`${AUTH_STORAGE_KEYS.OAUTH_CONTEXT}-${TEMPLATE_A}`, JSON.stringify(context));

    setTemplateId(TEMPLATE_B);
    expect(AuthService.getStoredOAuthContext()).toBeNull();

    setTemplateId(TEMPLATE_A);
    expect(AuthService.getStoredOAuthContext()?.codeVerifier).toBe('verifier');
  });
});
