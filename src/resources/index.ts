/**
 * Resource Declarations Module
 *
 * Declare the Solution resources a coded project uses in a `uipath_resources.ts` at the
 * project root and pass the typed handles to the SDK. The `uip` CLI derives
 * `bindings_v2.json` from that file, so a resource is declared exactly once.
 * Keep declarations literal — the CLI reads the file as text, not by running it.
 *
 * @example
 * ```typescript
 * // uipath_resources.ts
 * import { resource } from '@uipath/uipath-typescript/resources';
 *
 * export class ProjectResources {
 *   static readonly invoiceThreshold =
 *     resource.asset({ name: 'InvoiceThreshold', folderPath: 'Finance/Shared', type: 'integer' });
 *   static readonly invoices = resource.bucket({ name: 'Invoices', folderPath: 'Finance/Shared' });
 *   static readonly review = resource.queue({ name: 'InvoiceReview' });   // no folder: the project's own
 *   static readonly nightly = resource.process({ name: 'Nightly Sync', folderPath: 'Finance/Shared' });
 *   static readonly customers = resource.entity({ name: 'Customers' });
 *   static readonly financeSlack =
 *     resource.connection({ id: '3121165f-ce9b-4503-8c10-289ae6b21bd8', connector: 'uipath-slack', name: 'Finance Slack' });
 * }
 *
 * // anywhere in the project
 * import { Assets } from '@uipath/uipath-typescript/assets';
 * import { Connections } from '@uipath/uipath-typescript/connections';
 *
 * const assets = new Assets(sdk);
 * const threshold = await assets.getByName(ProjectResources.invoiceThreshold);
 * ProjectResources.invoiceThreshold.value; // { name, folderPath } after overrides, no network
 *
 * const slack = await new Connections(sdk).getById(ProjectResources.financeSlack);
 * ProjectResources.financeSlack.value; // { id, folderKey? } after overrides, no network
 * ```
 *
 * @module
 */
import { ValidationError } from '@/core/errors';
import type { EntityRecord } from '@/models/data-fabric/entities.types';
import type { AssetNewValue } from '@/models/orchestrator/assets.types';
import type { QueueItem, QueueItemValue } from '@/models/orchestrator/queues.types';
import { resolveConnection } from '@/utils/overrides/handles';
import { resolveOverride } from '@/utils/overrides/resolve-override';
import { isCurrentFolderPath } from '@/utils/folder/folder-headers';
import type { FieldBase, FieldShape, OmitFieldKinds, ShapeInput, ShapeValue } from './fields';

export * from './fields';

/** Kinds a project can declare. Each is the lowercase `resource` string written into `bindings_v2.json`. */
export type ResourceKind = 'asset' | 'bucket' | 'queue' | 'process' | 'entity' | 'connection';

/** Kinds a declaration identifies by name. A connection is identified by its id instead. */
export type NamedResourceKind = Exclude<ResourceKind, 'connection'>;

/** Value types an Orchestrator asset can hold; becomes the binding's `SubType`. */
export type AssetType = 'text' | 'integer' | 'bool' | 'credential' | 'secret' | 'json';

/** Storage providers a bucket can use; becomes the binding's `SubType`. */
export type BucketType = 'orchestrator' | 'amazon' | 'azure';

/** The name and folder an SDK call actually targets once runtime overrides are applied. */
export interface ResolvedResource {
  name: string;
  /** Omitted when the resource lives in the folder the code runs in: declared without a folder, or overridden to `''` or `'.'`. */
  folderPath?: string;
}

/**
 * Handle for a declared resource. Creating one does no I/O and reads no overrides,
 * so declaring handles at module level is safe even where overrides change per request.
 */
export interface ResourceHandle<K extends NamedResourceKind> {
  readonly kind: K;
  readonly name: string;
  /**
   * Resolved name and folder after runtime overrides — the same lookup every SDK
   * method performs, so code outside the SDK sees exactly what a call would use.
   * Synchronous; never fetches the resource.
   */
  readonly value: ResolvedResource;
}

/** Handle for a resource identified by name within an Orchestrator folder. */
export interface FolderScopedResource<K extends NamedResourceKind> extends ResourceHandle<K> {
  /** Folder the resource was declared in. Omitted: the project's own folder. */
  readonly folderPath?: string;
}

/** Common declaration shape for folder-scoped resources. */
export interface FolderScopedDeclaration {
  name: string;
  folderPath?: string;
}

/** Declaration accepted by {@link resource.asset}. */
export interface AssetDeclaration<T extends AssetType = AssetType> extends FolderScopedDeclaration {
  type?: T;
}

/** Handle returned by {@link resource.asset}; accepted by `assets.getByName()`. */
export interface AssetResource<T extends AssetType = AssetType> extends FolderScopedResource<'asset'> {
  readonly type?: T;
}

/** Declaration accepted by {@link resource.bucket}. */
export interface BucketDeclaration<T extends BucketType = BucketType> extends FolderScopedDeclaration {
  type?: T;
}

/** Handle returned by {@link resource.bucket}; accepted by `buckets.getByName()`. */
export interface BucketResource<T extends BucketType = BucketType> extends FolderScopedResource<'bucket'> {
  readonly type?: T;
}

/** Declaration accepted by {@link resource.queue}. */
export interface QueueDeclaration extends FolderScopedDeclaration {}

/** Handle returned by {@link resource.queue}; accepted by `queues.getByName()`. */
export interface QueueResource extends FolderScopedResource<'queue'> {}

/** Declaration accepted by {@link resource.process}. `type` is the process kind (e.g. `process`, `agent`, `function`). */
export interface ProcessDeclaration extends FolderScopedDeclaration {
  type?: string;
}

/** Handle returned by {@link resource.process}; accepted by `processes.getByName()`. */
export interface ProcessResource extends FolderScopedResource<'process'> {
  readonly type?: string;
}

/** Declaration accepted by {@link resource.entity}. Data Fabric entities are not folder-scoped. */
export interface EntityDeclaration {
  name: string;
}

/** Handle returned by {@link resource.entity}; accepted by `entities.getByName()`. */
export interface EntityResource extends ResourceHandle<'entity'> {}

/** Declaration accepted by {@link resource.connection}. */
export interface ConnectionDeclaration<C extends string = string> {
  /** Connection GUID, the binding's key. Admins remap it to another connection at deployment. */
  id: string;
  /** Key of the connector the connection belongs to, e.g. `uipath-slack`. */
  connector: C;
  /** Display label for readers of the file; never used to look the connection up. */
  name?: string;
}

/** The connection an SDK call actually targets once runtime overrides are applied. */
export interface ResolvedConnection {
  id: string;
  /** Folder of the connection an override points to. Omitted when no override names one. */
  folderKey?: string;
}

/**
 * Handle returned by {@link resource.connection}; accepted wherever a connection id is,
 * e.g. `connections.getById()`, `execute()` and the `elements.getInstance*()` methods.
 */
export interface ConnectionResource<C extends string = string> {
  readonly kind: 'connection';
  readonly id: string;
  readonly connector: C;
  readonly name?: string;
  /**
   * Resolved connection id and folder after runtime overrides — the same lookup every
   * SDK method performs. Synchronous; never fetches the connection.
   */
  readonly value: ResolvedConnection;
}

/** Field kinds a queue item's specific data can hold: Orchestrator stores it as a flat map of simple values. */
export type QueueItemFieldKind = 'string' | 'number' | 'boolean' | 'date' | 'datetime' | 'uuid' | 'enum';

/** Shape of a queue item's specific data. */
export type QueueItemShape = Record<string, FieldBase<QueueItemFieldKind>>;

/** An entity handle that also describes the entity's fields, from {@link DeclaredEntityResource.withFields}. */
export interface TypedEntityResource<S extends FieldShape = FieldShape> extends EntityResource {
  readonly fields: S;
}

/** Handle returned by {@link resource.entity}. */
export interface DeclaredEntityResource extends EntityResource {
  /**
   * Describes the entity's fields, so the Entities service types its records. Returns a new handle;
   * the name, overrides and bindings are unchanged.
   *
   * @param fields - Each field name mapped to a `field` builder
   */
  withFields<S extends FieldShape>(fields: S): TypedEntityResource<S>;
}

/** Input and output arguments of a typed process handle. */
export interface ProcessArguments<I extends FieldShape = FieldShape, O extends FieldShape = FieldShape> {
  readonly input: I;
  readonly output: O;
}

/** A process handle that also describes its arguments, from {@link DeclaredProcessResource.withArguments}. */
export interface TypedProcessResource<I extends FieldShape = FieldShape, O extends FieldShape = FieldShape> extends ProcessResource {
  readonly arguments: ProcessArguments<I, O>;
}

/** Handle returned by {@link resource.process}. */
export interface DeclaredProcessResource extends ProcessResource {
  /**
   * Describes the process's input and output arguments, so `processes.start()` types its input.
   * Returns a new handle; the name, folder, overrides and bindings are unchanged.
   *
   * @param args - Input and output argument shapes; an omitted one means no arguments
   */
  withArguments<I extends FieldShape = EmptyShape, O extends FieldShape = EmptyShape>(
    args: { input?: I; output?: O },
  ): TypedProcessResource<I, O>;
}

/** Specific and output data of a typed queue handle. */
export interface QueueItemData<D extends QueueItemShape = QueueItemShape, O extends FieldShape = FieldShape> {
  readonly specificData: D;
  readonly outputData: O;
}

/** A queue handle that also describes its items' data, from {@link DeclaredQueueResource.withItemData}. */
export interface TypedQueueResource<D extends QueueItemShape = QueueItemShape, O extends FieldShape = FieldShape> extends QueueResource {
  readonly itemData: QueueItemData<D, O>;
}

/** Handle returned by {@link resource.queue}. */
export interface DeclaredQueueResource extends QueueResource {
  /**
   * Describes the queue's item data, so the Queues service types inserted and acquired items.
   * Returns a new handle; the name, folder, overrides and bindings are unchanged.
   *
   * @param data - Specific and output data shapes; an omitted one means no fields
   */
  withItemData<D extends QueueItemShape = EmptyShape, O extends FieldShape = EmptyShape>(
    data: { specificData?: D; outputData?: O },
  ): TypedQueueResource<D, O>;
}

/** A shape with no fields. */
export type EmptyShape = Record<never, never>;

/** Fields Data Fabric adds to every record. */
export interface EntitySystemFields {
  Id: string;
  CreatedBy: string;
  CreateTime: string;
  UpdatedBy?: string | null;
  UpdateTime?: string | null;
  RecordOwner?: string | null;
}

type EntityWritableShape<S extends FieldShape> = OmitFieldKinds<S, 'autoNumber' | 'file'>;

/** A record of the entity `H` describes; {@link EntityRecord} for any other handle or ref. */
export type EntityRecordOf<H> = H extends TypedEntityResource<infer S> ? EntitySystemFields & ShapeValue<S> : EntityRecord;

/** Data an insert into `H` takes: every field except auto-number and file fields. */
export type EntityInsertOf<H> = H extends TypedEntityResource<infer S> ? ShapeValue<EntityWritableShape<S>> : Record<string, any>;

/** Data an update of one `H` record takes: any of the insertable fields. */
export type EntityUpdateOf<H> = H extends TypedEntityResource<infer S> ? Partial<ShapeValue<EntityWritableShape<S>>> : Record<string, any>;

/** One item of a batch update of `H` records: the record's `Id` plus the fields to change. */
export type EntityBatchUpdateOf<H> = H extends TypedEntityResource<infer S>
  ? Partial<ShapeValue<EntityWritableShape<S>>> & { Id: string }
  : EntityRecord;

type EntityChildRecords = Record<string, unknown> | readonly Record<string, unknown>[];

/**
 * Data an upsert into `H` takes: the insertable fields, typed, plus child records nested under their
 * entity name. `D` is the data passed: a key that is not an insertable field must hold child records.
 */
export type EntityUpsertOf<H, D = unknown> = H extends TypedEntityResource<infer S>
  ? Partial<ShapeValue<EntityWritableShape<S>>> & { Id?: string } & {
      [K in Exclude<keyof D, keyof EntityWritableShape<S> | 'Id'>]: K extends keyof S ? never : EntityChildRecords;
    }
  : Record<string, any>;

/** Field names a query on `H` can filter and sort by. Dotted names reach joined entities. */
export type EntityFieldNameOf<H> = H extends TypedEntityResource<infer S>
  ? (keyof S & string) | keyof EntitySystemFields | `${string}.${string}`
  : string;

type OptionType<T, K extends string> = K extends keyof T ? T[K] : undefined;

type KeepsEntityShape<T> = [OptionType<T, 'selectedFields' | 'aggregates' | 'groupBy' | 'joins'>] extends [undefined]
  ? [OptionType<T, 'expansionLevel'>] extends [0 | undefined] ? true : false
  : false;

/**
 * A row a read of `H` with options `T` returns: a typed record when `T` keeps rows in the entity's
 * shape, otherwise {@link EntityRecord}. Selected fields, aggregates, joins and an `expansionLevel`
 * above 0 change the row, and so does an options type that allows any of them.
 */
export type EntityRowOf<H, T> = H extends TypedEntityResource
  ? KeepsEntityShape<T> extends true ? EntityRecordOf<H> : EntityRecord
  : EntityRecord;

/** Input arguments of the process `H` describes. */
export type ProcessInputOf<H> = H extends TypedProcessResource<infer I, FieldShape> ? ShapeInput<I> : Record<string, unknown>;

/** Output arguments of the process `H` describes. */
export type ProcessOutputOf<H> = H extends TypedProcessResource<FieldShape, infer O> ? ShapeValue<O> : Record<string, unknown>;

/** Specific data an insert into the queue `H` describes takes. A date or date-time field also takes a `Date`. */
export type QueueSpecificDataOf<H> = H extends TypedQueueResource<infer D, FieldShape> ? ShapeInput<D, string | Date> : Record<string, QueueItemValue>;

/** Output data of an item in the queue `H` describes. */
export type QueueOutputDataOf<H> = H extends TypedQueueResource<QueueItemShape, infer O>
  ? [keyof O] extends [never] ? Record<string, never> : ShapeValue<O>
  : Record<string, unknown>;

/** An item of the queue `H` describes; {@link QueueItem} for any other handle or ref. */
export type QueueItemOf<H> = H extends TypedQueueResource<infer D, infer O>
  ? Omit<QueueItem, 'specificData' | 'outputData'> & { specificData: ShapeValue<D> | null; outputData: ShapeValue<O> | null }
  : QueueItem;

interface AssetTypeValues {
  text: string;
  integer: number;
  bool: boolean;
  credential: never;
  secret: never;
  json: never;
}

/** Value `assets.updateValue()` takes for `H`: by the asset's declared type, or any supported value without one. */
export type AssetValueOf<H> = H extends AssetResource<infer T> ? AssetTypeValues[T] : AssetNewValue;

function requireValue(kind: ResourceKind, field: string, value: string): void {
  if (!value) {
    throw new ValidationError({ message: `resource.${kind}(): \`${field}\` must be a non-empty string.` });
  }
}

function requireName(kind: NamedResourceKind, name: string): void {
  requireValue(kind, 'name', name);
}

function resolve(kind: NamedResourceKind, name: string, folderPath?: string): ResolvedResource {
  const override = resolveOverride(kind, name, folderPath);
  const resolvedFolder = override?.folderPath ?? folderPath;
  return {
    name: override?.name ?? name,
    ...(resolvedFolder !== undefined && !isCurrentFolderPath(resolvedFolder) && { folderPath: resolvedFolder }),
  };
}

// The getter is redefined on every handle: spreading a handle would read `value` once and freeze the result.
// Chain methods are non-enumerable so a handle's own keys stay its declaration.
function buildHandle<K extends NamedResourceKind, E extends object, M extends object = Record<never, never>>(
  kind: K,
  name: string,
  folderPath: string | undefined,
  extra: E,
  methods?: M,
) {
  const handle = {
    kind,
    name,
    ...(folderPath !== undefined && { folderPath }),
    ...extra,
    get value(): ResolvedResource {
      return resolve(kind, name, folderPath);
    },
  };
  for (const [key, method] of Object.entries(methods ?? {})) {
    Object.defineProperty(handle, key, { value: method, enumerable: false });
  }
  return Object.freeze(handle) as Readonly<typeof handle & M>;
}

function folderScoped<K extends NamedResourceKind, T>(
  kind: K,
  declaration: FolderScopedDeclaration & { type?: T },
): FolderScopedResource<K> & { readonly type?: T } {
  const { name, folderPath, type } = declaration;
  requireName(kind, name);
  return buildHandle(kind, name, folderPath, type !== undefined ? { type } : {});
}

/**
 * Factories for resource handles. They hang off one object so that no export
 * shadows Node's global `process`.
 */
export const resource = {
  /**
   * Declares an Orchestrator asset the project uses.
   *
   * @param declaration - Asset name, optional folder path and optional value type
   * @returns Frozen {@link AssetResource} handle to pass to the Assets service
   * @throws ValidationError when `name` is empty
   */
  asset<T extends AssetType = AssetType>(declaration: AssetDeclaration<T>): AssetResource<T> {
    return folderScoped('asset', declaration);
  },

  /**
   * Declares an Orchestrator storage bucket the project uses.
   *
   * @param declaration - Bucket name, optional folder path and optional storage provider
   * @returns Frozen {@link BucketResource} handle to pass to the Buckets service
   * @throws ValidationError when `name` is empty
   */
  bucket<T extends BucketType = BucketType>(declaration: BucketDeclaration<T>): BucketResource<T> {
    return folderScoped('bucket', declaration);
  },

  /**
   * Declares an Orchestrator queue the project uses.
   *
   * @param declaration - Queue name and optional folder path
   * @returns Frozen {@link DeclaredQueueResource} handle to pass to the Queues service; chain `withItemData()` to type its items
   * @throws ValidationError when `name` is empty
   */
  queue(declaration: QueueDeclaration): DeclaredQueueResource {
    const { name, folderPath } = declaration;
    requireName('queue', name);
    return buildHandle('queue', name, folderPath, {}, {
      withItemData<D extends QueueItemShape = EmptyShape, O extends FieldShape = EmptyShape>(
        data: { specificData?: D; outputData?: O },
      ): TypedQueueResource<D, O> {
        const itemData = Object.freeze({
          specificData: Object.freeze({ ...data.specificData }) as D,
          outputData: Object.freeze({ ...data.outputData }) as O,
        });
        return buildHandle('queue', name, folderPath, { itemData });
      },
    });
  },

  /**
   * Declares an Orchestrator process the project uses.
   *
   * @param declaration - Process name, optional folder path and optional process kind
   * @returns Frozen {@link DeclaredProcessResource} handle to pass to the Processes service; chain `withArguments()` to type its arguments
   * @throws ValidationError when `name` is empty
   */
  process(declaration: ProcessDeclaration): DeclaredProcessResource {
    const { name, folderPath, type } = declaration;
    requireName('process', name);
    const typeField = type !== undefined ? { type } : {};
    return buildHandle('process', name, folderPath, typeField, {
      withArguments<I extends FieldShape = EmptyShape, O extends FieldShape = EmptyShape>(
        args: { input?: I; output?: O },
      ): TypedProcessResource<I, O> {
        const processArguments = Object.freeze({
          input: Object.freeze({ ...args.input }) as I,
          output: Object.freeze({ ...args.output }) as O,
        });
        return buildHandle('process', name, folderPath, { ...typeField, arguments: processArguments });
      },
    });
  },

  /**
   * Declares a Data Fabric entity the project uses.
   *
   * @param declaration - Entity name
   * @returns Frozen {@link DeclaredEntityResource} handle to pass to the Entities service; chain `withFields()` to type its records
   * @throws ValidationError when `name` is empty
   */
  entity(declaration: EntityDeclaration): DeclaredEntityResource {
    const { name } = declaration;
    requireName('entity', name);
    return buildHandle('entity', name, undefined, {}, {
      withFields<S extends FieldShape>(fields: S): TypedEntityResource<S> {
        return buildHandle('entity', name, undefined, { fields: Object.freeze({ ...fields }) });
      },
    });
  },

  /**
   * Declares an Integration Service connection the project uses. A connection is
   * identified by its id, not its name: the binding is keyed by the id, and admins
   * remap that id to another connection at deployment.
   *
   * @param declaration - Connection id, connector key and optional display name
   * @returns Frozen {@link ConnectionResource} handle to pass to the Connections, Elements and execute APIs
   * @throws ValidationError when `id` or `connector` is empty
   */
  connection<C extends string>(declaration: ConnectionDeclaration<C>): ConnectionResource<C> {
    const { id, connector, name } = declaration;
    requireValue('connection', 'id', id);
    requireValue('connection', 'connector', connector);
    return Object.freeze({
      kind: 'connection' as const,
      id,
      connector,
      ...(name !== undefined && { name }),
      get value(): ResolvedConnection {
        return resolveConnection(id);
      },
    });
  },
} as const;

/** True when `value` is a handle of the given kind produced by {@link resource}. */
export function isResourceHandle<K extends NamedResourceKind>(value: unknown, kind: K): value is ResourceHandle<K> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === kind &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

/** True when `value` was produced by {@link resource.asset}. */
export const isAssetResource = (value: unknown): value is AssetResource => isResourceHandle(value, 'asset');
/** True when `value` was produced by {@link resource.bucket}. */
export const isBucketResource = (value: unknown): value is BucketResource => isResourceHandle(value, 'bucket');
/** True when `value` was produced by {@link resource.queue}. */
export const isQueueResource = (value: unknown): value is QueueResource => isResourceHandle(value, 'queue');
/** True when `value` was produced by {@link resource.process}. */
export const isProcessResource = (value: unknown): value is ProcessResource => isResourceHandle(value, 'process');
/** True when `value` was produced by {@link resource.entity}. */
export const isEntityResource = (value: unknown): value is EntityResource => isResourceHandle(value, 'entity');
/** True when `value` was produced by {@link resource.connection}. */
export const isConnectionResource = (value: unknown): value is ConnectionResource =>
  typeof value === 'object' &&
  value !== null &&
  (value as { kind?: unknown }).kind === 'connection' &&
  typeof (value as { id?: unknown }).id === 'string';
