import { describe, it, expect } from 'vitest';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { expectRows, fixtureProcessKey } from './maestro-fixtures';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Maestro Process Incidents - Integration Tests', 'both', modes, () => {
  describe('getAll', () => {
    it('should summarize the incidents of every process under the SDK field names', async () => {
      const summaries = expectRows(await getServices().processIncidents.getAll());

      for (const summary of summaries) {
        expect(summary.processKey).toBeTruthy();
        expect(summary.count).toBeGreaterThan(0);
        expect(summary.firstOccuranceTime).toBeTruthy();
        expect(summary).not.toHaveProperty('firstTimeUtc');
      }
      expect(summaries.map((summary) => summary.processKey)).toContain(fixtureProcessKey('maestroIncidentsProcessKey'));
    });
  });
});
