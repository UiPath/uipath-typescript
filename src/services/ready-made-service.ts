import type { IUiPath } from '@/core/types';
import { invocationClient } from '@/core/host/invocation-client';

type Method = (...args: unknown[]) => unknown;

/**
 * An instance of the service whose methods each run on the service built for the client of that
 * call, so a method read off the instance ahead of time still acts for the invocation that calls it.
 *
 * @internal
 */
export function readyMadeService<T extends object>(Service: new (instance: IUiPath) => T): T {
  const services = new WeakMap<IUiPath, T>();
  const currentService = async (): Promise<T> => {
    const client = await invocationClient();
    let service = services.get(client);
    if (!service) {
      service = new Service(client);
      services.set(client, service);
    }
    return service;
  };

  const readyMade: T = Object.create(Service.prototype);
  for (const [name, method] of methodsOf(Service.prototype)) {
    Object.defineProperty(readyMade, name, {
      // Every public service method returns a promise, so waiting for the client keeps its signature.
      value: async (...args: unknown[]): Promise<unknown> => Reflect.apply(method, await currentService(), args),
      writable: true,
      configurable: true,
    });
  }
  return readyMade;
}

function methodsOf(prototype: object): Map<string, Method> {
  const methods = new Map<string, Method>();
  const seen = new Set<string>(['constructor']);
  for (let owner: object | null = prototype; owner && owner !== Object.prototype; owner = Object.getPrototypeOf(owner)) {
    for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
      if (seen.has(name)) {
        continue;
      }

      seen.add(name);
      if (typeof descriptor.value === 'function') {
        methods.set(name, descriptor.value);
      }
    }
  }
  return methods;
}
