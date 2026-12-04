/**
 * UiPath TypeScript SDK Telemetry
 *
 * Constructs the SDK's own `TelemetryClient` and binds the SDK-local
 * `track` / `trackEvent` to it. Each consumer of `@uipath/core-telemetry`
 * does this independently, so events carry their own consumer's identity
 * and tenant context.
 */

import {
    createTrack,
    createTrackEvent,
    getOrCreateClient,
} from '@uipath/core-telemetry';
import type { TelemetryContext } from '@uipath/core-telemetry';

import { CLOUD_ROLE_NAME } from './constants';

// Keyed by `CLOUD_ROLE_NAME` so every SDK subpath bundle resolves to the
// same `TelemetryClient` instance at runtime. A single `initialize(...)`
// from the `UiPath` constructor therefore wires up `@track` decorators
// across every subpath bundle (`assets`, `feedback`, `tasks`, …).
const sdkClient = getOrCreateClient(CLOUD_ROLE_NAME);

export const track = createTrack(sdkClient);
export const trackEvent = createTrackEvent(sdkClient);

export const telemetryClient = {
    // This build sends no telemetry: the shared connection string reports to commercial Azure,
    // and this build serves a government cloud. An uninitialized client drops every event.
    initialize(_context?: TelemetryContext): void {},
};
