import { isRecord } from '@/utils/object';
import type { CodedFunctionPlatform } from '@/core/config/function-context';
import { hostCapability } from './host';

/** @internal */
export interface HostInvocation {
  readonly platform: CodedFunctionPlatform | null;
  readonly robot: { readonly key: string } | null;
}

/** @internal */
export function currentInvocation(): HostInvocation | undefined {
  const invocation = hostCapability('invocation', 1);
  if (!isRecord(invocation) || typeof invocation.current !== 'function') {
    return undefined;
  }

  try {
    const current: unknown = invocation.current();
    return isHostInvocation(current) ? current : undefined;
  } catch (error) {
    console.warn('[UiPath SDK] Could not read the current invocation:', error);
    return undefined;
  }
}

/** @internal */
export function invocationCompleted(): boolean {
  const invocation = hostCapability('invocation', 1);
  if (!isRecord(invocation) || typeof invocation.completed !== 'function') {
    return false;
  }

  try {
    const completed: unknown = invocation.completed();
    return completed === true;
  } catch (error) {
    console.warn('[UiPath SDK] Could not read whether the invocation completed:', error);
    return false;
  }
}

/** @internal */
export function invocationAccessToken(): string | undefined {
  const auth = hostCapability('auth', 1);
  if (!isRecord(auth) || typeof auth.accessToken !== 'function') {
    return undefined;
  }

  try {
    const token: unknown = auth.accessToken();
    return typeof token === 'string' ? token : undefined;
  } catch (error) {
    console.warn('[UiPath SDK] Could not read the access token:', error);
    return undefined;
  }
}

function isHostInvocation(value: unknown): value is HostInvocation {
  return isRecord(value)
    && (value.platform === null || isPlatform(value.platform))
    && (value.robot === null || (isRecord(value.robot) && typeof value.robot.key === 'string'));
}

function isPlatform(value: unknown): value is CodedFunctionPlatform {
  return isRecord(value)
    && typeof value.baseUrl === 'string'
    && typeof value.orgId === 'string'
    && typeof value.tenantId === 'string'
    && (value.folderKey === undefined || value.folderKey === null || typeof value.folderKey === 'string');
}
