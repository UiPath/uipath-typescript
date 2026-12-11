import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  getServices,
  describeIntegration,
  InitMode,
} from '../../config/unified-setup';
import { generateRandomString } from '../../utils/helpers';
import { NotFoundError } from '../../../../src/core/errors';
import { EntityType } from '../../../../src/models/data-fabric/entities.types';
import { DataFabricRoleRight } from '../../../../src/models/data-fabric/roles.types';

const modes: InitMode[] = ['v0', 'v1'];

// Skipped: Data Fabric role and directory APIs require DataFabric.Data.Read
// and DataFabric.Data.Write scopes on the test external app/PAT. The standard
// CI tenant currently returns 403 for these APIs.
describeIntegration('Data Fabric Access - Integration Tests', 'both', modes, () => {

  describe('roles.getAll', () => {
    it('should retrieve Data Fabric roles', async () => {
      const { dataFabricRoles } = getServices();

      const roles = await dataFabricRoles.getAll();

      expect(Array.isArray(roles)).toBe(true);
      expect(roles.length).toBeGreaterThan(0);

      const role = roles[0];
      expect(role.id).toBeDefined();
      expect(role.name).toBeDefined();
      expect(typeof role.id).toBe('string');
      expect(typeof role.name).toBe('string');
    });

    it('should support disabling role stats', async () => {
      const { dataFabricRoles } = getServices();

      const roles = await dataFabricRoles.getAll({ stats: false });

      expect(Array.isArray(roles)).toBe(true);
    });
  });

  // Needs a token with the Data Fabric Admin role: creating and changing roles is admin-only.
  describe('custom role lifecycle', () => {
    let entityIds!: [string, string];
    let roleId: string | undefined;
    const roleName = `SDK-test-${generateRandomString(10)}`;
    const renamedRoleName = `${roleName}-renamed`;

    beforeAll(async () => {
      const { entities } = getServices();
      const tenantEntities = (await entities.getAll()).filter(entity => entity.entityType === EntityType.Entity);
      if (tenantEntities.length < 2) {
        throw new Error('The custom role lifecycle test needs at least two tenant Data Fabric entities.');
      }
      entityIds = [tenantEntities[0].id, tenantEntities[1].id];
    });

    afterAll(async () => {
      if (!roleId) return;
      const { dataFabricRoles } = getServices();
      await dataFabricRoles.deleteById(roleId);
    });

    it('should create a custom role and return its ID', async () => {
      const { dataFabricRoles } = getServices();

      roleId = await dataFabricRoles.create(roleName, [
        { entityId: entityIds[0], rights: [DataFabricRoleRight.Create, DataFabricRoleRight.Read] },
      ]);

      expect(typeof roleId).toBe('string');
      expect(roleId.length).toBeGreaterThan(0);
    });

    it('should get the role by ID with rights mapped to names', async () => {
      const { dataFabricRoles } = getServices();

      const role = await dataFabricRoles.getById(roleId!);

      expect(role.name).toBe(roleName);
      expect(role.dataPermissions).toHaveLength(1);
      expect(role.dataPermissions[0].entityId.toLowerCase()).toBe(entityIds[0].toLowerCase());
      expect([...role.dataPermissions[0].rights].sort()).toEqual([DataFabricRoleRight.Create, DataFabricRoleRight.Read]);
      expect(role).not.toHaveProperty('adminPermissions');
      expect(role.dataPermissions[0]).not.toHaveProperty('permissions');
      expect(role.dataPermissions[0]).not.toHaveProperty('recordLevelRbacPermissions');
    });

    it('should get the role by name regardless of case', async () => {
      const { dataFabricRoles } = getServices();

      const role = await dataFabricRoles.getByName(roleName.toUpperCase());

      expect(role.id).toBe(roleId);
    });

    it('should rename the role and keep its rights', async () => {
      const { dataFabricRoles } = getServices();

      await dataFabricRoles.updateById(roleId!, { name: renamedRoleName });
      const role = await dataFabricRoles.getById(roleId!);

      expect(role.name).toBe(renamedRoleName);
      expect([...role.dataPermissions[0].rights].sort()).toEqual([DataFabricRoleRight.Create, DataFabricRoleRight.Read]);
    });

    it('should replace the role entity rights', async () => {
      const { dataFabricRoles } = getServices();

      await dataFabricRoles.updateById(roleId!, {
        dataPermissions: [
          { entityId: entityIds[0], rights: [DataFabricRoleRight.Read] },
          {
            entityId: entityIds[1],
            rights: [DataFabricRoleRight.Read, DataFabricRoleRight.Edit, DataFabricRoleRight.Delete, DataFabricRoleRight.ReassignOwner],
          },
        ],
      });
      const role = await dataFabricRoles.getById(roleId!);
      const rightsByEntity = Object.fromEntries(
        role.dataPermissions.map(permission => [permission.entityId.toLowerCase(), [...permission.rights].sort()])
      );

      expect(role.name).toBe(renamedRoleName);
      expect(rightsByEntity[entityIds[0].toLowerCase()]).toEqual([DataFabricRoleRight.Read]);
      expect(rightsByEntity[entityIds[1].toLowerCase()]).toEqual([
        DataFabricRoleRight.Delete,
        DataFabricRoleRight.Edit,
        DataFabricRoleRight.Read,
        DataFabricRoleRight.ReassignOwner,
      ]);
    });

    it('should delete the role', async () => {
      const { dataFabricRoles } = getServices();
      const deletedRoleId = roleId!;

      await dataFabricRoles.deleteById(deletedRoleId);
      roleId = undefined;

      await expect(dataFabricRoles.getById(deletedRoleId)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('directory.list', () => {
    it('should retrieve one page of Data Fabric directory principals', async () => {
      const { dataFabricDirectory } = getServices();

      const page = await dataFabricDirectory.list({ skip: 0, top: 1 });

      expect(page).toBeDefined();
      expect(Array.isArray(page.results)).toBe(true);
      expect(page.results.length).toBeLessThanOrEqual(1);

      expect(typeof page.totalCount).toBe('number');

      if (page.results.length > 0) {
        const principal = page.results[0];
        expect(principal.externalId).toBeDefined();
        expect(typeof principal.externalId).toBe('string');
        expect(Array.isArray(principal.roles)).toBe(true);
      }
    });
  });

  describe('directory.getAll', () => {
    it('should retrieve all Data Fabric directory principals', async () => {
      const { dataFabricDirectory } = getServices();

      const principals = await dataFabricDirectory.getAll({ pageSize: 100 });

      expect(Array.isArray(principals)).toBe(true);

      if (principals.length > 0) {
        const principal = principals[0];
        expect(principal.externalId).toBeDefined();
        expect(typeof principal.externalId).toBe('string');
        expect(Array.isArray(principal.roles)).toBe(true);
      }
    });
  });

}, { skip: true });
