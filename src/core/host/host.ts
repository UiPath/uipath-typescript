import { isRecord } from '../../utils/object';

const HOST_KEY = Symbol.for('uipath.host.v1');

interface Host {
  capability(name: string, major: number): unknown;
}

function isHost(value: unknown): value is Host {
  return isRecord(value) && typeof value.capability === 'function';
}

/** Whether something, normally the coded functions runtime, has installed itself as the UiPath host. */
export function hostInstalled(): boolean {
  return Reflect.has(globalThis, HOST_KEY);
}

/**
 * The installed host's answer for a capability. Throws when the host cannot answer, so a caller
 * that must not guess can tell that apart from a capability the host lacks.
 */
export function readHostCapability(name: string, major: number): unknown {
  const host: unknown = Reflect.get(globalThis, HOST_KEY);
  if (!isHost(host)) {
    throw new TypeError("globalThis[Symbol.for('uipath.host.v1')] is not a UiPath host");
  }
  return host.capability(name, major);
}

export function hostCapability(name: string, major: number): unknown {
  try {
    const host: unknown = Reflect.get(globalThis, HOST_KEY);
    return isHost(host) ? host.capability(name, major) : undefined;
  } catch (error) {
    console.warn(`[UiPath SDK] The host could not answer for ${name}@${major}:`, error);
    return undefined;
  }
}
