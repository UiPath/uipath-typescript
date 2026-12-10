import { readyMadeService } from '@/services/ready-made-service';
import { track } from '../../core/telemetry';
import { ValidationError } from '../../core/errors';
import type {
  AgentHubChatCompletionOptions,
  AgentHubChatCompletionResponse,
  AgentHubChatMessage,
} from '../../models/agenthub/agenthub.types';
import type { RawAgentHubChatCompletionResponse } from '../../models/agenthub/agenthub.internal-types';
import type { AgentHubServiceModel } from '../../models/agenthub/agenthub.models';
import { AGENTHUB_ENDPOINTS } from '../../utils/constants/endpoints';
import { LLM_GATEWAY_MODEL_NAME } from '../../utils/constants/headers';
import { camelToSnakeCaseKeys, snakeToCamelCaseKeys } from '../../utils/transform';
import { BaseService } from '../base';

/**
 * Service for AgentHub LLM gateway chat completions (non-streaming).
 */
export class AgentHubService extends BaseService implements AgentHubServiceModel {
  @track('AgentHub.CreateChatCompletion')
  async createChatCompletion(
    model: string,
    messages: AgentHubChatMessage[],
    options: AgentHubChatCompletionOptions = {},
  ): Promise<AgentHubChatCompletionResponse> {
    if (!model) {
      throw new ValidationError({ message: 'model is required for createChatCompletion' });
    }
    if (!messages?.length) {
      throw new ValidationError({ message: 'messages must not be empty for createChatCompletion' });
    }

    // Tool `parameters` is caller-defined JSON Schema — leave it verbatim so
    // recursive snake_case conversion cannot rewrite schema property names.
    const { tools, signal, ...generation } = options;
    const body = camelToSnakeCaseKeys({ model, messages, ...generation });
    if (tools !== undefined) {
      body.tools = tools;
    }

    const response = await this.post<RawAgentHubChatCompletionResponse>(
      AGENTHUB_ENDPOINTS.CREATE_CHAT_COMPLETION,
      body,
      {
        headers: { [LLM_GATEWAY_MODEL_NAME]: model },
        signal,
      },
    );
    return snakeToCamelCaseKeys(response.data) as AgentHubChatCompletionResponse;
  }
}

/**
 * Ready-made AgentHub service. In a UiPath coded function, each call acts for the invocation
 * that makes it; elsewhere, it uses the configuration that `new UiPath()` loads.
 */
export const agentHub = /*#__PURE__*/ readyMadeService(AgentHubService);
