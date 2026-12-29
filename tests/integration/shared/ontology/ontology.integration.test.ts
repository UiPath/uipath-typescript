import { describe, it, expect, beforeAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import { Ontologies } from '@/services/ontology';
import {
  OntologyArtifactType,
  OntologyOperationGetResponse,
  OntologyOperationKind,
  OntologyState,
  OntologyValidationSeverity,
} from '@/models/ontology/ontology.types';

const modes: InitMode[] = ['v1'];

// The CI PAT gets 403 Forbidden from ontology_ while a user token passes, so
// this suite authenticates with a user token and skips when one is not
// configured. Switch back to 'both' once the PAT can reach the service.
describeIntegration('Ontologies - Integration Tests', 'user', modes, () => {
  let ontologies!: Ontologies;
  let folderKey!: string;

  beforeAll(() => {
    const service = getServices().ontologies;
    if (!service) {
      throw new Error('Ontologies service is not registered for this init mode');
    }
    const config = getTestConfig();
    if (!config.folderKey) {
      throw new Error('INTEGRATION_TEST_FOLDER_KEY must be configured to run Ontologies integration tests');
    }
    ontologies = service;
    folderKey = config.folderKey;
  });

  describe('getAll + getById + getByName', () => {
    it('should list the ontologies in the test folder and read one back by name', async () => {
      const { items } = await ontologies.getAll({ folderKey });
      if (items.length === 0) {
        throw new Error('No ontologies in INTEGRATION_TEST_FOLDER_KEY; deploy one to run this test');
      }
      const [first] = items;

      expect(first.folderKey?.toLowerCase()).toBe(folderKey.toLowerCase());
      const fetched = await ontologies.getByName(first.name, { folderKey });
      expect(fetched.id).toBe(first.id);
    });

    it('should return SDK field names, not the API timestamp names', async () => {
      const { items } = await ontologies.getAll({ folderKey });
      if (items.length === 0) {
        throw new Error('No ontologies in INTEGRATION_TEST_FOLDER_KEY; deploy one to run this test');
      }

      const ontology = await ontologies.getById(items[0].id, { folderKey });

      expect(ontology.createdTime).toBeDefined();
      expect((ontology as Record<string, unknown>).createTime).toBeUndefined();
      expect((ontology as Record<string, unknown>).updateTime).toBeUndefined();
      expect((ontology as Record<string, unknown>).folderId).toBeUndefined();
    });

    it('should return only ontologies in the requested state', async () => {
      const [all, deployed] = await Promise.all([
        ontologies.getAll({ folderKey }),
        ontologies.getAll({ folderKey, state: OntologyState.Deployed }),
      ]);

      const expectedIds = all.items.filter((o) => o.state === OntologyState.Deployed).map((o) => o.id).sort();
      expect(deployed.items.map((o) => o.id).sort()).toEqual(expectedIds);
    });

    it('should list every folder when no folderKey is given', async () => {
      const [everyFolder, inFolder] = await Promise.all([
        ontologies.getAll(),
        ontologies.getAll({ folderKey }),
      ]);

      const everyFolderIds = new Set(everyFolder.items.map((o) => o.id));
      for (const item of inFolder.items) {
        expect(everyFolderIds.has(item.id)).toBe(true);
      }
      expect(everyFolder.items.length).toBeGreaterThanOrEqual(inFolder.items.length);
    });

    it('should page through the list with pageSize', async () => {
      const page = await ontologies.getAll({ folderKey, pageSize: 1 });

      expect(page.items.length).toBeLessThanOrEqual(1);
      if (page.hasNextPage && page.nextCursor) {
        const next = await ontologies.getAll({ folderKey, cursor: page.nextCursor });
        expect(next.items[0]?.id).not.toBe(page.items[0]?.id);
      }
    });
  });

  describe('validateArtifactContent', () => {
    it('should return valid=true for well-formed Turtle', async () => {
      const result = await ontologies.validateArtifactContent('x.ttl', '@prefix : <urn:x#> .', 'text/turtle', {
        type: OntologyArtifactType.Constraints,
      });

      expect(result.valid).toBe(true);
    });

    // ontology_ currently returns valid=true for any constraints content, so the negative
    // case validates a mapping. Move it back to Constraints once malformed shapes are rejected.
    it('should return valid=false with an ERROR for a malformed Turtle mapping', async () => {
      const result = await ontologies.validateArtifactContent('x.ttl', 'not turtle', 'text/turtle', {
        type: OntologyArtifactType.Mapping,
      });

      expect(result.valid).toBe(false);
      expect(result.violations.some((v) => v.severity === OntologyValidationSeverity.Error)).toBe(true);
    });
  });

  // A deployed ontology with a READ operation that takes no required parameters: its name in
  // ONTOLOGY_TEST_OPERATIONS_ONTOLOGY and its folder's key in ONTOLOGY_TEST_OPERATIONS_FOLDER_KEY.
  describe('getOperations + getOperation + invokeOperation', () => {
    let ontologyName!: string;
    let operationsFolderKey!: string;
    let operations: OntologyOperationGetResponse[] = [];
    let read!: OntologyOperationGetResponse;

    beforeAll(async () => {
      const name = process.env.ONTOLOGY_TEST_OPERATIONS_ONTOLOGY;
      const key = process.env.ONTOLOGY_TEST_OPERATIONS_FOLDER_KEY;
      if (!name || !key) {
        throw new Error(
          'ONTOLOGY_TEST_OPERATIONS_ONTOLOGY and ONTOLOGY_TEST_OPERATIONS_FOLDER_KEY must name a deployed ontology with a READ operation that takes no required parameters, and its folder'
        );
      }
      ontologyName = name;
      operationsFolderKey = key;
      operations = await ontologies.getOperations(ontologyName, { folderKey: operationsFolderKey });
      const found = operations.find(
        (operation) =>
          operation.kind === OntologyOperationKind.Read && (operation.inputSchema?.required ?? []).length === 0
      );
      if (!found) {
        throw new Error(
          `Ontology '${ontologyName}' has no READ operation without required parameters; ONTOLOGY_TEST_OPERATIONS_ONTOLOGY must name one that does`
        );
      }
      read = found;
    });

    it('should list the operations with SDK field names and read one back by name', async () => {
      const [first] = operations;

      expect(first).not.toHaveProperty('input_schema');
      expect(first).not.toHaveProperty('output_schema');
      expect(Object.values(OntologyOperationKind)).toContain(first.kind);
      const fetched = await ontologies.getOperation(ontologyName, first.name, { folderKey: operationsFolderKey });
      expect(fetched.name).toBe(first.name);
      expect(fetched.kind).toBe(first.kind);
    });

    it('should run a read operation that takes no required parameters', async () => {
      const answer = await ontologies.invokeOperation(ontologyName, read.name, {}, {
        folderKey: operationsFolderKey,
      });
      if (!('rows' in answer)) {
        throw new Error(`Operation '${read.name}' answered without rows: ${JSON.stringify(answer)}`);
      }

      expect(Array.isArray(answer.columns)).toBe(true);
      expect(Array.isArray(answer.rows)).toBe(true);
      expect(typeof answer.rowCount).toBe('number');
      expect(typeof answer.traceId).toBe('string');
    });
  });
});
