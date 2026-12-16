import { beforeAll, it, expect } from 'vitest';
import { describeIntegration, getServices, getTestConfig } from '@tests/integration/config/unified-setup';
import { Resolve, type ResolveSendRequest } from '@/services/resolve';
import { GUID_REGEX } from '@/utils/validation/guid';

const hasResolveFixture = !!process.env.INTEGRATION_TEST_RESOLVE_AGENT_ID;

async function runConversation(agentId: string) {
  const { sdk } = getServices();
  const chat = await new Resolve(sdk).create({ agentId });
  try {
    const input: ResolveSendRequest = { text: 'What is the next step for this test case?', idempotencyKey: crypto.randomUUID() };
    const receipt = await chat.send(input);
    const reopened = new Resolve(sdk).open(chat.id);
    const replies = await reopened.resume();
    const turn = await reopened.turn(receipt.seq);
    const replay = await reopened.send(input);
    const history = await reopened.history();
    return { chat, receipt, replies, turn, replay, history };
  } finally {
    await chat.delete();
  }
}

describeIntegration('Resolve published test agent', 'user', ['v1'], () => {
  let conversation!: Awaited<ReturnType<typeof runConversation>>;

  beforeAll(async () => {
    const { resolveTestAgentId } = getTestConfig();
    if (!resolveTestAgentId || !GUID_REGEX.test(resolveTestAgentId)) {
      throw new Error('INTEGRATION_TEST_RESOLVE_AGENT_ID must be a published test agent GUID');
    }
    conversation = await runConversation(resolveTestAgentId);
  });

  it('accepts one question, resumes in a new service and erases the conversation', async () => {
    const { chat, receipt, replies, turn, replay, history } = conversation;
    expect(turn).toMatchObject({ state: 'settled', since: receipt.seq });
    expect(replay).toMatchObject({ messageId: receipt.messageId, seq: receipt.seq, deduplicated: true });
    expect(history.filter(row => row.role === 'user')).toHaveLength(1);
    expect(history.filter(row => row.seq > receipt.seq)).toEqual(replies);
    await expect(chat.history()).rejects.toMatchObject({ statusCode: 404 });
  });

  it('exposes a parseable createdTime instead of createdAt on history messages', () => {
    expect(conversation.history.length).toBeGreaterThan(0);
    for (const message of conversation.history) {
      expect(message.createdTime).toBeTypeOf('string');
      expect(Number.isFinite(Date.parse(message.createdTime))).toBe(true);
      expect(message).not.toHaveProperty('createdAt');
    }
  });
}, { skip: !hasResolveFixture, timeout: 90000 });
