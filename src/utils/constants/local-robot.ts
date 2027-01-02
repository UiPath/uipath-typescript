/**
 * Local robot (UiPath Assistant) constants
 */

/** Assistant's default port, as in Robot.js 1.3.3 (`Constants.DEFAULT_PORT`) */
export const DEFAULT_ASSISTANT_PORT = 2323;

/** Header and localStorage key of this site's Assistant token, as in Robot.js 1.3.3 (`Constants.UIPATH_TOKEN`) */
export const ASSISTANT_TOKEN_KEY = 'uipathToken';

/** How long the Assistant check waits for an answer */
export const ASSISTANT_CHECK_TIMEOUT_MS = 3_000;

/** How long to wait for the robot's process list, which waits on the consent prompt when the site isn't approved */
export const CONSENT_TIMEOUT_MS = 20_000;

/** Prefix of the default logger's messages */
export const LOCAL_ROBOT_LOG_PREFIX = '[local-robot]';
