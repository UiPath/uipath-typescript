import { describe, it, expect, afterEach } from 'vitest';
import {
  field,
  resource,
  isAssetResource,
  isBucketResource,
  isQueueResource,
  isProcessResource,
  isEntityResource,
  isConnectionResource,
} from '@/resources';
import { ValidationError } from '@/core/errors';
import { OVERRIDE_TEST_CONSTANTS } from '@tests/utils/constants/overrides';
import { RESOURCE_TEST_CONSTANTS } from '@tests/utils/constants/resources';
import { IS_TEST_CONSTANTS } from '@tests/utils/constants/integration-service';

const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
const { FOLDER_PATH } = RESOURCE_TEST_CONSTANTS;

function publishOverrides(table: Record<string, Record<string, string>>): void {
  (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => table;
}

describe('resource factories', () => {
  afterEach(() => {
    delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
  });

  describe.each([
    [
      'asset',
      () => resource.asset({ name: RESOURCE_TEST_CONSTANTS.ASSET_NAME, folderPath: FOLDER_PATH, type: RESOURCE_TEST_CONSTANTS.ASSET_TYPE }),
      RESOURCE_TEST_CONSTANTS.ASSET_TYPE,
    ],
    [
      'bucket',
      () => resource.bucket({ name: RESOURCE_TEST_CONSTANTS.BUCKET_NAME, folderPath: FOLDER_PATH, type: RESOURCE_TEST_CONSTANTS.BUCKET_TYPE }),
      RESOURCE_TEST_CONSTANTS.BUCKET_TYPE,
    ],
    [
      'queue',
      () => resource.queue({ name: RESOURCE_TEST_CONSTANTS.QUEUE_NAME, folderPath: FOLDER_PATH }),
      undefined,
    ],
    [
      'process',
      () => resource.process({ name: RESOURCE_TEST_CONSTANTS.PROCESS_NAME, folderPath: FOLDER_PATH, type: RESOURCE_TEST_CONSTANTS.PROCESS_TYPE }),
      RESOURCE_TEST_CONSTANTS.PROCESS_TYPE,
    ],
  ] as const)('resource.%s', (kind, make, expectedType) => {
    it('returns a frozen folder-scoped handle carrying the declaration', () => {
      const handle = make();

      expect(handle.kind).toBe(kind);
      expect(handle.folderPath).toBe(FOLDER_PATH);
      expect((handle as { type?: string }).type).toBe(expectedType);
      expect(Object.isFrozen(handle)).toBe(true);
    });

    it('resolves value to the declared coordinates when no override is published', () => {
      const handle = make();

      expect(handle.value).toEqual({ name: handle.name, folderPath: FOLDER_PATH });
    });

    it('resolves value through the folder-scoped override key', () => {
      const handle = make();
      publishOverrides({
        [`${kind}.${handle.name}.${FOLDER_PATH}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
          folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
        },
      });

      expect(handle.value).toEqual({
        name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
      });
    });
  });

  it('omits folderPath and type when the declaration leaves them out', () => {
    const handle = resource.queue({ name: RESOURCE_TEST_CONSTANTS.LOCAL_QUEUE_NAME });

    expect(Object.keys(handle)).toEqual(['kind', 'name', 'value']);
    expect(handle.value).toEqual({ name: RESOURCE_TEST_CONSTANTS.LOCAL_QUEUE_NAME });
  });

  it('rejects an empty name for every kind', () => {
    expect(() => resource.asset({ name: '' })).toThrow(ValidationError);
    expect(() => resource.bucket({ name: '' })).toThrow(ValidationError);
    expect(() => resource.queue({ name: '' })).toThrow(ValidationError);
    expect(() => resource.process({ name: '' })).toThrow(ValidationError);
    expect(() => resource.entity({ name: '' })).toThrow(ValidationError);
  });

  describe('resource.entity', () => {
    it('has no folder and resolves through the unscoped entity key', () => {
      const handle = resource.entity({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME });

      expect(Object.keys(handle)).toEqual(['kind', 'name', 'value']);
      expect(handle.value).toEqual({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME });

      publishOverrides({
        [`entity.${RESOURCE_TEST_CONSTANTS.ENTITY_NAME}`]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME },
      });
      expect(handle.value).toEqual({ name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME });
    });
  });

  describe('resource.connection', () => {
    const declare = () =>
      resource.connection({
        id: IS_TEST_CONSTANTS.CONNECTION_ID,
        connector: IS_TEST_CONSTANTS.CONNECTOR_KEY,
        name: RESOURCE_TEST_CONSTANTS.CONNECTION_LABEL,
      });

    it('returns a frozen handle carrying the id, connector and label, with no folder', () => {
      const handle = declare();

      expect(Object.keys(handle)).toEqual(['kind', 'id', 'connector', 'name', 'value']);
      expect(handle.kind).toBe('connection');
      expect(handle.id).toBe(IS_TEST_CONSTANTS.CONNECTION_ID);
      expect(handle.connector).toBe(IS_TEST_CONSTANTS.CONNECTOR_KEY);
      expect(handle.name).toBe(RESOURCE_TEST_CONSTANTS.CONNECTION_LABEL);
      expect(Object.isFrozen(handle)).toBe(true);
    });

    it('omits the label when the declaration leaves it out', () => {
      const handle = resource.connection({ id: IS_TEST_CONSTANTS.CONNECTION_ID, connector: IS_TEST_CONSTANTS.CONNECTOR_KEY });

      expect(Object.keys(handle)).toEqual(['kind', 'id', 'connector', 'value']);
    });

    it('resolves value to the declared id when no override is published', () => {
      expect(declare().value).toEqual({ id: IS_TEST_CONSTANTS.CONNECTION_ID });
    });

    it('resolves value to the connection and folder the override maps the id to', () => {
      const handle = declare();
      publishOverrides({
        [`connection.${IS_TEST_CONSTANTS.CONNECTION_ID}`]: {
          ConnectionId: OVERRIDE_TEST_CONSTANTS.TARGET_CONNECTION_ID,
          folderKey: OVERRIDE_TEST_CONSTANTS.TARGET_CONNECTION_FOLDER_KEY,
        },
      });

      expect(handle.value).toEqual({
        id: OVERRIDE_TEST_CONSTANTS.TARGET_CONNECTION_ID,
        folderKey: OVERRIDE_TEST_CONSTANTS.TARGET_CONNECTION_FOLDER_KEY,
      });
    });

    it('ignores a name-keyed override of another kind that happens to use the id', () => {
      const handle = declare();
      publishOverrides({
        [`asset.${IS_TEST_CONSTANTS.CONNECTION_ID}`]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME },
      });

      expect(handle.value).toEqual({ id: IS_TEST_CONSTANTS.CONNECTION_ID });
    });

    it('rejects an empty id or connector', () => {
      expect(() => resource.connection({ id: '', connector: IS_TEST_CONSTANTS.CONNECTOR_KEY })).toThrow(ValidationError);
      expect(() => resource.connection({ id: IS_TEST_CONSTANTS.CONNECTION_ID, connector: '' })).toThrow(ValidationError);
    });
  });

  it('re-reads the override table on every value access', () => {
    const handle = resource.asset({ name: RESOURCE_TEST_CONSTANTS.ASSET_NAME, folderPath: FOLDER_PATH });
    expect(handle.value.name).toBe(RESOURCE_TEST_CONSTANTS.ASSET_NAME);

    publishOverrides({
      [`asset.${RESOURCE_TEST_CONSTANTS.ASSET_NAME}.${FOLDER_PATH}`]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME },
    });
    expect(handle.value).toEqual({ name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME, folderPath: FOLDER_PATH });
  });

  it.each([['.'], ['']])('omits folderPath when the override maps the resource to the current folder as %j', (folderPath) => {
    const handle = resource.asset({ name: RESOURCE_TEST_CONSTANTS.ASSET_NAME, folderPath: FOLDER_PATH });
    publishOverrides({
      [`asset.${RESOURCE_TEST_CONSTANTS.ASSET_NAME}.${FOLDER_PATH}`]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME, folderPath },
    });

    expect(handle.value).toEqual({ name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME });
  });

  it('omits folderPath from value when the declaration itself uses "."', () => {
    const handle = resource.queue({ name: RESOURCE_TEST_CONSTANTS.LOCAL_QUEUE_NAME, folderPath: '.' });

    expect(handle.folderPath).toBe('.');
    expect(handle.value).toEqual({ name: RESOURCE_TEST_CONSTANTS.LOCAL_QUEUE_NAME });
  });
});

describe('kind guards', () => {
  it('each guard accepts only its own kind', () => {
    const asset = resource.asset({ name: RESOURCE_TEST_CONSTANTS.ASSET_NAME });
    const bucket = resource.bucket({ name: RESOURCE_TEST_CONSTANTS.BUCKET_NAME });
    const queue = resource.queue({ name: RESOURCE_TEST_CONSTANTS.QUEUE_NAME });
    const process = resource.process({ name: RESOURCE_TEST_CONSTANTS.PROCESS_NAME });
    const entity = resource.entity({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME });

    expect(isAssetResource(asset)).toBe(true);
    expect(isAssetResource(bucket)).toBe(false);
    expect(isBucketResource(bucket)).toBe(true);
    expect(isQueueResource(queue)).toBe(true);
    expect(isProcessResource(process)).toBe(true);
    expect(isEntityResource(entity)).toBe(true);
    expect(isEntityResource({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME })).toBe(false);
    expect(isAssetResource(RESOURCE_TEST_CONSTANTS.ASSET_NAME)).toBe(false);
    expect(isAssetResource(null)).toBe(false);
  });

  it('isConnectionResource accepts only a connection handle', () => {
    const connection = resource.connection({ id: IS_TEST_CONSTANTS.CONNECTION_ID, connector: IS_TEST_CONSTANTS.CONNECTOR_KEY });
    const asset = resource.asset({ name: RESOURCE_TEST_CONSTANTS.ASSET_NAME });

    expect(isConnectionResource(connection)).toBe(true);
    expect(isConnectionResource(asset)).toBe(false);
    expect(isAssetResource(connection)).toBe(false);
    expect(isConnectionResource({ kind: 'connection' })).toBe(false);
    expect(isConnectionResource(IS_TEST_CONSTANTS.CONNECTION_ID)).toBe(false);
    expect(isConnectionResource(null)).toBe(false);
  });
});

describe('typed declarations', () => {
  afterEach(() => {
    delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
  });

  it('withFields() returns a new frozen entity handle that keeps the name and adds the fields', () => {
    const declared = resource.entity({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME });
    const fields = { Status: field.choice(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES), Note: field.string().optional() };

    const typed = declared.withFields(fields);

    expect(typed).not.toBe(declared);
    expect(Object.isFrozen(typed)).toBe(true);
    expect(Object.keys(typed)).toEqual(['kind', 'name', 'fields', 'value']);
    expect(typed.kind).toBe('entity');
    expect(typed.name).toBe(RESOURCE_TEST_CONSTANTS.ENTITY_NAME);
    expect(typed.fields).toEqual(fields);
    expect(Object.isFrozen(typed.fields)).toBe(true);
    expect(isEntityResource(typed)).toBe(true);
    expect(Object.keys(declared)).toEqual(['kind', 'name', 'value']);
  });

  it('withArguments() keeps the process name, folder and type and defaults an omitted side to no arguments', () => {
    const declared = resource.process({
      name: RESOURCE_TEST_CONSTANTS.PROCESS_NAME,
      folderPath: FOLDER_PATH,
      type: RESOURCE_TEST_CONSTANTS.PROCESS_TYPE,
    });
    const output = { processed: field.number() };

    const typed = declared.withArguments({ output });

    expect(Object.keys(typed)).toEqual(['kind', 'name', 'folderPath', 'type', 'arguments', 'value']);
    expect(typed.folderPath).toBe(FOLDER_PATH);
    expect(typed.type).toBe(RESOURCE_TEST_CONSTANTS.PROCESS_TYPE);
    expect(typed.arguments).toEqual({ input: {}, output });
    expect(Object.isFrozen(typed.arguments)).toBe(true);
    expect(Object.isFrozen(typed.arguments.input)).toBe(true);
    expect(isProcessResource(typed)).toBe(true);
  });

  it('withItemData() keeps the queue name and folder and defaults an omitted side to no fields', () => {
    const declared = resource.queue({ name: RESOURCE_TEST_CONSTANTS.QUEUE_NAME, folderPath: FOLDER_PATH });
    const specificData = { InvoiceId: field.string() };

    const typed = declared.withItemData({ specificData });

    expect(Object.keys(typed)).toEqual(['kind', 'name', 'folderPath', 'itemData', 'value']);
    expect(typed.itemData).toEqual({ specificData, outputData: {} });
    expect(Object.isFrozen(typed.itemData)).toBe(true);
    expect(isQueueResource(typed)).toBe(true);
  });

  it('keeps the chain methods off the declaration keys and out of the typed handle', () => {
    const entity = resource.entity({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME });
    const process = resource.process({ name: RESOURCE_TEST_CONSTANTS.PROCESS_NAME });
    const queue = resource.queue({ name: RESOURCE_TEST_CONSTANTS.QUEUE_NAME });

    expect(entity.withFields).toBeTypeOf('function');
    expect(process.withArguments).toBeTypeOf('function');
    expect(queue.withItemData).toBeTypeOf('function');
    expect(Object.keys(entity)).not.toContain('withFields');
    expect(entity.withFields({})).not.toHaveProperty('withFields');
    expect(process.withArguments({})).not.toHaveProperty('withArguments');
    expect(queue.withItemData({})).not.toHaveProperty('withItemData');
  });

  it('reads overrides when value is read, not when the typed handle is created', () => {
    const typed = resource
      .queue({ name: RESOURCE_TEST_CONSTANTS.QUEUE_NAME, folderPath: FOLDER_PATH })
      .withItemData({ specificData: { InvoiceId: field.string() } });

    publishOverrides({
      [`queue.${RESOURCE_TEST_CONSTANTS.QUEUE_NAME}.${FOLDER_PATH}`]: {
        name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
      },
    });

    expect(typed.value).toEqual({ name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME, folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH });
  });

  it.each([
    ['entity', () => resource.entity({ name: RESOURCE_TEST_CONSTANTS.ENTITY_NAME }).withFields({}), `entity.${RESOURCE_TEST_CONSTANTS.ENTITY_NAME}`],
    ['process', () => resource.process({ name: RESOURCE_TEST_CONSTANTS.PROCESS_NAME, folderPath: FOLDER_PATH }).withArguments({}), `process.${RESOURCE_TEST_CONSTANTS.PROCESS_NAME}.${FOLDER_PATH}`],
  ] as const)('a typed %s handle resolves the same override key as its plain declaration', (_kind, build, key) => {
    publishOverrides({ [key]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME } });

    expect(build().value.name).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
  });

  it('keeps the literal connector key on a connection handle', () => {
    const connection = resource.connection({ id: IS_TEST_CONSTANTS.CONNECTION_ID, connector: IS_TEST_CONSTANTS.CONNECTOR_KEY });

    expect(connection.connector).toBe(IS_TEST_CONSTANTS.CONNECTOR_KEY);
  });
});
