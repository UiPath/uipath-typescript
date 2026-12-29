import { describe, it, expect } from 'vitest';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { describeInsights } from './insights-tests';
import { expectNumbers, expectRows, fixtureFolderKey, fixtureProcessKey, insightsWindow } from './maestro-fixtures';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Maestro Processes - Integration Tests', 'both', modes, (_mode, authMode) => {
  describe('getAll', () => {
    it('should list the processes with their instance counts', async () => {
      const processKey = fixtureProcessKey('maestroTestProcessKey');

      const all = await getServices().maestroProcesses.getAll();

      const process = all.find((item) => item.processKey === processKey);
      expect(process).toMatchObject({ processKey, folderKey: fixtureFolderKey(), name: process?.packageId });
      expect(process?.packageVersions.length).toBeGreaterThan(0);
      expectNumbers(process ?? {}, ['runningCount', 'completedCount', 'faultedCount', 'cancelledCount']);
    });

    it('should filter by processKey', async () => {
      const processKey = fixtureProcessKey('maestroTestProcessKey');

      const filtered = await getServices().maestroProcesses.getAll({ processKey });

      expect(filtered.map((item) => item.processKey)).toEqual([processKey]);
    });

    it('should filter by packageId', async () => {
      const { maestroProcesses } = getServices();
      const [{ packageId }] = await maestroProcesses.getAll({ processKey: fixtureProcessKey('maestroTestProcessKey') });

      const filtered = expectRows(await maestroProcesses.getAll({ packageId }));

      expect(new Set(filtered.map((item) => item.packageId))).toEqual(new Set([packageId]));
    });

    it('should filter by started time', async () => {
      const { maestroProcesses } = getServices();
      const processKey = fixtureProcessKey('maestroTestProcessKey');

      const recent = await maestroProcesses.getAll({ processKey, ...insightsWindow() });
      // No instance can have started in 1970
      const none = await maestroProcesses.getAll({ processKey, startTime: new Date(0), endTime: new Date(1000) });

      expect(recent.map((item) => item.processKey)).toEqual([processKey]);
      expect(none).toEqual([]);
    });
  });

  describe('getIncidents', () => {
    it('should return the incidents of a faulted process with BPMN element details', async () => {
      // This process faulted once and is never run again. The first read after a new incident
      // re-aggregates server-side and can time out, so a process the suite runs would not do.
      const processKey = fixtureProcessKey('maestroIncidentsProcessKey');

      const incidents = await getServices().maestroProcesses.getIncidents(processKey, fixtureFolderKey());

      for (const incident of expectRows(incidents)) {
        expect(incident.processKey).toBe(processKey);
        expect(incident.incidentId).toBeTruthy();
        expect(incident.instanceId).toBeTruthy();
        expect(incident.incidentElementActivityType).toBeTruthy();
        expect(incident.incidentElementActivityName).toBeTruthy();
        expect(incident.errorTime).toBeTruthy();
        expect(incident).not.toHaveProperty('errorTimeUtc');
      }
    });
  });

  // insightsrtm_ rejects a PAT
  if (authMode === 'user') {
    describeInsights({
      service: () => getServices().maestroProcesses,
      processKey: () => fixtureProcessKey('maestroTestProcessKey'),
      faults: true,
    });
  }
});
