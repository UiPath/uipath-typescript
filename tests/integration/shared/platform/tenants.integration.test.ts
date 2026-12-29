import { it, expect } from 'vitest';
import { describeIntegration, getServices, getTestConfig, InitMode } from '@tests/integration/config/unified-setup';

const modes: InitMode[] = ['v1'];

// Organization management lists the tenants a signed-in user holds a role in.
describeIntegration('Tenants - Integration Tests', 'user', modes, () => {
  it('should list the tenant under test with its services', async () => {
    const { platformTenants } = getServices();
    if (!platformTenants) throw new Error('Tenants service is not registered for this init mode');

    const tenants = await platformTenants.getAll();

    const current = tenants.find((tenant) => tenant.name.toLowerCase() === getTestConfig().tenantName.toLowerCase());
    if (!current) throw new Error('The tenant under test is not in the listing');
    expect(current.id).toBeTruthy();
    expect(current.status).toBe('Enabled');
    expect(current.services.length).toBeGreaterThan(0);
    expect(typeof current.services[0].serviceType).toBe('string');
    expect(current).not.toHaveProperty('tenantServiceInstances');
  });
});
