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

// ---- Validation Station: corrected fields and their Validator Notes ----

interface ExtractedField {
  FieldId?: string | null;
  Values?: { Value?: string | null }[] | null;
  ValidatorNotes?: string | null;
}

interface ExtractedDocument {
  ResultsDocument?: { Fields?: ExtractedField[] | null } | null;
}

const valueOf = (field: ExtractedField | undefined) =>
  (field?.Values ?? []).map((v) => v.Value ?? '').join(', ');

const fieldsById = (result: ExtractedDocument | null | undefined) =>
  new Map((result?.ResultsDocument?.Fields ?? []).map((f) => [f.FieldId ?? '', f]));

// Fields whose value changed from `predicted` to `current`, tagged with the Validator Notes
// option picked on that field in `withNotes`.
export function correctedFields(
  predicted: ExtractedDocument | null | undefined,
  current: ExtractedDocument | null | undefined,
  withNotes: ExtractedDocument | null | undefined,
  notesToTags: (notes: string) => string[],
): Record<string, FieldReasoning> {
  // Without the prediction there is nothing to compare against, so no field counts as corrected.
  if (!predicted) return {};
  const before = fieldsById(predicted);
  const notes = fieldsById(withNotes);
  const changed = [...fieldsById(current)].filter(([id, field]) => valueOf(before.get(id)) !== valueOf(field));
  return Object.fromEntries(
    changed.map(([id, field]) => [
      id,
      {
        proposed: valueOf(before.get(id)),
        final: valueOf(field),
        tags: notesToTags(notes.get(id)?.ValidatorNotes ?? ''),
      },
    ]),
  );
}
