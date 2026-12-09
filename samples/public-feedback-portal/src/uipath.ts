import { UiPath } from '@uipath/uipath-typescript/core'
import { Buckets } from '@uipath/uipath-typescript/buckets'
import { Entities } from '@uipath/uipath-typescript/entities'
import { Jobs } from '@uipath/uipath-typescript/jobs'
import { Processes } from '@uipath/uipath-typescript/processes'

// No sign-in code: once the app is deployed as public (or run with UIPATH_PUBLIC_APP=true),
// initialize() opens a session for the visitor instead of redirecting to the UiPath login.
export const sdk = new UiPath()

export const entities = new Entities(sdk)
export const buckets = new Buckets(sdk)
export const processes = new Processes(sdk)
export const jobs = new Jobs(sdk)

// The same names and folders as in bindings_v2.json. A resource that isn't declared there is refused.
export const FOLDER = 'Shared'
export const FEEDBACK_ENTITY = 'Feedback'
export const ANNOUNCEMENTS_ENTITY = 'Announcements'
export const SCREENSHOTS_BUCKET = 'FeedbackScreenshots'
export const TRIAGE_PROCESS = 'TriageFeedback'
