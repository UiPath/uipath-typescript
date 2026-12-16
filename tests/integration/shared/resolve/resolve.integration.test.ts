import { it, expect } from 'vitest';
import { describeIntegration, getServices } from '../../config/unified-setup';
import { Resolve } from '../../../../src/services/resolve';

const agentId = process.env.INTEGRATION_TEST_RESOLVE_AGENT_ID;

describeIntegration('Resolve published test agent', 'user', ['v1'], () => {
  it('accepts one question, resumes in a new service and erases the conversation', async () => {
    if (!agentId) throw new Error('Provide a synthetic published agent');
    const { sdk } = getServices();
    const chat = await new Resolve(sdk).create({ agentId });
    try {
      const input = { text: '再起動前に A017 が発生しました。', idempotencyKey: crypto.randomUUID() };
      const receipt = await chat.send(input);
      const reopened = new Resolve(sdk).open(chat.id);
      const replies = await reopened.resume();
      expect(replies.length).toBeGreaterThan(0);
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
}, { skip: !agentId, timeout: 90000 });
