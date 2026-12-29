/**
 * Maps incident wire fields to SDK names
 */
export const CaseAppIncidentMap: { [key: string]: string } = {
  errorTimeUtc: 'errorTime',
  incidentUpdateTimeUtc: 'incidentUpdateTime',
};

/** Type reported for a variable the case design does not define */
export const CASE_APP_UNKNOWN_VARIABLE_TYPE = 'any';
