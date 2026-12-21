# Resource Declarations

Declare the Solution resources a coded project uses once, in a `uipath_resources.ts` file, and pass those declarations to the SDK instead of plain names. Each declaration is a small handle that names a resource and the folder it lives in. Tooling derives the project's `bindings_v2.json` from the declarations, and at run time the SDK resolves the handle through the same override lookup it uses for every name-based call.

| Factory | Declares | Folder |
|---------|----------|--------|
| `resource.asset({ name, folderPath?, type? })` | An Orchestrator asset; `type` is the value type (`text`, `integer`, `bool`, `credential`, `secret`, `json`) | Optional |
| `resource.bucket({ name, folderPath?, type? })` | A storage bucket; `type` is the provider (`orchestrator`, `amazon`, `azure`) | Optional |
| `resource.queue({ name, folderPath? })` | A queue | Optional |
| `resource.process({ name, folderPath?, type? })` | A process; `type` is the process kind | Optional |
| `resource.entity({ name })` | A Data Fabric entity | None |
| `resource.connection({ id, connector, name? })` | An Integration Service connection, identified by its id; `connector` is the connector key, `name` a label only | None |

Import the factories from `@uipath/uipath-typescript/resources`.

## Declaring resources

Keep every declaration in one class so the handles have stable, discoverable names. Pass literal strings only: the tooling that derives the bindings reads the file statically and skips anything it cannot read.

```typescript
// uipath_resources.ts
import { resource } from '@uipath/uipath-typescript/resources';

export class ProjectResources {
  static readonly invoiceThreshold = resource.asset({ name: 'InvoiceThreshold', folderPath: 'Finance/Shared', type: 'text' });
  static readonly invoiceFiles = resource.bucket({ name: 'InvoiceFiles', folderPath: 'Finance/Shared' });
  static readonly invoiceReview = resource.queue({ name: 'InvoiceReview', folderPath: 'Finance/Shared' });
  static readonly nightlySync = resource.process({ name: 'NightlySync', folderPath: 'Finance/Shared' });
  static readonly invoices = resource.entity({ name: 'Invoices' });
  static readonly financeSlack = resource.connection({ id: '3121165f-ce9b-4503-8c10-289ae6b21bd8', connector: 'uipath-slack', name: 'Finance Slack' });
}
```

A declaration without `folderPath` names a resource that deploys next to the project, in the project's own folder. Entities are tenant-scoped and never carry a folder.

A connection is declared by its id, not its name: Solutions, Orchestrator and the deployment overrides all key a connection binding by the connection id, and a connection name is unique only within one folder and connector. `uip resources add <name> --kind connection` looks the name up and writes the id for you. The id already pins the connection's folder, so a connection declaration takes no `folderPath`.

## Using a handle

Every `getByName` on assets, buckets, queues, processes and entities accepts a handle in place of the name. The handle supplies both the name and the folder, so no folder option is needed.

```typescript
import { Assets } from '@uipath/uipath-typescript/assets';
import { ProjectResources } from '../uipath_resources';

const assets = new Assets(sdk);
const threshold = await assets.getByName(ProjectResources.invoiceThreshold);
```

An explicit `folderId`, `folderKey` or `folderPath` option still wins over the handle's folder when you pass one; a `folderPath` of `''` or `'.'` names the folder the code runs in, so it leaves the handle's folder in place. An override published for the handle is still found under the folder the handle declares, whatever folder the call is scoped to.

`processes.start()`, `queues.startTransaction()`, `assets.updateValue()` and the bucket file methods (`uploadFile`, `getFileMetaData`, `getFiles`, `getReadUri`, `deleteFile`) treat a handle the same way, whether or not it describes its data: the call runs in the folder the handle declares unless you pass a folder option, and the override is looked up under that declared folder. A plain `{ name }` reference has no folder of its own, so its override is still looked up under the folder the call names.

A connection handle goes wherever a connection id does: `connections.getById()`, `execute()` and the `elements.getInstance*()` methods. When an admin mapped the connection to another one, the call goes to that connection in its own folder, even when you pass a folder option.

```typescript
import { Connections, execute } from '@uipath/uipath-typescript/connections';
import { ProjectResources } from '../uipath_resources';

const slack = await new Connections(sdk).getById(ProjectResources.financeSlack);
const result = await execute(sdk, ProjectResources.financeSlack, 'channels', 'GET');
```

A handle fixes the connection when you write the code. When the caller picks the connection, as with a coded function input, type the input as `Connection<'<connectorKey>'>` instead. The value is a plain connection id, and the connector key in the type tells tools which connector's connections to offer.

```typescript
import { UiPath } from '@uipath/uipath-typescript/core';
import { executeHttp, type Connection } from '@uipath/uipath-typescript/connections';

interface ListChannelsInput {
  slack: Connection<'uipath-salesforce-slack'>;
}

async function listChannels(sdk: UiPath, input: ListChannelsInput) {
  return executeHttp(sdk, input.slack, '/conversations.list');
}
```

### What the handle resolves to

`handle.value` is the name and folder the SDK will actually send, after any override published for the binding has been applied. It is computed on each read, so it always reflects the current overrides. An override whose folder is `'.'` or empty points at the folder the code runs in, so `value` carries no `folderPath` and the call uses the SDK's own folder context.

```typescript
ProjectResources.invoiceThreshold.value;
// { name: 'InvoiceThreshold', folderPath: 'Finance/Shared' } without an override
// { name: 'ProdThreshold', folderPath: 'Production' } when an admin mapped the binding
```

A connection handle's `value` is `{ id, folderKey? }` instead: the connection an admin mapped the id to, and that connection's folder when the override names one. Without an override it is just the declared `id`. The SDK applies the same override when you pass a plain connection id.

```typescript
ProjectResources.financeSlack.value;
// { id: '3121165f-…' } without an override
// { id: '<mapped connection id>', folderKey: '<its folder>' } when an admin mapped the binding
```

A handle also carries what was declared: `kind`, `name`, `folderPath` and `type`, or `id`, `connector` and `name` for a connection. The kind guards `isAssetResource`, `isBucketResource`, `isQueueResource`, `isProcessResource`, `isEntityResource`, `isConnectionResource` and `isResourceHandle(value, kind)` narrow a handle of unknown kind.

## Typing the data

A handle can also describe the data inside the resource, so the SDK types it. Chain the description after the declaration; the bindings, overrides and folder stay exactly as for the plain declaration.

| Chain | On | Types |
|-------|----|-------|
| `.withFields({ ... })` | `resource.entity()` | Records read, inserted, updated, upserted and queried |
| `.withArguments({ input?, output? })` | `resource.process()` | `inputArguments` of `processes.start()`, and job output |
| `.withItemData({ specificData?, outputData? })` | `resource.queue()` | Items inserted, acquired and completed |

An asset is typed by its declared `type`, and a connection by its `connector`; neither takes a chain.

```typescript
// uipath_resources.ts
import { field, resource } from '@uipath/uipath-typescript/resources';

export class ProjectResources {
  static readonly discardRequests = resource
    .entity({ name: 'InvoiceDiscardRequests' })
    .withFields({
      RefIncomingInvoice: field.relationship('IncomingInvoices'),
      RequestedByUserId: field.string().optional(),
      Status: field.choice({ Pending: 0, Approved: 1, Rejected: 2 }),
      Tags: field.choices({ Urgent: 0, Vip: 1 }).optional(),
      SequenceNo: field.autoNumber(),
    });

  static readonly echo = resource
    .process({ name: 'Echo', folderPath: 'Shared' })
    .withArguments({
      input: { message: field.string(), mode: field.enum('fast', 'safe').optional() },
      output: { reply: field.string() },
    });

  static readonly invoiceReview = resource
    .queue({ name: 'InvoiceReview', folderPath: 'Finance/Shared' })
    .withItemData({ specificData: { InvoiceId: field.string(), Amount: field.number() } });

  static readonly invoiceThreshold = resource.asset({ name: 'InvoiceThreshold', folderPath: 'Finance/Shared', type: 'integer' });
}
```

The SDK's own methods then check the data at compile time:

```typescript
import { QueryFilterOperator } from '@uipath/uipath-typescript/entities';
import type { ProcessOutputOf } from '@uipath/uipath-typescript/resources';

const { discardRequests, echo, invoiceReview, invoiceThreshold } = ProjectResources;

const { items } = await entities.getRecordsByName(discardRequests);
items[0].Status;            // 0 | 1 | 2
items[0].RequestedByUserId; // string | null | undefined

await entities.insertRecord(discardRequests, {
  RefIncomingInvoice: invoiceId,
  Status: discardRequests.fields.Status.values.Pending,
}); // a missing required field, a write to SequenceNo or Status: 7 does not compile

await entities.queryRecords(discardRequests, {
  filterGroup: { queryFilters: [{ fieldName: 'Status', operator: QueryFilterOperator.Equals, value: '0' }] },
}); // filter and sort field names are checked against the declaration

const [job] = await processes.start(echo, { inputArguments: { message: 'hi' } }); // the SDK serializes the object
const output = await jobs.getOutput<ProcessOutputOf<typeof echo>>(job.key, job.folderId);

await queues.insertItemByName(invoiceReview, { InvoiceId: 'INV-1001', Amount: 1520 });
const item = await queues.startTransaction(invoiceReview); // item.specificData is typed

await assets.updateValue(invoiceThreshold, 500); // 'integer' takes a number only
```

| Field | Value in data | Notes |
|-------|---------------|-------|
| `field.string()`, `field.uuid()` | `string` | |
| `field.number()` | `number` | |
| `field.boolean()` | `boolean` | |
| `field.date()` | `string` | `YYYY-MM-DD` |
| `field.datetime()` | `string` | ISO 8601 |
| `field.enum('a', 'b')` | `'a' \| 'b'` | |
| `field.choice({ Low: 0, High: 1 })` | `0 \| 1` | Data Fabric stores the option's number; `.values.High` gives it by name |
| `field.choices({ ... })` | `Array<0 \| 1>` | |
| `field.relationship()` | `string` | The related record's `Id`; a read with `expansionLevel` above 0 returns objects, so it returns plain records |
| `field.file()` | `string` | Read only; upload with `uploadAttachment()` |
| `field.autoNumber()` | `number` | Read only |
| `field.object({ ... })`, `field.array(item)` | nested | Not allowed in queue specific data, which Orchestrator stores flat |
| `field.unknown()` | `unknown` | |

`.optional()` marks a field that a read may return missing or `null`. In data you send, an optional field is left out rather than set to `null`: process input arguments and queue specific data take no `null`, and a process or queue declared without input takes no input data. Queue date and date-time fields also take a `Date` on insert. Inserts leave out auto-number and file fields; updates and upserts take any insertable field, and an upsert key that is not a field of the entity must hold child records.

A read returns plain records when its rows no longer have the entity's shape: a query that sets `selectedFields`, `aggregates`, `groupBy` or `joins`, and any read with an `expansionLevel` above 0. The same goes for options held in a variable whose type allows any of those. `EntityRecordOf`, `EntityRowOf`, `EntityInsertOf`, `EntityUpdateOf`, `EntityUpsertOf`, `ProcessInputOf`, `ProcessOutputOf`, `QueueSpecificDataOf`, `QueueOutputDataOf` and `AssetValueOf` give the same types for your own code.

The types describe the resource as declared. They are not checked against the tenant at run time, so after an override points a binding at a resource with a different schema, the types describe the declared one. `uip codedapp resources add --typed` and `uip codedapp resources sync --typed` write the description from the resource's schema when they add a declaration; without `--typed` they write the plain declaration, and a declaration already in the file is left as written.

## Where the bindings come from

The SDK never reads `bindings_v2.json`. The file exists for Solutions and Orchestrator, which use it to list the project's dependencies and to offer overrides at deployment. Tooling writes it from the declarations:

- `uip resources add` and `uip resources sync` write declarations into `uipath_resources.ts` and nothing else. No tool writes `bindings_v2.json` into the project: push registers the declared resources with the solution, and packing and debugging derive the bindings from the declarations.
- Entries derived from declarations carry `metadata.Source: "code"`. A hand-written `bindings_v2.json` already in a project is the base: derivation keeps its entries, unless a declaration has the same kind and key.

## How overrides reach the code

Overrides are delivered by the host, not fetched by the SDK. A coded app's page carries a `<script id="uipath-overrides">` block that the platform injects at install; other hosts install an accessor on `globalThis[Symbol.for('uipath.resourceOverwrites.v1')]`. The SDK reads whichever is present, looks up `kind.name.folderPath` and then `kind.name`, and uses the mapped name and folder. A connection is looked up as `connection.<id>`, whose entry carries the mapped `ConnectionId` and its `folderKey`. See [Authentication](authentication.md) for how a coded app is configured in the first place.

## Limits

- Arguments must be string literals. A computed name, a spread or a template with `${}` is reported by the tooling and skipped.
- A handle is a declaration, not a lookup. It does not check that the resource exists; `getByName` does, when it runs.
- Resource handles are accepted by `getByName`, by the record methods of Entities, by `processes.start()`, `queues.insertItemByName()`, `queues.startTransaction()`, `assets.updateValue()` and the bucket file methods, and by the connection-taking methods for connection handles. Other name-taking methods still take a name and folder option.
