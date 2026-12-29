// The reasoning object this app writes under the `reasoning` key on completeTask.
// One decision per task; everything except decision.final is optional, and empty parts are dropped.
export type Criticality = 'high' | 'medium' | 'low';

export interface Reason {
  id?: string;
  text: string;
  supports?: string;
  evidence?: string[];
  criticality?: Criticality;
  custom?: boolean;
}

export interface Decision {
  field?: string;
  proposed?: string;
  final: string;
  proposedBy?: string;
  rationale?: string;
  tags?: string[];
  guidance?: { nextTime?: string; whatWouldChangeTheDecision?: string };
}

export interface FieldReasoning {
  proposed?: string;
  final?: string;
  rationale?: string;
  tags?: string[];
}

export interface Reasoning {
  decision: Decision;
  reasons?: Reason[];
  fields?: Record<string, FieldReasoning>;
}

// Design-time content: what the proposer offers and what the person can pick.
// The decision is the field PADetermination, so the outcome Submit carries no reasons.
export const DECISION_FIELD = 'PADetermination';
export const PROPOSED_BY = 'Letter extraction model v3';
export const CHANGE_TAGS = ['Letter misread', 'Wrong patient matched', 'Drug or strength differs', 'Letter is ambiguous', 'Other'];

export const PROPOSER_REASONS: Required<Omit<Reason, 'custom'>>[] = [
  { id: 'approval-letter', text: 'The payer letter is an approval letter', supports: 'APPROVED', criticality: 'high', evidence: ['DocumentType'] },
  { id: 'auth-number', text: 'The letter carries an authorization number', supports: 'APPROVED', criticality: 'low', evidence: ['AuthorizationNumber'] },
  { id: 'denial-letter', text: 'The payer letter is a denial letter', supports: 'DENIED', criticality: 'high', evidence: ['DocumentType'] },
  { id: 'not-required-letter', text: 'The letter says no prior authorization is required', supports: 'NOT REQUIRED', criticality: 'high', evidence: ['DocumentType'] },
  { id: 'pending-letter', text: 'The letter asks for more information', supports: 'PENDING', criticality: 'medium', evidence: ['DocumentType'] },
];

// The proposer offers a reason only when its evidence fields hold values that back it.
type Data = Record<string, string | undefined>;
const has = (d: Data, f: string) => !!d[f]?.trim();
const docIs = (d: Data, re: RegExp) => re.test(d.DocumentType ?? '');

const BACKED: Record<string, (d: Data) => boolean> = {
  'approval-letter': (d) => docIs(d, /approv/i),
  'auth-number': (d) => has(d, 'AuthorizationNumber'),
  'denial-letter': (d) => docIs(d, /den(y|ial)/i),
  'not-required-letter': (d) => docIs(d, /not required/i),
  'pending-letter': (d) => docIs(d, /pend|more information/i),
};

export const backedReasons = (data: Data) => PROPOSER_REASONS.filter((r) => BACKED[r.id]?.(data));

// Drops undefined, blank strings, empty arrays and empty objects, at any depth.
export function compact<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(compact).filter((v) => !isEmpty(v)) as T;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .map(([k, v]) => [k, compact(v)] as const)
      .filter(([, v]) => !isEmpty(v));
    return Object.fromEntries(entries) as T;
  }
  return (typeof value === 'string' ? value.trim() : value) as T;
}

const isEmpty = (v: unknown) =>
  v === undefined ||
  v === null ||
  v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
