import { describe, expect, it } from 'vitest';
import { Resolve } from '@/services/resolve';
import { createServiceTestDependencies } from '@tests/utils/setup';

describe('Resolve conversation handle', () => {
  it('binds a stable ID and validates it before constructing paths', async () => {
    const resolve = new Resolve(createServiceTestDependencies().instance);
    const id = '00000000-0000-4000-8000-000000000001';
    expect(() => resolve.open('../agents')).toThrow();
    const chat = resolve.open(id);
    expect(chat.id).toBe(id);
    await expect(chat.send({ text: '', idempotencyKey: id })).rejects.toThrow();
    await expect(chat.turn(0)).rejects.toThrow();
    await expect(chat.waitForReplies(1, { timeoutMs: -1 })).rejects.toThrow();
  });
});
