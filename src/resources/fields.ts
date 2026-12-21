/** Kinds of value a declared field can hold. */
export type FieldKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'uuid'
  | 'enum'
  | 'choice'
  | 'choices'
  | 'relationship'
  | 'file'
  | 'autoNumber'
  | 'object'
  | 'array'
  | 'unknown';

/** Field kinds that carry no settings beyond their kind. */
export type ScalarFieldKind = 'string' | 'number' | 'boolean' | 'date' | 'datetime' | 'uuid' | 'file' | 'autoNumber' | 'unknown';

/** What every field builder returns: plain data describing one field, with no I/O. */
export interface FieldBase<K extends FieldKind = FieldKind, O extends boolean = boolean> {
  readonly kind: K;
  /** True when the field may be missing or `null`. */
  readonly isOptional: O;
}

/** A field described by its kind alone, e.g. `field.string()`. */
export interface ScalarField<K extends ScalarFieldKind = ScalarFieldKind, O extends boolean = false> extends FieldBase<K, O> {
  /** Marks the field as possibly missing or `null`. */
  optional(): ScalarField<K, true>;
}

/** A string field restricted to fixed values, from `field.enum()`. */
export interface EnumField<V extends string = string, O extends boolean = false> extends FieldBase<'enum', O> {
  readonly values: readonly V[];
  /** Marks the field as possibly missing or `null`. */
  optional(): EnumField<V, true>;
}

/**
 * A Data Fabric single-choice field, from `field.choice()`. Records hold the option's number;
 * `values` maps each option name to it, so code can write `values.Approved` instead of `1`.
 */
export interface ChoiceField<V extends Record<string, number> = Record<string, number>, O extends boolean = false>
  extends FieldBase<'choice', O> {
  readonly values: Readonly<V>;
  /** Marks the field as possibly missing or `null`. */
  optional(): ChoiceField<V, true>;
}

/** A Data Fabric multiple-choice field, from `field.choices()`. Records hold an array of option numbers. */
export interface ChoicesField<V extends Record<string, number> = Record<string, number>, O extends boolean = false>
  extends FieldBase<'choices', O> {
  readonly values: Readonly<V>;
  /** Marks the field as possibly missing or `null`. */
  optional(): ChoicesField<V, true>;
}

/** A Data Fabric relationship field, from `field.relationship()`. Records hold the related record's `Id`. */
export interface RelationshipField<O extends boolean = false> extends FieldBase<'relationship', O> {
  /** Name of the related entity, for readers of the file. */
  readonly entity?: string;
  /** Marks the field as possibly missing or `null`. */
  optional(): RelationshipField<true>;
}

/** A nested object, from `field.object()`. */
export interface ObjectField<S extends FieldShape = FieldShape, O extends boolean = false> extends FieldBase<'object', O> {
  readonly shape: S;
  /** Marks the field as possibly missing or `null`. */
  optional(): ObjectField<S, true>;
}

/** A list, from `field.array()`. */
export interface ArrayField<I extends FieldBase = FieldBase, O extends boolean = false> extends FieldBase<'array', O> {
  readonly item: I;
  /** Marks the field as possibly missing or `null`. */
  optional(): ArrayField<I, true>;
}

/** Field names mapped to field builders, e.g. `{ Amount: field.number(), Note: field.string().optional() }`. */
export type FieldShape = Record<string, FieldBase>;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

/** The value a field holds in data read from or sent to UiPath. */
export type FieldValue<F> =
  F extends FieldBase<'string' | 'date' | 'datetime' | 'uuid' | 'relationship' | 'file'> ? string
  : F extends FieldBase<'number' | 'autoNumber'> ? number
  : F extends FieldBase<'boolean'> ? boolean
  : F extends EnumField<infer V, boolean> ? V
  : F extends ChoiceField<infer V, boolean> ? V[keyof V]
  : F extends ChoicesField<infer V, boolean> ? Array<V[keyof V]>
  : F extends ObjectField<infer S, boolean> ? ShapeValue<S>
  : F extends ArrayField<infer I, boolean> ? Array<FieldValue<I>>
  : unknown;

type RequiredKeys<S> = { [K in keyof S]: S[K] extends FieldBase<FieldKind, true> ? never : K }[keyof S];
type OptionalKeys<S> = Exclude<keyof S, RequiredKeys<S>>;

/**
 * The object a shape describes. A required field is always present; an optional one may be
 * missing or `null`.
 */
export type ShapeValue<S extends FieldShape> = Simplify<
  { [K in RequiredKeys<S>]: FieldValue<S[K]> } & { [K in OptionalKeys<S>]?: FieldValue<S[K]> | null }
>;

type FieldInput<F, D> =
  F extends FieldBase<'date' | 'datetime'> ? D
  : F extends ObjectField<infer S, boolean> ? ShapeInput<S, D>
  : F extends ArrayField<infer I, boolean> ? Array<FieldInput<I, D>>
  : FieldValue<F>;

/**
 * The object a shape describes when sent as input. A required field must be present; an optional one
 * may be left out but is never `null`. A shape with no fields takes only an empty object. `D` is what a
 * date or date-time field takes.
 */
export type ShapeInput<S extends FieldShape, D = string> = [keyof S] extends [never]
  ? Record<string, never>
  : Simplify<{ [K in RequiredKeys<S>]: FieldInput<S[K], D> } & { [K in OptionalKeys<S>]?: FieldInput<S[K], D> }>;

/** The fields of `S` whose kind is not one of `K`. */
export type OmitFieldKinds<S extends FieldShape, K extends FieldKind> = {
  [P in keyof S as S[P] extends FieldBase<K, boolean> ? never : P]: S[P];
};

interface BuiltField extends FieldBase {
  optional(): BuiltField;
}

function build(kind: FieldKind, settings: object, isOptional: boolean): BuiltField {
  return Object.freeze({
    kind,
    isOptional,
    ...settings,
    optional: () => build(kind, settings, true),
  });
}

function scalar<K extends ScalarFieldKind>(kind: K): ScalarField<K> {
  return build(kind, {}, false) as ScalarField<K>;
}

/**
 * Builders for the fields of a typed declaration. Each returns frozen data describing one
 * field and does no I/O. `uip codedapp resources add` writes them from the resource's schema;
 * they can also be written by hand.
 *
 * @example
 * ```typescript
 * import { field, resource } from '@uipath/uipath-typescript/resources';
 *
 * export class ProjectResources {
 *   static readonly invoices = resource.entity({ name: 'Invoices' }).withFields({
 *     Amount: field.number(),
 *     Status: field.choice({ Pending: 0, Approved: 1 }),
 *     Note: field.string().optional(),
 *   });
 * }
 * ```
 */
export const field = {
  /** Text. */
  string: (): ScalarField<'string'> => scalar('string'),
  /** Any number. */
  number: (): ScalarField<'number'> => scalar('number'),
  /** `true` or `false`. */
  boolean: (): ScalarField<'boolean'> => scalar('boolean'),
  /** A date as a `YYYY-MM-DD` string. */
  date: (): ScalarField<'date'> => scalar('date'),
  /** A date and time as an ISO 8601 string. */
  datetime: (): ScalarField<'datetime'> => scalar('datetime'),
  /** A GUID string. */
  uuid: (): ScalarField<'uuid'> => scalar('uuid'),
  /** A Data Fabric file field. Records hold the attachment's id; upload files with `entities.uploadAttachment()`. */
  file: (): ScalarField<'file'> => scalar('file'),
  /** A Data Fabric auto-number field. Data Fabric assigns it, so inserts and updates leave it out. */
  autoNumber: (): ScalarField<'autoNumber'> => scalar('autoNumber'),
  /** A value of unknown shape. */
  unknown: (): ScalarField<'unknown'> => scalar('unknown'),

  /**
   * A string restricted to the given values.
   *
   * @param values - The allowed strings
   */
  enum<V extends string>(...values: V[]): EnumField<V> {
    return build('enum', { values: Object.freeze([...values]) }, false) as EnumField<V>;
  },

  /**
   * A Data Fabric single-choice field.
   *
   * @param values - Each option name mapped to its number, e.g. `{ Low: 0, High: 1 }`
   */
  choice<V extends Record<string, N>, N extends number>(values: V): ChoiceField<V> {
    return build('choice', { values: Object.freeze({ ...values }) }, false) as ChoiceField<V>;
  },

  /**
   * A Data Fabric multiple-choice field.
   *
   * @param values - Each option name mapped to its number, e.g. `{ Urgent: 0, Vip: 1 }`
   */
  choices<V extends Record<string, N>, N extends number>(values: V): ChoicesField<V> {
    return build('choices', { values: Object.freeze({ ...values }) }, false) as ChoicesField<V>;
  },

  /**
   * A Data Fabric relationship field.
   *
   * @param entity - Name of the related entity
   */
  relationship(entity?: string): RelationshipField {
    return build('relationship', entity === undefined ? {} : { entity }, false) as RelationshipField;
  },

  /**
   * A nested object.
   *
   * @param shape - The object's fields
   */
  object<S extends FieldShape>(shape: S): ObjectField<S> {
    return build('object', { shape: Object.freeze({ ...shape }) }, false) as ObjectField<S>;
  },

  /**
   * A list whose items all have the given field's type.
   *
   * @param item - The type of each item
   */
  array<I extends FieldBase>(item: I): ArrayField<I> {
    return build('array', { item }, false) as ArrayField<I>;
  },
} as const;
