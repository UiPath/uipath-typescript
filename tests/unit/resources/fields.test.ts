import { describe, it, expect } from 'vitest';
import { field } from '@/resources';
import { RESOURCE_TEST_CONSTANTS } from '@tests/utils/constants/resources';

describe('field builders', () => {
  it.each([
    ['string', field.string()],
    ['number', field.number()],
    ['boolean', field.boolean()],
    ['date', field.date()],
    ['datetime', field.datetime()],
    ['uuid', field.uuid()],
    ['file', field.file()],
    ['autoNumber', field.autoNumber()],
    ['unknown', field.unknown()],
  ] as const)('field.%s() describes a required field of that kind', (kind, built) => {
    expect(built.kind).toBe(kind);
    expect(built.isOptional).toBe(false);
    expect(Object.isFrozen(built)).toBe(true);
  });

  it('optional() returns a new frozen optional field and leaves the original required', () => {
    const required = field.string();

    const optional = required.optional();

    expect(optional).not.toBe(required);
    expect(optional.kind).toBe('string');
    expect(optional.isOptional).toBe(true);
    expect(Object.isFrozen(optional)).toBe(true);
    expect(required.isOptional).toBe(false);
  });

  it('field.choice() keeps the option numbers, frozen, through optional()', () => {
    const status = field.choice(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES);

    expect(status.kind).toBe('choice');
    expect(status.values).toEqual(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES);
    expect(status.values).not.toBe(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES);
    expect(Object.isFrozen(status.values)).toBe(true);
    expect(status.values.Approved).toBe(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES.Approved);
    expect(status.optional().values).toEqual(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES);
  });

  it('field.choices() describes a multiple-choice field', () => {
    const tags = field.choices(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES).optional();

    expect(tags.kind).toBe('choices');
    expect(tags.isOptional).toBe(true);
    expect(tags.values).toEqual(RESOURCE_TEST_CONSTANTS.CHOICE_VALUES);
  });

  it('field.enum() keeps the allowed strings in order', () => {
    const priority = field.enum(...RESOURCE_TEST_CONSTANTS.ENUM_VALUES);

    expect(priority.kind).toBe('enum');
    expect(priority.values).toEqual(RESOURCE_TEST_CONSTANTS.ENUM_VALUES);
    expect(Object.isFrozen(priority.values)).toBe(true);
  });

  it('field.relationship() records the related entity only when given', () => {
    expect(field.relationship(RESOURCE_TEST_CONSTANTS.RELATED_ENTITY_NAME).entity).toBe(RESOURCE_TEST_CONSTANTS.RELATED_ENTITY_NAME);
    expect(field.relationship()).not.toHaveProperty('entity');
    expect(field.relationship().optional().kind).toBe('relationship');
  });

  it('field.object() and field.array() nest other fields', () => {
    const item = field.string();
    const address = field.object({ city: item, lines: field.array(item).optional() });

    expect(address.kind).toBe('object');
    expect(Object.isFrozen(address.shape)).toBe(true);
    expect(address.shape.city).toBe(item);
    expect(address.shape.lines.kind).toBe('array');
    expect(address.shape.lines.item).toBe(item);
    expect(address.shape.lines.isOptional).toBe(true);
  });
});
