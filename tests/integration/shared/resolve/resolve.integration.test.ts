import { beforeAll, it, expect } from 'vitest';
import { describeIntegration, getServices, getTestConfig } from '@tests/integration/config/unified-setup';
import { Resolve } from '@/services/resolve';
import { GUID_REGEX } from '@/utils/validation/guid';

const hasResolveFixture = !!process.env.INTEGRATION_TEST_RESOLVE_AGENT_ID;

describeIntegration('Resolve published test agent', 'user', ['v1'], () => {
  let agentId!: string;
  beforeAll(() => {
    const { resolveTestAgentId } = getTestConfig();
    if (!resolveTestAgentId || !GUID_REGEX.test(resolveTestAgentId)) {
      throw new Error('INTEGRATION_TEST_RESOLVE_AGENT_ID must be a published test agent GUID');
    }
    agentId = resolveTestAgentId;
  });

  it('accepts one question, resumes in a new service and erases the conversation', async () => {
    const { sdk } = getServices();
    const chat = await new Resolve(sdk).create({ agentId });
    try {
      const input = { text: 'What is the next step for this test case?', idempotencyKey: crypto.randomUUID() };
      const receipt = await chat.send(input);
      const reopened = new Resolve(sdk).open(chat.id);
      const replies = await reopened.resume();
      expect(await reopened.turn(receipt.seq)).toMatchObject({ state: 'settled', since: receipt.seq });
      expect(await reopened.send(input)).toMatchObject({
        messageId: receipt.messageId, seq: receipt.seq, deduplicated: true,
      });
      const history = await reopened.history();
      expect(history.filter(row => row.role === 'user')).toHaveLength(1);
      expect(history.filter(row => row.seq > receipt.seq)).toEqual(replies);
    } finally {
      await chat.delete();
    }
    await expect(chat.history()).rejects.toMatchObject({ statusCode: 404 });
  });
}, { skip: !hasResolveFixture, timeout: 90000 });
