import { invocationClient } from '@/core/host/invocation-client';
import type { IUiPath } from '@/core/types';

type ServiceConstructor<T extends object, Options extends unknown[]> = new (client?: IUiPath, ...options: Options) => T;

/**
 * An omitted client defers construction of the service until a method runs. Each invocation gets
 * its own service state, including caches and any operations attached to a response object.
 * @internal
 */
export function invocationScoped<T extends object, Options extends unknown[]>(
  Service: ServiceConstructor<T, Options>,
): ServiceConstructor<T, Options> {
  const handles = new WeakMap<T, () => Promise<T>>();

  const Constructor = new Proxy(Service, {
    construct(target, args: [IUiPath?, ...Options], newTarget) {
      const [client, ...options] = args;
      if (client !== undefined) {
        return Reflect.construct(target, args, newTarget);
      }

      const handle: T = Object.create(newTarget.prototype);
      const services = new WeakMap<IUiPath, T>();
      handles.set(handle, async () => {
        const current = await invocationClient();
        let service = services.get(current);
        if (!service) {
          service = new Service(current, ...options);
          services.set(current, service);
        }
        return service;
      });
      return handle;
    },
  });
  installDispatch(Service.prototype, handles);
  Object.defineProperty(Service.prototype, 'constructor', { value: Constructor });
  return Constructor;
}

// Keep dispatch on the service prototype so a subclass can override a method and still call super.
function installDispatch<T extends object>(prototype: T, handles: WeakMap<T, () => Promise<T>>): void {
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) {
    const method = descriptor.value;
    if (name === 'constructor' || typeof method !== 'function') {
      continue;
    }

    Object.defineProperty(prototype, name, {
      ...descriptor,
      value: function (this: T, ...args: unknown[]): unknown {
        const resolve = handles.get(this);
        if (resolve) {
          return resolve().then(service => Reflect.apply(method, service, args));
        }
        return Reflect.apply(method, this, args);
      },
    });
  }
}
