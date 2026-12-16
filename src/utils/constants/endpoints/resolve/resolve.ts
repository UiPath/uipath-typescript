import { RESOLVE_BASE } from '@/utils/constants/endpoints/base';

const BASE = RESOLVE_BASE + '/api/coded-apps/v1';
const conversation = (id: string) => BASE + '/conversations/' + id;

export const RESOLVE_ENDPOINTS = {
  CREATE: (agentId: string) => BASE + '/agents/' + agentId + '/conversations',
  CONVERSATION: conversation,
  MESSAGES: (id: string) => conversation(id) + '/messages',
  REPLIES: (id: string) => conversation(id) + '/replies',
  TURN: (id: string) => conversation(id) + '/turn',
} as const;
