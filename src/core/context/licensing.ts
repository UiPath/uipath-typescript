import { isRecord } from '@/utils/object';
import { LICENSING_CONTEXT } from '@/utils/constants/headers';
import { hostCapability } from '@/core/host/host';
import { sameOrigin } from './trace';

interface LicensingCapability {
  current(): unknown;
}

function isLicensingCapability(value: unknown): value is LicensingCapability {
  return isRecord(value) && typeof value.current === 'function';
}

function hostLicensingContext(): string | undefined {
  const licensing = hostCapability('licensing', 1);
  if (!isLicensingCapability(licensing)) return undefined;
  const value = licensing.current();
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** The licensing context header for a call to the platform, when the host runs the call inside a licensing transaction. */
export function licensingHeaders(url: string, apiBaseUrl: string): Record<string, string> {
  const licensingContext = hostLicensingContext();
  return licensingContext && sameOrigin(url, apiBaseUrl) ? { [LICENSING_CONTEXT]: licensingContext } : {};
}
