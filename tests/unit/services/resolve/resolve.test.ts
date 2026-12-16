import { afterEach, describe, expect, it, vi } from 'vitest';
import { Resolve, ResolveRecoveryError } from '@/services/resolve';
import { createServiceTestDependencies } from '@tests/utils/setup';

const id = '11111111-2222-4333-8444-555555555555';
const input = { text: 'synthetic', idempotencyKey: id };
const receipt = { seq: 42, messageId: id, deduplicated: true };
const row = { seq: 42, content: 'synthetic', id, role: 'user', citations: [], createdAt: new Date().toISOString() };
const turn = (state: string) => Response.json({ since: 42, state });
const setup = () => {
  const tokens = vi.fn(async () => 'synthetic');
  const { instance } = createServiceTestDependencies({}, { getValidToken: tokens });
  const api = new Resolve(instance);
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
  return { api, chat: api.open(id), fetch, tokens };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Resolve over the authenticated client', () => {
  it('creates, renews while polling, reads only on settlement and deletes', async () => {
    const { api, fetch, tokens } = setup();
    tokens.mockResolvedValueOnce('first').mockResolvedValueOnce('first').mockResolvedValue('renewed');
    fetch.mockResolvedValueOnce(Response.json({ conversationId: id }, { status: 201 }))
      .mockResolvedValueOnce(turn('pending')).mockResolvedValueOnce(turn('running')).mockResolvedValueOnce(turn('settled'))
      .mockResolvedValueOnce(Response.json({ messages: [], nextCursor: null }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const chat = await api.create({ agentId: id });
    expect(chat.id).toBe(id);
    expect(await chat.waitForReplies(42)).toEqual([]);
    await chat.delete();
    expect(fetch.mock.calls.map(([url]) => new URL(String(url)).pathname.split('/').pop()))
      .toEqual(['conversations', 'turn', 'turn', 'turn', 'replies', id]);
    expect(new Headers(fetch.mock.calls[2][1]?.headers).get('authorization')).toBe('Bearer renewed');
  });

  it('replays identical bytes after a lost ack and a 503', async () => {
    const { chat, fetch } = setup();
    fetch.mockRejectedValueOnce(new TypeError('lost'))
      .mockResolvedValueOnce(Response.json({ code: 'SignalFailed', receipt }, { status: 503 }))
      .mockResolvedValueOnce(Response.json(receipt, { status: 202 }));
    expect(await chat.send(input)).toEqual(receipt);
    expect(fetch.mock.calls.map(([, options]) => options?.body)).toEqual(Array(3).fill(JSON.stringify(input)));
  });

  it('replays a lost receipt body and rejects an unconfirmed delete', async () => {
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(new Response(new ReadableStream({ start(c) { c.error(new Error('lost')); } }), { status: 202 }))
      .mockResolvedValueOnce(Response.json(receipt, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ code: 'KeyConflict' }, { status: 409 }));
    expect(await chat.send(input)).toEqual(receipt);
    await expect(chat.delete()).rejects.toMatchObject({ statusCode: 202 });
    await expect(chat.send(input)).rejects.toMatchObject({ statusCode: 409 });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('does not repeat creation or a denied send', async () => {
    const { api, chat, fetch } = setup();
    fetch.mockRejectedValueOnce(new TypeError('lost')).mockResolvedValueOnce(Response.json({ error: 'Forbidden' }, { status: 403 }));
    await expect(api.create({ agentId: id })).rejects.toThrow();
    await expect(chat.send(input)).rejects.toMatchObject({ statusCode: 403 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('resumes through paginated history, throttling and replies without sending', async () => {
    const { chat, fetch } = setup();
    const reply = { ...row, role: 'assistant', seq: 43 };
    fetch.mockResolvedValueOnce(Response.json({ messages: [row], nextCursor: 42 }))
      .mockResolvedValueOnce(Response.json({ messages: [reply], nextCursor: null }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '0' } }))
      .mockResolvedValueOnce(turn('settled'))
      .mockResolvedValueOnce(Response.json({ messages: [reply], nextCursor: 43 }))
      .mockResolvedValueOnce(Response.json({ messages: [{ ...reply, seq: 44 }], nextCursor: null }));
    expect((await chat.resume()).map(m => m.seq)).toEqual([43, 44]);
    expect(fetch.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
    expect(String(fetch.mock.calls[5][0])).toContain('cursor=43');
  });

  it('surfaces a typed stalled turn without reading or resending', async () => {
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(turn('stalled'));
    await expect(chat.waitForReplies(42)).rejects.toBeInstanceOf(ResolveRecoveryError);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('checks status again after timeout and leaves the turn resumable', async () => {
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(turn('running')).mockResolvedValueOnce(turn('pending'));
    await expect(chat.waitForReplies(42, { timeoutMs: 40 })).rejects.toMatchObject({ reason: 'timeout', seq: 42 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('cancels the in-flight fetch and sleep locally', async () => {
    const { chat, fetch } = setup();
    const first = new AbortController();
    fetch.mockImplementationOnce(async (_, init) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(first.signal.reason));
      first.abort();
    }));
    await expect(chat.waitForReplies(42, { signal: first.signal })).rejects.toMatchObject({ name: 'AbortError' });
    const second = new AbortController();
    fetch.mockResolvedValueOnce(turn('pending'));
    const waiting = chat.waitForReplies(42, { signal: second.signal });
    setTimeout(() => second.abort(), 20);
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('refuses invalid responses, including a non-advancing page', async () => {
    const { chat, api, fetch } = setup();
    for (const op of [() => api.create({ agentId: id }), () => chat.send(input), () => chat.turn(42), () => chat.history(), () => chat.delete()]) {
      fetch.mockResolvedValueOnce(Response.json({ messages: [], nextCursor: 1 }));
      await expect(op()).rejects.toThrow();
    }
  });
});
