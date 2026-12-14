import { invocationClient } from '@/core/host/invocation-client';
import type { IUiPath } from '@/core/types';

/**
 * A service that a coded function can scope to its invocations: every public member returns a promise,
 * so each call can wait for the client of the invocation that makes it. A getter, a method that answers
 * synchronously or a field that holds anything but such a function makes a service's type fail this
 * constraint. Only methods are scoped, so a field that holds an async function, which passes it, is
 * missing from the scoped service: declare it as a method.
 *
 * @experimental
 *
 * /// warning
 * Preview: This type is experimental and may change or be removed in future releases.
 * ///
 */
export type InvocationScopable<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => Promise<unknown> ? T[K] : never;
};

/**
 * Creates a service that acts for whichever function invocation calls it, so it can live at module
 * scope in a UiPath coded function. Each call runs on a service built from the client of the
 * invocation that makes it, with that invocation's tenant, folder and token; each invocation also
 * gets its own service state, such as caches.
 *
 * Make every call from a function handler and await it before the handler returns. A call made
 * outside a handler, or after its invocation completed, fails without sending a request. Outside a
 * coded functions runtime, calls use the configuration that `new UiPath()` loads from the
 * environment.
 *
 * Only SDK services are scoped this way: other module-level state is shared by every invocation the
 * process serves at the same time.
 *
 * @experimental
 *
 * /// warning
 * Preview: This function is experimental and may change or be removed in future releases.
 * ///
 *
 * @param Service - The service class, such as `Assets` from `@uipath/uipath-typescript/assets`
 * @param options - Any arguments the service's constructor takes after its client
 * @returns A service whose methods act for the invocation that calls them
 *
 * @example
 * ```typescript
 * import { defineFunction } from '@uipath/coded-functions-js-sdk';
 * import { Assets } from '@uipath/uipath-typescript/assets';
 * import { invocationScoped } from '@uipath/uipath-typescript/coded-functions';
 *
 * const assets = invocationScoped(Assets);
 *
 * export default defineFunction({
 *   name: 'read-config',
 *   handler: async () => {
 *     const asset = await assets.getByName('Config');
 *     return { name: asset.name };
 *   },
 * });
 * ```
 */
export function invocationScoped<T extends InvocationScopable<T>, Options extends unknown[]>(
  Service: new (client: IUiPath, ...options: Options) => T,
  ...options: Options
): T {
  const services = new WeakMap<IUiPath, T>();
  const serviceForCall = async (): Promise<T> => {
    const client = await invocationClient();
    let service = services.get(client);
    if (!service) {
      service = new Service(client, ...options);
      services.set(client, service);
    }
    return service;
  };

  const scoped: T = Object.create(Service.prototype);
  for (const [name, method] of methodsOf(Service)) {
    Object.defineProperty(scoped, name, {
      value: (...args: unknown[]): Promise<unknown> =>
        serviceForCall().then(service => Reflect.apply(method, service, args)),
      writable: true,
      configurable: true,
    });
  }
  return scoped;
}

type Method = (...args: unknown[]) => unknown;

// Every method the class and its base classes define, the most derived one for each name, so an
// inherited method also runs on the invocation's service.
function methodsOf(Service: abstract new (...args: never[]) => unknown): Map<string | symbol, Method> {
  const methods = new Map<string | symbol, Method>();
  for (let prototype: unknown = Service.prototype; isObject(prototype) && prototype !== Object.prototype;
    prototype = Object.getPrototypeOf(prototype)) {
    for (const name of Reflect.ownKeys(prototype)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(prototype, name);
      if (name === 'constructor' || !descriptor || methods.has(name)) {
        continue;
      }
      if (descriptor.get || descriptor.set) {
        throw new TypeError(
          `${Service.name} has the accessor ${String(name)}, which cannot wait for the invocation's client.`,
        );
      }
      if (typeof descriptor.value === 'function') {
        methods.set(name, descriptor.value);
      }
    }
  }
  return methods;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
