import { describe, expectTypeOf, it } from 'vitest';
import {
  field,
  resource,
  type AssetValueOf,
  type EntityFieldNameOf,
  type EntityInsertOf,
  type EntityRecordOf,
  type ProcessInputOf,
  type ProcessOutputOf,
  type QueueItemOf,
  type QueueSpecificDataOf,
} from '@/resources';
import type { EntityService } from '@/services/data-fabric/entities';
import type { ProcessService } from '@/services/orchestrator/processes';
import type { QueueService } from '@/services/orchestrator/queues';
import type { AssetService } from '@/services/orchestrator/assets';
import type { JobService } from '@/services/orchestrator/jobs';
import type { EntityGetAllRecordsOptions, EntityQueryRecordsOptions, EntityRecord } from '@/models/data-fabric/entities.types';
import { QueryFilterOperator } from '@/models/data-fabric/entities.types';
import { QueueTransactionOutcome, type QueueItem, type QueueItemValue } from '@/models/orchestrator/queues.types';

declare const entities: EntityService;
declare const processes: ProcessService;
declare const queues: QueueService;
declare const assets: AssetService;
declare const jobs: JobService;

const discardRequests = resource.entity({ name: 'InvoiceDiscardRequests' }).withFields({
  RefIncomingInvoice: field.relationship('IncomingInvoices'),
  RequestedByUserId: field.string().optional(),
  Status: field.choice({ Pending: 0, Approved: 1, Rejected: 2 }),
  Tags: field.choices({ Urgent: 0, Vip: 1 }).optional(),
  SequenceNo: field.autoNumber(),
  Scan: field.file().optional(),
  Amount: field.number(),
  Paid: field.boolean().optional(),
  DueDate: field.date().optional(),
  ApprovedAt: field.datetime().optional(),
  ExternalId: field.uuid().optional(),
});
const plainEntity = resource.entity({ name: 'Customers' });

const echo = resource.process({ name: 'tyltest-echo', folderPath: 'Shared' }).withArguments({
  input: { echo: field.string(), mode: field.enum('fast', 'safe').optional(), lines: field.array(field.string()).optional() },
  output: { outEcho: field.string(), meta: field.object({ count: field.number() }).optional() },
});
const optionalInput = resource.process({ name: 'agent' }).withArguments({ input: { prompt: field.string().optional() } });
const plainProcess = resource.process({ name: 'Nightly Sync', folderPath: 'Shared' });

const review = resource.queue({ name: 'InvoiceReview' }).withItemData({
  specificData: { InvoiceId: field.string(), Amount: field.number(), Rush: field.boolean().optional() },
  outputData: { PaymentId: field.string(), Lines: field.array(field.object({ sku: field.string() })).optional() },
});
const plainQueue = resource.queue({ name: 'Plain' });
const outputOnlyProcess = resource.process({ name: 'report' }).withArguments({ output: { url: field.string() } });
const outputOnlyQueue = resource.queue({ name: 'Results' }).withItemData({ outputData: { Done: field.boolean() } });
const datedQueue = resource.queue({ name: 'Dated' }).withItemData({ specificData: { Due: field.date(), At: field.datetime().optional() } });

describe('entity records', () => {
  type Row = EntityRecordOf<typeof discardRequests>;

  it('types each field kind on read', () => {
    expectTypeOf<Row['RefIncomingInvoice']>().toEqualTypeOf<string>();
    expectTypeOf<Row['RequestedByUserId']>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<Row['Status']>().toEqualTypeOf<0 | 1 | 2>();
    expectTypeOf<Row['Tags']>().toEqualTypeOf<Array<0 | 1> | null | undefined>();
    expectTypeOf<Row['SequenceNo']>().toEqualTypeOf<number>();
    expectTypeOf<Row['Scan']>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<Row['Paid']>().toEqualTypeOf<boolean | null | undefined>();
    expectTypeOf<Row['Id']>().toEqualTypeOf<string>();
    expectTypeOf<Row['CreateTime']>().toEqualTypeOf<string>();
    expectTypeOf<Row['UpdateTime']>().toEqualTypeOf<string | null | undefined>();
  });

  it('leaves auto-number and file fields out of inserts', () => {
    expectTypeOf<EntityInsertOf<typeof discardRequests>>().not.toHaveProperty('SequenceNo');
    expectTypeOf<EntityInsertOf<typeof discardRequests>>().not.toHaveProperty('Scan');
    expectTypeOf<EntityInsertOf<typeof discardRequests>>().not.toHaveProperty('Id');
  });

  it('exposes choice option numbers as literals', () => {
    expectTypeOf(discardRequests.fields.Status.values.Approved).toEqualTypeOf<1>();
  });

  it('types the Entities service through a typed handle', async () => {
    const { items } = await entities.getRecordsByName(discardRequests);
    expectTypeOf(items[0].Status).toEqualTypeOf<0 | 1 | 2>();
    // @ts-expect-error typo in a field name
    void items[0].Statsu;

    const paged = await entities.getRecordsByName(discardRequests, { pageSize: 10 });
    expectTypeOf(paged.items[0].Amount).toEqualTypeOf<number>();
    expectTypeOf(paged.hasNextPage).toEqualTypeOf<boolean>();

    const one = await entities.getRecordByName(discardRequests, '<recordId>');
    expectTypeOf(one.RefIncomingInvoice).toEqualTypeOf<string>();

    await entities.insertRecord(discardRequests, { RefIncomingInvoice: 'id', Status: discardRequests.fields.Status.values.Pending, Amount: 1 });
    await entities.insertRecords(discardRequests, [{ RefIncomingInvoice: 'id', Status: 2, Amount: 1, Tags: [0, 1] }]);
    await entities.updateRecord(discardRequests, '<recordId>', { Status: 1 });
    await entities.updateRecords(discardRequests, [{ Id: '<recordId>', Paid: true }]);
    await entities.upsert(discardRequests, { Amount: 3, ChildEntity: [{ any: 'thing' }] });

    // @ts-expect-error a required field is missing
    await entities.insertRecord(discardRequests, { RefIncomingInvoice: 'id', Amount: 1 });
    // @ts-expect-error 7 is not a Status option
    await entities.insertRecord(discardRequests, { RefIncomingInvoice: 'id', Status: 7, Amount: 1 });
    // @ts-expect-error Data Fabric assigns auto-number fields
    await entities.insertRecord(discardRequests, { RefIncomingInvoice: 'id', Status: 0, Amount: 1, SequenceNo: 5 });
    // @ts-expect-error unknown field
    await entities.updateRecord(discardRequests, '<recordId>', { Statsu: 1 });
    // @ts-expect-error each batch update item needs its Id
    await entities.updateRecords(discardRequests, [{ Paid: true }]);
    // @ts-expect-error wrong value type for a declared field
    await entities.upsert(discardRequests, { Amount: 'three' });
    // @ts-expect-error Data Fabric assigns auto-number fields
    await entities.upsert(discardRequests, { Amount: 3, SequenceNo: 5 });
    // @ts-expect-error a key that is not a field must hold child records
    await entities.upsert(discardRequests, { Amuont: 3 });
  });

  it('falls back to plain records when a read expands related records', async () => {
    const expanded = await entities.getRecordsByName(discardRequests, { expansionLevel: 1 });
    expectTypeOf(expanded.items[0]).toEqualTypeOf<EntityRecord>();
    const one = await entities.getRecordByName(discardRequests, '<recordId>', { expansionLevel: 1 });
    expectTypeOf(one).toEqualTypeOf<EntityRecord>();
    const queried = await entities.queryRecords(discardRequests, { expansionLevel: 2 });
    expectTypeOf(queried.items[0]).toEqualTypeOf<EntityRecord>();

    const entity = await entities.getByName(discardRequests);
    const all = await entity.getAllRecords({ expansionLevel: 1 });
    expectTypeOf(all.items[0]).toEqualTypeOf<EntityRecord>();
    expectTypeOf(await entity.getRecord('<recordId>', { expansionLevel: 1 })).toEqualTypeOf<EntityRecord>();
    expectTypeOf((await entity.getRecord('<recordId>')).Status).toEqualTypeOf<0 | 1 | 2>();
  });

  it('falls back to plain records when the options type allows what changes the row', async () => {
    const projection: EntityQueryRecordsOptions<EntityFieldNameOf<typeof discardRequests>> = { selectedFields: ['Status'] };
    const projected = await entities.queryRecords(discardRequests, projection);
    expectTypeOf(projected.items[0]).toEqualTypeOf<EntityRecord>();
    const listing: EntityGetAllRecordsOptions = { expansionLevel: 1 };
    const listed = await entities.getRecordsByName(discardRequests, listing);
    expectTypeOf(listed.items[0]).toEqualTypeOf<EntityRecord>();
  });

  it('checks query field names and types plain rows', async () => {
    const { items } = await entities.queryRecords(discardRequests, {
      filterGroup: { queryFilters: [{ fieldName: 'Status', operator: QueryFilterOperator.Equals, value: '1' }] },
      sortOptions: [{ fieldName: 'CreateTime', isDescending: true }],
    });
    expectTypeOf(items[0].Status).toEqualTypeOf<0 | 1 | 2>();

    await entities.queryRecords(discardRequests, {
      filterGroup: { queryFilters: [{ fieldName: 'IncomingInvoices.Vendor', operator: QueryFilterOperator.Equals, value: 'x' }] },
    });

    await entities.queryRecords(discardRequests, {
      // @ts-expect-error typo in a filter field name
      filterGroup: { queryFilters: [{ fieldName: 'Statsu', operator: QueryFilterOperator.Equals, value: '1' }] },
    });

    const projected = await entities.queryRecords(discardRequests, { selectedFields: ['Status'] });
    expectTypeOf(projected.items[0]).toEqualTypeOf<EntityRecord>();

    const all = await entities.queryRecords(discardRequests);
    expectTypeOf(all.items[0].Amount).toEqualTypeOf<number>();
  });

  it('types the bound methods of an entity fetched with a typed handle', async () => {
    const entity = await entities.getByName(discardRequests);
    const { items } = await entity.getAllRecords();
    expectTypeOf(items[0].Status).toEqualTypeOf<0 | 1 | 2>();
    await entity.insertRecord({ RefIncomingInvoice: 'id', Status: 0, Amount: 1 });
    // @ts-expect-error a required field is missing
    await entity.insertRecord({ Amount: 1 });
    const queried = await entity.queryRecords({ sortOptions: [{ fieldName: 'Amount' }] });
    expectTypeOf(queried.items[0].Amount).toEqualTypeOf<number>();
  });

  it('keeps today\'s types for plain handles, names and refs', async () => {
    const byHandle = await entities.getRecordsByName(plainEntity);
    expectTypeOf(byHandle.items[0]).toEqualTypeOf<EntityRecord>();
    const byName = await entities.getRecordsByName('Customers');
    expectTypeOf(byName.items[0]).toEqualTypeOf<EntityRecord>();
    expectTypeOf<EntityRecordOf<{ name: string }>>().toEqualTypeOf<EntityRecord>();
    await entities.insertRecord({ name: 'Customers' }, { anything: 1 });
    await entities.insertRecord(plainEntity, { anything: 1 });
    await entities.queryRecords({ id: '<entityId>' }, { filterGroup: { queryFilters: [{ fieldName: 'any', operator: QueryFilterOperator.Equals, value: '1' }] } });
    const entity = await entities.getByName(plainEntity);
    await entity.insertRecord({ anything: 1 });
  });
});

describe('process arguments', () => {
  it('derives input and output types', () => {
    expectTypeOf<ProcessInputOf<typeof echo>>().toEqualTypeOf<{ echo: string; mode?: 'fast' | 'safe'; lines?: string[] }>();
    expectTypeOf<ProcessOutputOf<typeof echo>>().toEqualTypeOf<{ outEcho: string; meta?: { count: number } | null }>();
    expectTypeOf<ProcessOutputOf<typeof plainProcess>>().toEqualTypeOf<Record<string, unknown>>();
  });

  it('types processes.start input for a typed handle', async () => {
    await processes.start(echo, { inputArguments: { echo: 'hi', mode: 'fast' } });
    await processes.start(optionalInput);
    await processes.start(optionalInput, { inputArguments: {} });

    // @ts-expect-error a required input argument makes options required
    await processes.start(echo);
    // @ts-expect-error inputArguments is missing the required echo argument
    await processes.start(echo, { inputArguments: { mode: 'safe' } });
    // @ts-expect-error wrong type for an input argument
    await processes.start(echo, { inputArguments: { echo: 42 } });
    // @ts-expect-error an optional input argument is left out, not sent as null
    await processes.start(echo, { inputArguments: { echo: 'hi', mode: null } });
  });

  it('takes no input arguments for a process declared without input', async () => {
    await processes.start(outputOnlyProcess);
    await processes.start(outputOnlyProcess, { inputArguments: {} });
    // @ts-expect-error no input arguments are declared
    await processes.start(outputOnlyProcess, { inputArguments: { anything: 1 } });
    // @ts-expect-error inputArguments is an object for a typed handle
    await processes.start(outputOnlyProcess, { inputArguments: 42 });
    // @ts-expect-error inputArguments is an object for a typed handle
    await processes.start(outputOnlyProcess, { inputArguments: 'raw' });
  });

  it('keeps today\'s start for plain handles and refs', async () => {
    await processes.start(plainProcess, { inputArguments: '{"a":1}' });
    await processes.start({ name: 'Nightly Sync' }, { folderPath: 'Shared' });
    await processes.start({ key: '<processKey>' }, { folderId: 1 });
  });

  it('types job output when given the process output type', async () => {
    const out = await jobs.getOutput<ProcessOutputOf<typeof echo>>('<jobKey>', 1);
    expectTypeOf(out).toEqualTypeOf<{ outEcho: string; meta?: { count: number } | null } | null>();
    const untyped = await jobs.getOutput('<jobKey>', 1);
    expectTypeOf(untyped).toEqualTypeOf<Record<string, unknown> | null>();
  });
});

describe('queue item data', () => {
  it('derives specific and output data', () => {
    expectTypeOf<QueueSpecificDataOf<typeof review>>().toEqualTypeOf<{ InvoiceId: string; Amount: number; Rush?: boolean }>();
    expectTypeOf<QueueSpecificDataOf<typeof plainQueue>>().toEqualTypeOf<Record<string, QueueItemValue>>();
    expectTypeOf<QueueItemOf<typeof plainQueue>>().toEqualTypeOf<QueueItem>();
  });

  it('rejects nested fields in specific data', () => {
    // @ts-expect-error Orchestrator stores specific data as a flat map
    resource.queue({ name: 'q' }).withItemData({ specificData: { Address: field.object({ city: field.string() }) } });
    // @ts-expect-error arrays are not allowed in specific data either
    resource.queue({ name: 'q' }).withItemData({ specificData: { Lines: field.array(field.string()) } });
  });

  it('types the Queues service through a typed handle', async () => {
    const item = await queues.insertItemByName(review, { InvoiceId: 'INV-1', Amount: 10 });
    expectTypeOf(item.specificData).toEqualTypeOf<{ InvoiceId: string; Amount: number; Rush?: boolean | null } | null>();
    // @ts-expect-error a required field is missing
    await queues.insertItemByName(review, { InvoiceId: 'INV-1' });
    // @ts-expect-error wrong value type
    await queues.insertItemByName(review, { InvoiceId: 'INV-1', Amount: '10' });
    // @ts-expect-error an optional field is left out, not sent as null
    await queues.insertItemByName(review, { InvoiceId: 'INV-1', Amount: 10, Rush: null });

    const acquired = await queues.startTransaction(review);
    expectTypeOf(acquired!.outputData).toEqualTypeOf<{ PaymentId: string; Lines?: Array<{ sku: string }> | null } | null>();

    const bound = await queues.getByName(review);
    await bound.insertItem({ InvoiceId: 'INV-2', Amount: 5, Rush: true });
    // @ts-expect-error unknown field on the bound insert
    await bound.insertItem({ InvoiceId: 'INV-2', Amount: 5, Rus: true });
    await bound.completeTransaction(1, QueueTransactionOutcome.Successful, { outputData: { PaymentId: 'P-1' } });
    // @ts-expect-error output data is typed by the declaration
    await bound.completeTransaction(1, QueueTransactionOutcome.Successful, { outputData: { PaymentId: 7 } });
  });

  it('takes no specific data for a queue declared with output data only', async () => {
    await queues.insertItemByName(outputOnlyQueue, {});
    // @ts-expect-error no specific data fields are declared
    await queues.insertItemByName(outputOnlyQueue, { anything: 1 });
    const bound = await queues.getByName(review);
    // @ts-expect-error output data is declared, so only its fields are taken
    await bound.completeTransaction(1, QueueTransactionOutcome.Successful, { outputData: { Other: 1 } });
  });

  it('takes a Date for date fields on insert and reads them as strings', async () => {
    const item = await queues.insertItemByName(datedQueue, { Due: new Date(), At: '2026-12-16T10:00:00Z' });
    expectTypeOf(item.specificData!.Due).toEqualTypeOf<string>();
    // @ts-expect-error a date field takes a string or a Date
    await queues.insertItemByName(datedQueue, { Due: 20261216 });
  });

  it('keeps today\'s types for plain handles and names', async () => {
    const item = await queues.insertItemByName('Plain', { anything: 1 });
    expectTypeOf(item).toEqualTypeOf<QueueItem>();
    await queues.insertItemByName(plainQueue, { anything: 'x' });
    const acquired = await queues.startTransaction({ name: 'Plain' });
    expectTypeOf(acquired).toEqualTypeOf<QueueItem | null>();
  });
});

describe('asset values', () => {
  it('maps each declared asset type to the value updateValue takes', () => {
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset<'text'>>>>().toEqualTypeOf<string>();
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset<'integer'>>>>().toEqualTypeOf<number>();
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset<'bool'>>>>().toEqualTypeOf<boolean>();
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset<'credential'>>>>().toEqualTypeOf<never>();
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset<'secret'>>>>().toEqualTypeOf<never>();
    expectTypeOf<AssetValueOf<ReturnType<typeof resource.asset>>>().toEqualTypeOf<string | number | boolean>();
  });

  it('checks updateValue against the declared type', async () => {
    await assets.updateValue(resource.asset({ name: 'Threshold', type: 'integer' }), 500);
    await assets.updateValue(resource.asset({ name: 'Flag', type: 'bool' }), true);
    await assets.updateValue(resource.asset({ name: 'Any' }), 'x');
    await assets.updateValue({ name: 'Any' }, 1);
    // @ts-expect-error an integer asset takes a number
    await assets.updateValue(resource.asset({ name: 'Threshold', type: 'integer' }), '500');
    // @ts-expect-error updateValue cannot write a credential
    await assets.updateValue(resource.asset({ name: 'Login', type: 'credential' }), 'secret');
  });
});

describe('connections', () => {
  it('keeps the literal connector key', () => {
    const slack = resource.connection({ id: '<connectionId>', connector: 'uipath-slack' });
    expectTypeOf(slack.connector).toEqualTypeOf<'uipath-slack'>();
  });
});
