import { describe, it, expect } from 'vitest';
import { isTrustedOrigin } from '@/utils/http/trusted-origin';
import { TEST_CONSTANTS } from '@tests/utils/constants';

const { BASE_URL, GATEWAY_BASE_URL, GATEWAY_PLATFORM_ORIGIN, OTHER_PLATFORM_ORIGIN } = TEST_CONSTANTS;

const trusted = (target: string, base: string) => isTrustedOrigin(new URL(target), new URL(base));

describe('isTrustedOrigin', () => {
  it('should trust an address on the configured origin', () => {
    expect(trusted(TEST_CONSTANTS.BASE_URL_WITH_PATH, BASE_URL)).toBe(true);
  });

  it('should trust the platform host of an API gateway base URL', () => {
    expect(trusted(`${GATEWAY_PLATFORM_ORIGIN}/org/tenant/orchestrator_/`, GATEWAY_BASE_URL)).toBe(true);
  });

  it('should refuse the platform host of another environment', () => {
    expect(trusted(OTHER_PLATFORM_ORIGIN, GATEWAY_BASE_URL)).toBe(false);
  });

  it('should refuse the platform host over http', () => {
    expect(trusted(GATEWAY_PLATFORM_ORIGIN.replace('https:', 'http:'), GATEWAY_BASE_URL)).toBe(false);
  });

  it('should refuse the gateway when the base URL is the platform host', () => {
    expect(trusted(GATEWAY_BASE_URL, GATEWAY_PLATFORM_ORIGIN)).toBe(false);
  });

  it('should refuse another host when the base URL is not a gateway', () => {
    expect(trusted(GATEWAY_PLATFORM_ORIGIN, BASE_URL)).toBe(false);
  });
});
