export const DOCUMENTS_API_VERSION = '1.0';

/**
 * Maps run and upload timestamps to SDK names. Applied after PascalCase keys are converted to camelCase.
 */
export const DocumentMap: { [key: string]: string } = {
  createdAt: 'createdTime',
  completedAt: 'completedTime',
  expiresAt: 'expiresTime',
};

export const DocumentCapabilityEntryMap: { [key: string]: string } = {
  sunset: 'sunsetTime',
};
