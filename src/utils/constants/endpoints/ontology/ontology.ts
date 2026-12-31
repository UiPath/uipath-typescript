/**
 * Ontology Service Endpoints
 */

import { ONTOLOGY_BASE } from '@/utils/constants/endpoints/base';

export const ONTOLOGY_ENDPOINTS = {
  /** Collection route — GET lists the ontologies in a folder. */
  COLLECTION: `${ONTOLOGY_BASE}/api/v1/ontology`,
  /** Single-ontology route — GET reads one ontology. */
  BY_ID: (idOrName: string) => `${ONTOLOGY_BASE}/api/v1/ontology/${encodeURIComponent(idOrName)}`,
  ARTIFACT: {
    /** Ontology-free validation route — POST validates content without storing it. */
    VALIDATE_CONTENT: (fileName: string) => `${ONTOLOGY_BASE}/api/v1/artifact/${encodeURIComponent(fileName)}/validate`,
  },
  OPERATION: {
    /** An ontology's deployed operations — GET lists them. */
    COLLECTION: (ontologyName: string) =>
      `${ONTOLOGY_BASE}/api/v1/ontology/${encodeURIComponent(ontologyName)}/graph/operations`,
    /** One deployed operation — GET reads it. */
    BY_NAME: (ontologyName: string, operationName: string) =>
      `${ONTOLOGY_BASE}/api/v1/ontology/${encodeURIComponent(ontologyName)}/graph/operations/${encodeURIComponent(operationName)}`,
    /** Runs a deployed operation — POST with its parameters. */
    INVOKE: (ontologyName: string, operationName: string) =>
      `${ONTOLOGY_BASE}/api/v1/ontology/${encodeURIComponent(ontologyName)}/operations/${encodeURIComponent(operationName)}/invoke`,
  },
} as const;
