import { track } from '@/core/telemetry';
import { ServerError, ValidationError } from '@/core/errors';
import { FormTriggerMap } from '@/models/orchestrator/form-triggers.constants';
import type { RawFormTriggerSchema } from '@/models/orchestrator/form-triggers.internal-types';
import type { FormTriggerServiceModel } from '@/models/orchestrator/form-triggers.models';
import type { FormTriggerGetSchemaResponse } from '@/models/orchestrator/form-triggers.types';
import { FORM_TRIGGER_ENDPOINTS } from '@/utils/constants/endpoints';
import { pascalToCamelCaseKeys, transformData } from '@/utils/transform';
import { GUID_REGEX } from '@/utils/validation/guid';
import { BaseService } from '@/services/base';

/**
 * Service for reading published UiPath Form Triggers.
 *
 * This service is not folder-scoped — no folder headers are sent on requests.
 *
 * @internal
 */
export class FormTriggerService extends BaseService implements FormTriggerServiceModel {
  /** @internal */
  @track('FormTriggers.GetSchemaByKey')
  async getSchemaByKey(key: string): Promise<FormTriggerGetSchemaResponse> {
    const trimmedKey = key?.trim();
    if (!trimmedKey || !GUID_REGEX.test(trimmedKey)) {
      throw new ValidationError({ message: 'FormTriggers.getSchemaByKey: key must be a GUID.' });
    }

    const response = await this.get<Record<string, unknown>>(FORM_TRIGGER_ENDPOINTS.GET_SCHEMA(trimmedKey));

    const { '@odata.context': _odataContext, formDefinition, ...schema } =
      pascalToCamelCaseKeys(response.data) as RawFormTriggerSchema & { '@odata.context'?: string };

    return {
      ...(transformData(schema, FormTriggerMap) as unknown as Omit<FormTriggerGetSchemaResponse, 'formDefinition'>),
      entryPointPath: schema.entryPointPath ?? null,
      inputArguments: schema.inputArguments ?? null,
      // Parsed but not case-converted: the form's keys are its author's.
      formDefinition: parseFormDefinition(formDefinition),
    };
  }
}

function parseFormDefinition(formDefinition: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(formDefinition);
  } catch {
    parsed = undefined;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ServerError({
      message: 'Failed to parse the Form Trigger form definition as a JSON object', statusCode: 200,
    });
  }
  return parsed as Record<string, unknown>;
}
