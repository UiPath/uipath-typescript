import { isRecord } from '@/utils/object';
import type { CodedFunctionPlatform } from '@/core/config/function-context';
import { hostCapability, hostInstalled, readHostCapability } from './host';

/** @internal */
export interface HostInvocation {
  readonly platform: CodedFunctionPlatform | null;
  readonly robot: { readonly key: string } | null;
}

/**
 * Where a call runs, as the host reports it. `unhosted` means no coded functions runtime hosts the
 * process; every other kind but `invocation` means the host cannot name the invocation the call
 * belongs to, so the call must not act for anyone.
 *
 * @internal
 */
export type CallPlacement =
  | { readonly kind: 'unhosted' }
  | { readonly kind: 'invocation'; readonly invocation: HostInvocation }
  | { readonly kind: 'outside' }
  | { readonly kind: 'completed' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unreadable'; readonly reason: string };

/** @internal */
export function callPlacement(): CallPlacement {
  if (!hostInstalled()) {
    return { kind: 'unhosted' };
  }

  try {
    return placementFrom(readHostCapability('invocation', 1));
  } catch (error) {
    return { kind: 'unreadable', reason: error instanceof Error ? error.message : String(error) };
  }
}

function placementFrom(capability: unknown): CallPlacement {
  if (!isRecord(capability) || typeof capability.current !== 'function') {
    return { kind: 'unsupported' };
  }

  const current: unknown = capability.current();
  if (current === undefined || current === null) {
    return startedByCompletedInvocation(capability) ? { kind: 'completed' } : { kind: 'outside' };
  }
  return isHostInvocation(current)
    ? { kind: 'invocation', invocation: current }
    : { kind: 'unreadable', reason: 'the host described the invocation in a shape this SDK does not know' };
}

/** @internal */
export function currentInvocation(): HostInvocation | undefined {
  const placement = callPlacement();
  return placement.kind === 'invocation' ? placement.invocation : undefined;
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

// A runtime older than completed() cannot say, and the call then counts as outside any invocation.
function startedByCompletedInvocation(capability: Record<string, unknown>): boolean {
  if (typeof capability.completed !== 'function') {
    return false;
  }

  try {
    return capability.completed() === true;
  } catch {
    return false;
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
