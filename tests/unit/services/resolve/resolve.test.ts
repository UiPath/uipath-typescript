import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrCreateClient } from '@uipath/core-telemetry';
import { CLOUD_ROLE_NAME } from '@/core/telemetry/constants';
import { Resolve, ResolveRecoveryError } from '@/services/resolve';
import { createServiceTestDependencies } from '@tests/utils/setup';

const id = '11111111-2222-4333-8444-555555555555';
const input = { text: 'synthetic', idempotencyKey: id };
const receipt = { seq: 42, messageId: id, deduplicated: true };
const row = { seq: 42, content: 'synthetic', id, role: 'user', citations: [], createdAt: new Date().toISOString() };
const page = (messages: typeof row[] = []) => Response.json({ messages, nextCursor: null });
const turn = (state: string) => Response.json({ since: 42, state });
const stalledFetch = (_: unknown, init?: RequestInit): Promise<Response> => new Promise((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
});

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

  it.each([1, 32000])('accepts a send with %i characters and an uppercase UUID v4 variant', async length => {
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(Response.json(receipt, { status: 202 }));
    const request = { text: 'x'.repeat(length), idempotencyKey: '11111111-2222-4333-B444-555555555555' };
    await expect(chat.send(request)).resolves.toEqual(receipt);
    expect(fetch.mock.calls[0][1]?.body).toBe(JSON.stringify(request));
  });

  it('retries a stalled keyed send within its deadline and preserves the exact input', async () => {
    vi.useFakeTimers();
    const { chat, fetch } = setup();
    fetch.mockImplementationOnce(stalledFetch).mockResolvedValueOnce(Response.json(receipt, { status: 202 }));
    const result = expect(chat.send(input)).resolves.toEqual(receipt);
    await Promise.all([result, vi.advanceTimersByTimeAsync(15000)]);
    expect(fetch.mock.calls.map(([, options]) => options?.body)).toEqual([JSON.stringify(input), JSON.stringify(input)]);
  });

  it('reports a local deadline without inventing a server status or retrying creation', async () => {
    vi.useFakeTimers();
    const { api, fetch } = setup();
    fetch.mockImplementationOnce(stalledFetch);
    const result = expect(api.create({ agentId: id })).rejects.toMatchObject({ type: 'NetworkError', statusCode: undefined });
    await Promise.all([result, vi.advanceTimersByTimeAsync(15000)]);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('keeps waiting after a missed poll and tracks each public operation once', async () => {
    vi.useFakeTimers();
    const { chat, fetch } = setup();
    const track = vi.spyOn(getOrCreateClient(CLOUD_ROLE_NAME), 'track');
    fetch.mockImplementationOnce(stalledFetch).mockImplementationOnce(stalledFetch).mockImplementationOnce(stalledFetch)
      .mockResolvedValueOnce(turn('running')).mockResolvedValueOnce(turn('settled')).mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page([row])).mockResolvedValueOnce(turn('settled')).mockResolvedValueOnce(page())
      .mockResolvedValueOnce(turn('settled')).mockResolvedValueOnce(page([row]));
    const result = expect(chat.waitForReplies(42)).resolves.toEqual([]);
    await Promise.all([result, vi.advanceTimersByTimeAsync(20000)]);
    expect(await chat.resume()).toEqual([]);
    await chat.turn(42);
    await chat.history();
    expect(track.mock.calls.map(([name]) => name)).toEqual([
      'Resolve.WaitForReplies', 'Resolve.Resume', 'Resolve.Turn', 'Resolve.History',
    ]);
  });

  it('reports the original turn when the final status check times out', async () => {
    vi.useFakeTimers();
    const { chat, fetch } = setup();
    fetch.mockImplementation(stalledFetch);
    const result = expect(chat.waitForReplies(42, { timeoutMs: 0 })).rejects.toMatchObject({ reason: 'timeout', seq: 42 });
    await Promise.all([result, vi.advanceTimersByTimeAsync(15000)]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('retries a lost history body without duplicating rows', async () => {
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(new Response(new ReadableStream({ start(c) { c.error(new Error('lost')); } })))
      .mockResolvedValueOnce(page([row]));
    expect((await chat.history()).map(message => message.seq)).toEqual([row.seq]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('preserves public citations and exposes only the mapped timestamp', async () => {
    const { chat, fetch } = setup();
    const source = { marker: '1', title: 'Guide', url: 'https://example.com/guide', pageNumber: null, excerpt: null };
    const citation = { citationId: id, offset: 2, sources: [source] };
    const reply = { ...row, role: 'assistant', citations: [citation] };
    fetch.mockResolvedValueOnce(Response.json({ messages: [reply], nextCursor: null }));
    const [message] = await chat.history();
    expect(message).toMatchObject({ createdTime: row.createdAt, citations: [citation] });
    expect(message).not.toHaveProperty('createdAt');
    for (const invalid of [{ ...citation, offset: -1 }, { ...citation, sources: [{ ...source, url: 'file:///test' }] }]) {
      fetch.mockResolvedValueOnce(Response.json({ messages: [{ ...reply, citations: [invalid] }], nextCursor: null }));
      await expect(chat.history()).rejects.toMatchObject({ type: 'ResolveResponseError' });
    }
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

  it('rechecks once at the deadline even if the poll timer wakes a millisecond early', async () => {
    vi.useFakeTimers();
    const { chat, fetch } = setup();
    fetch.mockResolvedValueOnce(turn('running')).mockResolvedValueOnce(turn('pending'));
    const result = expect(chat.waitForReplies(42, { timeoutMs: 40 })).rejects.toMatchObject({ reason: 'timeout', seq: 42 });
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(Date.now() - 1);
    await vi.advanceTimersByTimeAsync(40);
    expect(fetch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await result;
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
