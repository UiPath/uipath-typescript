// ===== IMPORTS =====
import { describe, it, expect, vi } from 'vitest';

// ===== MOCKS =====
// Robot.js touches `window` when it loads, so neither the main entry nor the local-robot subpath may load it on import.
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

  it('should not load Robot.js when the local-robot subpath is imported or enabled in Node.js', async () => {
    const { enableLocalRobot } = await import('@/services/conversational-agent/local-robot');
    const { ConversationEventHelperManagerImpl } = await import('@/services/conversational-agent/helpers/conversation-event-helper-manager');
    const session = new ConversationEventHelperManagerImpl({ emit: vi.fn() }).startSession({ conversationId: 'conversation' });

    const robot = enableLocalRobot(session, { hasLocalRobotTools: true });

    expect(robot.enabled).toBe(false);
    expect(robotLoad.loaded).toBe(false);
  });
});
