import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '@/core/errors';
import { Resolve } from '@/services/resolve';
import { createServiceTestDependencies } from '@tests/utils/setup';

describe('Resolve conversation handle', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  let resolve: Resolve;

  beforeEach(() => {
    resolve = new Resolve(createServiceTestDependencies().instance);
  });

  it('binds a stable ID and validates it before constructing paths', async () => {
    expect(() => resolve.open('../agents')).toThrow();
    const chat = resolve.open(id);
    expect(chat.id).toBe(id);
    await expect(chat.turn(0)).rejects.toThrow();
    await expect(chat.waitForReplies(1, { timeoutMs: -1 })).rejects.toThrow();
  });

  it.each([
    { reason: 'empty text', text: '', idempotencyKey: id },
    { reason: 'blank text', text: '  ', idempotencyKey: id },
    { reason: 'oversized text', text: 'x'.repeat(32001), idempotencyKey: id },
    { reason: 'malformed UUID', text: 'valid', idempotencyKey: 'z0000000-0000-4000-8000-000000000001' },
    { reason: 'wrong UUID version', text: 'valid', idempotencyKey: '00000000-0000-1000-8000-000000000001' },
    { reason: 'wrong UUID variant', text: 'valid', idempotencyKey: '00000000-0000-4000-c000-000000000001' },
  ])('rejects a send with $reason', async ({ text, idempotencyKey }) => {
    await expect(resolve.open(id).send({ text, idempotencyKey })).rejects.toBeInstanceOf(ValidationError);
  });
});
