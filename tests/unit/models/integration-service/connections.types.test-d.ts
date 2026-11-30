import { describe, it, expectTypeOf } from 'vitest';
import type { Connection } from '@/models/integration-service/connections.types';

describe('Connection type', () => {
  it('should accept a plain string as a connection id', () => {
    expectTypeOf<string>().toExtend<Connection<'x'>>();
  });

  it('should be usable wherever a string is expected', () => {
    expectTypeOf<Connection<'x'>>().toExtend<string>();
  });

  it('should not let a connection of one connector stand in for another', () => {
    expectTypeOf<Connection<'a'>>().not.toExtend<Connection<'b'>>();
  });
});
