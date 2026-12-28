import { API_GATEWAY_PLATFORM_HOSTS } from '@/utils/constants/common';

/**
 * Checks whether the SDK token may be sent to a server-provided address: the
 * configured origin, or the platform host of the same environment when the base
 * URL is an Automation Cloud API gateway (`https://cloud.uipath.com` for
 * `https://api.uipath.com`)
 * @param target - The address the request goes to
 * @param base - The configured SDK base URL
 * @returns True when the token may be sent to the address
 */
export function isTrustedOrigin(target: URL, base: URL): boolean {
  if (target.origin === base.origin) {
    return true;
  }
  const platformHost = API_GATEWAY_PLATFORM_HOSTS.get(base.hostname);
  return platformHost !== undefined && target.origin === `https://${platformHost}`;
}
