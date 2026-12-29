// ===== IMPORTS =====
import { describe, it, expect, vi } from 'vitest';

// ===== MOCKS =====
// Robot.js touches `window` when it loads, so importing the SDK or starting a local robot session in Node.js must not load it.
const robotLoad = vi.hoisted(() => ({ loaded: false }));

vi.mock('@uipath/robot', () => {
  robotLoad.loaded = true;
  return { UiPathRobot: undefined };
});

// ===== TEST SUITE =====
describe('@uipath/robot isolation', () => {
  it('should not load Robot.js when the main entry is imported', async () => {
    const sdk = await import('@/index');

    expect(sdk.LocalRobotUnavailableReason).toBeDefined();
    expect(robotLoad.loaded).toBe(false);
  });

  it('should not enable the local robot or load Robot.js in Node.js', async () => {
    const { enableLocalRobot } = await import('@/services/conversational-agent/local-robot/local-robot');
    const { ConversationEventHelperManagerImpl } = await import('@/services/conversational-agent/helpers/conversation-event-helper-manager');
    const session = new ConversationEventHelperManagerImpl({ emit: vi.fn() }).startSession({ conversationId: 'conversation' });

    enableLocalRobot(session);

    const { getLocalRobotHooks } = await import('@/services/conversational-agent/helpers/local-robot-hooks');
    expect(getLocalRobotHooks(session)).toBeUndefined();
    expect(robotLoad.loaded).toBe(false);
  });
});
