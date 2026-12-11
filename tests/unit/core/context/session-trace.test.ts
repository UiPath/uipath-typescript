import { describe, it, expect } from 'vitest';
import { ExecutionContext } from '@/core/context/execution';
import { createSessionTrace } from '@/core/context/session-trace';
import { TRACE_CONTEXT_KEY, createTraceparent, currentTraceContext } from '@/core/context/trace';
import { TRACE_CONTEXT_TEST_CONSTANTS, TRACE_ID_REGEX } from '@tests/utils/constants/tracing';

describe('createSessionTrace', () => {
  it('creates a valid trace id', () => {
    const session = createSessionTrace();

    expect(session.traceId).toMatch(TRACE_ID_REGEX);
  });

  it('gives each session its own trace id', () => {
    const first = createSessionTrace();
    const second = createSessionTrace();

    expect(second.traceId).not.toBe(first.traceId);
  });

  it('reports the trace id alone while no span is active', () => {
    const session = createSessionTrace();

    expect(session.provider()).toEqual({ traceId: session.traceId });
  });

  it('reports the active span, and the trace id alone again once it is cleared', () => {
    const session = createSessionTrace();

    session.setActiveSpan(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID);
    expect(session.provider()).toEqual({ traceId: session.traceId, spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID });

    session.setActiveSpan(undefined);
    expect(session.provider()).toEqual({ traceId: session.traceId });
  });

  it('keeps the same trace id across calls and gives each call its own span id', () => {
    const session = createSessionTrace();
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, session.provider);

    const first = createTraceparent(currentTraceContext(context));
    const second = createTraceparent(currentTraceContext(context));

    expect(first.split('-')[1]).toBe(session.traceId);
    expect(second.split('-')[1]).toBe(session.traceId);
    expect(second).not.toBe(first);
  });

  it('sends the active span as the parent of a call', () => {
    const session = createSessionTrace();
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, session.provider);
    session.setActiveSpan(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID);

    expect(createTraceparent(currentTraceContext(context))).toBe(
      `00-${session.traceId}-${TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID}-01`
    );
  });
});
