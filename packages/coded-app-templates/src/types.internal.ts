import type { TemplateManifest } from './types';

/** Meta tags the UiPath SDK reads its configuration from. */
export enum SdkMetaTag {
  ORG_NAME = 'uipath:org-name',
  REDIRECT_URI = 'uipath:redirect-uri',
  TENANT_NAME = 'uipath:tenant-name',
  /** Written into the served page. Keeps each template's sign-in apart. */
  TEMPLATE_ID = 'uipath:template-id',
}

/** Query parameters owned by the platform. */
export enum ReservedQueryParam {
  TENANT = 'tenant',
  VERSION = 'version',
  CODE = 'code',
  STATE = 'state',
  ERROR = 'error',
  SCOPE = 'scope',
  ISS = 'iss',
}

/** The parts of browser storage the package uses. */
export type TemplateStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The parts of the browser address the package reads. */
export type TemplateLocation = Pick<Location, 'href' | 'origin' | 'hostname' | 'pathname' | 'search'>;

/** The page the package works on. Tests pass their own. */
export interface TemplateHost {
  location: TemplateLocation;
  sessionStorage: TemplateStorage | undefined;
  getMetaTag(name: string): string | undefined;
  setMetaTag(name: string, content: string): void;
  getEnv(): Record<string, unknown>;
  setEnv(variables: Record<string, string>): void;
  /** Loads the address in place of the current page. */
  replace(url: string): void;
  /** Changes the address shown, without loading it. */
  setAddress(url: string): void;
}

/** A template's address on a templates host. */
export interface TemplatePage {
  orgName: string;
  /** `/` for the gallery, `/{id}/` for a template. */
  rootPath: string;
  redirectUri: string;
}

export interface ValidatedInputs {
  values: Record<string, unknown>;
  missing: string[];
  rejected: string[];
}

/** What a template context is built from. */
export interface ResolvedTemplate {
  manifest: TemplateManifest;
  host: TemplateHost;
  /** Null on a deployed copy. */
  page: TemplatePage | null;
  tenant: string | null;
  validated: ValidatedInputs;
}
