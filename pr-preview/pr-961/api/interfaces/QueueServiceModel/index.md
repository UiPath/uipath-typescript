Service for managing UiPath Queues

Queues are a fundamental component of UiPath automation that enable distributed and scalable processing of work items. [UiPath Queues Guide](https://docs.uipath.com/orchestrator/automation-cloud/latest/user-guide/about-queues-and-transactions)

### Usage

```
import { Queues } from '@uipath/uipath-typescript/queues';

const queues = new Queues(sdk);
const allQueues = await queues.getAll();
```

## Methods

### completeTransaction()

> **completeTransaction**(`itemId`: `number`, `outcome`: `QueueTransactionOutcome`, `options?`: `QueueCompleteTransactionOptions`): `Promise`\<`void`>

Completes a transaction: reports the processing outcome of a queue item

Marks the item `Successful` or `Failed`, and can persist output data alongside the result. On failure, `processingError` is optional — without it the item is marked `Failed` with no error details; the error `type` decides retry behavior (an `ApplicationException` failure is retried per the queue's retry settings, a `BusinessException` is not).

Applies to items with an active transaction. Changing the outcome of an item that already reached a terminal status is rejected.

Folder scoping works like the other methods: `folderId` / `folderKey` / `folderPath`, else the SDK's configured folder. When the item came from `startTransaction`, pass `{ folderId: item.folderId }` — that's the resolved folder the item lives in after any override redirect, so no re-derivation is needed at the call site.

#### Parameters

- `itemId`: `number` — Queue item ID of the transaction to complete
- `outcome`: `QueueTransactionOutcome` — The caller's verdict on its own processing of the item; Orchestrator records it as-is
- `options?`: `QueueCompleteTransactionOptions` — Completion details (output data, failure details, new defer/due dates) and folder scoping (`folderId` / `folderKey` / `folderPath`)

#### Returns

`Promise`\<`void`>

Promise that resolves once the outcome is recorded

#### Example

```
import { QueueTransactionOutcome, QueueExceptionType } from '@uipath/uipath-typescript/queues';

// Report success with output data
await queues.completeTransaction(<itemId>, QueueTransactionOutcome.Successful, {
  folderId: <folderId>,
  outputData: { paymentId: 'P-778' }
});

// Report a business failure (not retried) — folder scoping also
// accepts a folder key or path
await queues.completeTransaction(<itemId>, QueueTransactionOutcome.Failed, {
  folderKey: '<folderKey>',
  processingError: {
    reason: 'Vendor not found',
    type: QueueExceptionType.BusinessException
  }
});
```

### getAll()

> **getAll**\<`T`>(`options?`: `T`): `Promise`\<`T` *extends* `HasPaginationOptions`\<`T`> ? `PaginatedResponse`\<`QueueGetWithMethodsResponse`> : `NonPaginatedResponse`\<`QueueGetWithMethodsResponse`>>

Gets all queues with the operational methods attached, with optional filtering and folder scoping

#### Type Parameters

- `T` *extends* `QueueGetAllOptions` = `QueueGetAllOptions`

#### Parameters

- `options?`: `T` — Query options including folder scoping (`folderId` / `folderKey` / `folderPath`) and pagination options; without folder scoping, queues across all folders are returned

#### Returns

`Promise`\<`T` *extends* `HasPaginationOptions`\<`T`> ? `PaginatedResponse`\<`QueueGetWithMethodsResponse`> : `NonPaginatedResponse`\<`QueueGetWithMethodsResponse`>>

Promise resolving to either a [QueueGetWithMethodsResponse](../../type-aliases/QueueGetWithMethodsResponse/) array (`NonPaginatedResponse`) or a `PaginatedResponse<QueueGetWithMethodsResponse>` when pagination options are used. Each queue has methods attached for operating on its items.

#### Example

```
// Standard array return
const allQueues = await queues.getAll();

// Get queues within a specific folder — also accepts folderKey / folderPath
const folderQueues = await queues.getAll({
  folderId: <folderId>
});

// Get queues with filtering
const filteredQueues = await queues.getAll({
  filter: "name eq 'MyQueue'"
});

// First page with pagination
const page1 = await queues.getAll({ pageSize: 10 });

// Navigate using cursor
if (page1.hasNextPage) {
  const page2 = await queues.getAll({ cursor: page1.nextCursor });
}

// Operate on a result directly via the attached methods
const item = await page1.items[0].insertItem({ invoiceId: 'INV-1001' });
```

### getAllItems()

> **getAllItems**\<`T`>(`queueId`: `number`, `options?`: `T`): `Promise`\<`T` *extends* `HasPaginationOptions`\<`T`> ? `PaginatedResponse`\<`QueueItem`> : `NonPaginatedResponse`\<`QueueItem`>>

Gets the items of a queue with optional filtering and pagination

Returns the queue's work items including their status, business payload (`specificData`), output, timing fields, and failure details.

#### Type Parameters

- `T` *extends* `QueueGetAllItemsOptions` = `QueueGetAllItemsOptions`

#### Parameters

- `queueId`: `number` — Queue ID
- `options?`: `T` — Query options including filtering, pagination, and folder scoping (`folderId` / `folderKey` / `folderPath`)

#### Returns

`Promise`\<`T` *extends* `HasPaginationOptions`\<`T`> ? `PaginatedResponse`\<`QueueItem`> : `NonPaginatedResponse`\<`QueueItem`>>

Promise resolving to either a [QueueItem](../QueueItem/) array (`NonPaginatedResponse`) or a `PaginatedResponse<QueueItem>` when pagination options are used.

#### Examples

```
const items = await queues.getAllItems(<queueId>, { folderId: <folderId> });

// Failed items only, newest first — folder scoping also accepts a
// folder key or path
const failed = await queues.getAllItems(<queueId>, {
  folderPath: 'Shared/Finance',
  filter: "status eq 'Failed'",
  orderby: 'id desc',
  pageSize: 25
});
```

```
// Or operate on a queue returned by getAll / getById
const queue = await queues.getById(<queueId>, { folderId: <folderId> });
const items = await queue.getAllItems();
```

### getById()

#### Call Signature

> **getById**(`id`: `number`, `options?`: `QueueGetByIdScopedOptions`): `Promise`\<`QueueGetWithMethodsResponse`>

Gets a single queue by ID with the operational methods attached

##### Parameters

| Parameter  | Type                        | Description                                                                |
| ---------- | --------------------------- | -------------------------------------------------------------------------- |
| `id`       | `number`                    | Queue ID                                                                   |
| `options?` | `QueueGetByIdScopedOptions` | Folder scoping (`folderId` / `folderKey` / `folderPath`) and query options |

##### Returns

`Promise`\<`QueueGetWithMethodsResponse`>

Promise resolving to a [QueueGetWithMethodsResponse](../../type-aliases/QueueGetWithMethodsResponse/) — the queue definition with methods attached for operating on its items

##### Example

```
// Get queue by ID
const queue = await queues.getById(<queueId>, { folderId: <folderId> });

// Folder scoping also accepts a folder key or path
const byPath = await queues.getById(<queueId>, { folderPath: 'Shared/Finance' });

// Operate on the queue directly via the attached methods
const items = await queue.getAllItems();
const item = await queue.insertItem({
  invoiceId: 'INV-1001',
  amount: 1520
});
```

#### Call Signature

> **getById**(`id`: `number`, `folderId`: `number`, `options?`: `QueueGetByIdOptions`): `Promise`\<`QueueGetResponse`>

Gets a single queue by ID — positional `folderId` form.

##### Parameters

| Parameter  | Type                  | Description            |
| ---------- | --------------------- | ---------------------- |
| `id`       | `number`              | Queue ID               |
| `folderId` | `number`              | Required folder ID     |
| `options?` | `QueueGetByIdOptions` | Optional query options |

##### Returns

`Promise`\<`QueueGetResponse`>

Promise resolving to a [QueueGetResponse](../QueueGetResponse/) — the queue definition

##### Deprecated

Use the options-object form: `getById(id, { folderId })` — it also supports `folderKey` / `folderPath` and returns the queue with the operational methods attached. This form keeps returning plain queue data.

##### Example

```
const queue = await queues.getById(<queueId>, <folderId>);
```

### getByKey()

> **getByKey**(`key`: `string`, `options?`: `QueueGetByKeyOptions`): `Promise`\<`QueueGetWithMethodsResponse`>

Gets a single queue by key (the queue's GUID identifier)

#### Parameters

- `key`: `string` — Queue key (GUID)
- `options?`: `QueueGetByKeyOptions` — Folder scoping (`folderId` / `folderKey` / `folderPath`) and query options

#### Returns

`Promise`\<`QueueGetWithMethodsResponse`>

Promise resolving to a [QueueGetWithMethodsResponse](../../type-aliases/QueueGetWithMethodsResponse/) — the queue definition with methods attached for operating on its items

#### Example

```
const queue = await queues.getByKey('<queueKey>', { folderId: <folderId> });
```

### getByName()

#### Call Signature

> **getByName**(`name`: `string`, `options?`: `QueueGetByNameOptions`): `Promise`\<`QueueGetWithMethodsResponse`>

Gets a single queue by name

##### Parameters

| Parameter  | Type                    | Description                                                                |
| ---------- | ----------------------- | -------------------------------------------------------------------------- |
| `name`     | `string`                | Queue name (exact match)                                                   |
| `options?` | `QueueGetByNameOptions` | Folder scoping (`folderId` / `folderKey` / `folderPath`) and query options |

##### Returns

`Promise`\<`QueueGetWithMethodsResponse`>

Promise resolving to a [QueueGetWithMethodsResponse](../../type-aliases/QueueGetWithMethodsResponse/) — the queue definition with methods attached for operating on its items

##### Example

```
const queue = await queues.getByName('<queueName>', { folderId: <folderId> });

// Folder scoping also accepts a folder key or path
const byKey = await queues.getByName('<queueName>', { folderKey: '<folderKey>' });
```

#### Call Signature

> **getByName**\<`D`, `O`>(`queue`: `TypedQueueResource`\<`D`, `O`>, `options?`: `QueueGetByNameOptions`): `Promise`\<`TypedQueueGetResponse`\<`TypedQueueResource`\<`D`, `O`>>>

Retrieves a single queue declared with `withItemData()` in `uipath_resources.ts`. The returned queue's bound methods type item data by the declaration.

##### Type Parameters

| Type Parameter                 |
| ------------------------------ |
| `D` *extends* `QueueItemShape` |
| `O` *extends* `FieldShape`     |

##### Parameters

| Parameter  | Type                            | Description                                                                                      |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `queue`    | `TypedQueueResource`\<`D`, `O`> | Handle created with `resource.queue().withItemData()` from `@uipath/uipath-typescript/resources` |
| `options?` | `QueueGetByNameOptions`         | Optional folder override and query parameters                                                    |

##### Returns

`Promise`\<`TypedQueueGetResponse`\<`TypedQueueResource`\<`D`, `O`>>>

Promise resolving to a single [TypedQueueGetResponse](../../type-aliases/TypedQueueGetResponse/)

##### Example

```
import { ProjectResources } from './uipath_resources';

const review = await queues.getByName(ProjectResources.review);
await review.insertItem({ InvoiceId: 'INV-1001', Amount: 1520 }); // checked against the declaration
```

#### Call Signature

> **getByName**(`queue`: `QueueResource`, `options?`: `QueueGetByNameOptions`): `Promise`\<`QueueGetWithMethodsResponse`>

Retrieves a single queue declared in `uipath_resources.ts`.

The handle's `folderPath` scopes the lookup. A folder option passed explicitly (`folderId` / `folderKey` / `folderPath`) takes precedence over the handle.

##### Parameters

| Parameter  | Type                    | Description                                                                       |
| ---------- | ----------------------- | --------------------------------------------------------------------------------- |
| `queue`    | `QueueResource`         | Handle created with `resource.queue()` from `@uipath/uipath-typescript/resources` |
| `options?` | `QueueGetByNameOptions` | Optional folder override and query parameters                                     |

##### Returns

`Promise`\<`QueueGetWithMethodsResponse`>

Promise resolving to a single [QueueGetWithMethodsResponse](../../type-aliases/QueueGetWithMethodsResponse/)

##### Example

```
// uipath_resources.ts
import { resource } from '@uipath/uipath-typescript/resources';

export class ProjectResources {
  static readonly queue = resource.queue({ name: 'InvoiceReview', folderPath: 'Finance/Shared' });
}

// anywhere in the project
await queues.getByName(ProjectResources.queue);
```

### insertItemByName()

> **insertItemByName**\<`Q`>(`queue`: `Q`, `specificData`: `QueueSpecificDataOf`\<`Q`>, `options?`: `QueueInsertItemOptions`): `Promise`\<`QueueItemOf`\<`Q`>>

Inserts a new item into a queue by queue name

Returns the created queue item including its id, status, and the stored payload. Payload keys keep their original casing — the SDK performs no case conversion on them, while method options and response fields still use the SDK's usual camelCase; `Date` values in the payload are serialized to ISO-8601 strings.

The payload must be flat — values are simple scalars (see [QueueItemValue](../../type-aliases/QueueItemValue/)); nested objects and arrays are rejected.

The returned item's `folderId` reflects the folder the SDK actually targeted — after any runtime resource-override redirect on `folderPath`. Pass `{ folderId: item.folderId }` to follow-up calls on the same queue (e.g. `getAllItems`, `startTransaction`) so they scope to the same folder without the caller having to re-derive it. A freshly inserted item has no transaction yet, so `completeTransaction` applies only once a robot has acquired it.

#### Type Parameters

| Type Parameter         |
| ---------------------- |
| `Q` *extends* `string` |

#### Parameters

- `queue`: `Q` — Name of the queue to insert into, or its handle from `uipath_resources.ts`
- `specificData`: `QueueSpecificDataOf`\<`Q`> — The item's business payload (stored as the queue item's specific content); typed by a `withItemData()` handle
- `options?`: `QueueInsertItemOptions` — Item metadata (priority, reference, defer/due dates) and folder scoping (`folderId` / `folderKey` / `folderPath`)

#### Returns

`Promise`\<`QueueItemOf`\<`Q`>>

Promise resolving to the created [QueueItem](../QueueItem/)

#### Examples

```
import { QueuePriority } from '@uipath/uipath-typescript/queues';

// Minimal insert
const item = await queues.insertItemByName('<queueName>', {
  invoiceId: 'INV-1001',
  amount: 1520
}, { folderId: <folderId> });

// With metadata — folder scoping also accepts a folder key or path
const rushItem = await queues.insertItemByName('<queueName>', {
  invoiceId: 'INV-1002'
}, {
  folderKey: '<folderKey>',
  priority: QueuePriority.High,
  reference: 'INV-1002',
  dueDate: new Date('2026-08-15')
});
```

```
import { ProjectResources } from './uipath_resources';

// A withItemData() handle checks the payload and types the returned item
const item = await queues.insertItemByName(ProjectResources.review, { InvoiceId: 'INV-1001', Amount: 1520 });
```

### startTransaction()

> **startTransaction**\<`R`>(`queue`: `R`, `options?`: `QueueStartTransactionOptions`): `Promise`\<`null` | `QueueItemOf`\<`R`>>

Starts a transaction: acquires the next available item from a queue and marks it `InProgress`

Requires a robot session. Orchestrator allocates the item to the robot that sent the request, so user and application identities always receive `null`, however many items are waiting. Inside a coded function, build the SDK with `new UiPath(ctx)`: the SDK then sends the function's robot key, which Orchestrator needs to allocate the item. Queue items are normally consumed by a robot running a process — apps produce with `insertItemByName` and observe with `getAllItems`, leaving acquisition to the robot.

`null` covers both "no eligible items" and "no allocation target" — the two are not distinguishable.

The queue is selected by exactly one of `name` or `id`. The transaction API identifies queues by name, so an `id` selector is first resolved to the queue's name (one extra lookup).

The returned item's `folderId` reflects the folder the SDK actually targeted — after any runtime resource-override redirect on the `{ name }` selector's `folderPath`. Pass `{ folderId: item.folderId }` to `completeTransaction` so the follow-up scopes to the same folder without the caller having to re-derive it.

#### Type Parameters

| Type Parameter           |
| ------------------------ |
| `R` *extends* `QueueRef` |

#### Parameters

- `queue`: `R` — Queue selector: `{ name: '<queueName>' }`, `{ id: <queueId> }`, or a handle from `uipath_resources.ts` (a `withItemData()` handle types the item)
- `options?`: `QueueStartTransactionOptions` — Folder scoping (`folderId` / `folderKey` / `folderPath`)

#### Returns

`Promise`\<`null` | `QueueItemOf`\<`R`>>

Promise resolving to the acquired [QueueItem](../QueueItem/) (in `InProgress` status with `processingStartTime` set), or `null` when no item is available

#### Example

```
import { QueueTransactionOutcome } from '@uipath/uipath-typescript/queues';

const transaction = await queues.startTransaction({ name: '<queueName>' }, { folderId: <folderId> });

// or select by ID — the SDK first resolves the queue's name (one extra lookup)
const byId = await queues.startTransaction({ id: <queueId> }, { folderId: <folderId> });

// folder scoping also accepts a folder key or path
const byPath = await queues.startTransaction({ name: '<queueName>' }, { folderPath: 'Shared/Finance' });

if (transaction) {
  // Running under a robot session: the item is now locked to this caller
  console.log(transaction.status);        // 'InProgress'
  console.log(transaction.specificData);  // the item's business payload

  // Complete via the SAME folder the item lives in — `folderId` on the
  // returned item is the resolved folder after any override redirect.
  await queues.completeTransaction(
    transaction.id,
    QueueTransactionOutcome.Successful,
    { folderId: transaction.folderId },
  );
} else {
  // No item was acquired. This happens when the queue has no eligible
  // items — and always for user/application identities (e.g. a coded app
  // signed in with OAuth), which have no robot session for Orchestrator
  // to allocate the item to.
  console.log('Nothing to process');
}
```
