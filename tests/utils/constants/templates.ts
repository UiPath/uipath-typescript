/**
 * Hosted template test constants.
 */

export const TEMPLATE_TEST_CONSTANTS = {
  ORG_NAME: 'testorg',
  TEMPLATE_ID: 'test-template',
  OTHER_TEMPLATE_ID: 'other-template',
  GALLERY_ID: 'gallery',
  TENANT_NAME: 'test-tenant',
  TENANT_GUID: '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
  VERSION: '0.1.0',
  CLIENT_ID: 'template-client-id',
  SCOPE: 'OR.Jobs OR.Execution',

  PROD_HOST: 'testorg.uipath.host',
  ALPHA_HOST: 'testorg.alpha.uipath.host',
  STAGING_HOST: 'testorg.staging.uipath.host',
  EMPTY_ORG_HOST: '.uipath.host',
  // Injected by the Apps server as uipath:base-url
  BASE_URL: 'https://alpha.api.uipath.com',

  // Stray meta tag values the address must override
  STRAY_ORG_NAME: 'otherorg',
  STRAY_REDIRECT_URI: 'https://evil.example.com/callback',
} as const;
