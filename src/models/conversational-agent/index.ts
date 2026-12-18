/**
 * Conversational Agent Types
 *
 * This module exports all types for the Conversational Agent functionality.
 * Types are organized per service in subfolders.
 */

// ==================== Conversation Types (includes shared, core, events) ====================
// All conversation-related types including IDs, data models, and WebSocket events
export * from './conversations';

// ==================== Per-Service Types ====================
// Agent service types and models
export * from './agents';

// User service types and models
export * from './user';

// Connection types
export * from './connections';

// Local robot types (the helper itself is in the `local-robot` subpath)
export * from './local-robot';

// ==================== Feature Types ====================
// Feature flags
export * from './feature-flags.types';

// Main service model
export * from './conversational-agent.models';
export * from './conversational-agent.types';
