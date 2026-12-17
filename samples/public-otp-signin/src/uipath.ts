import { UiPath } from '@uipath/uipath-typescript/core'
import { Jobs } from '@uipath/uipath-typescript/jobs'
import { Processes } from '@uipath/uipath-typescript/processes'

// No UiPath login: once the app is deployed as public (or run with UIPATH_PUBLIC_APP=true), initialize()
// opens an anonymous session. The visitor's own sign-in happens in the SignIn function.
export const sdk = new UiPath()

export const processes = new Processes(sdk)
export const jobs = new Jobs(sdk)

// The same name and folder as in bindings_v2.json. A resource that isn't declared there is refused.
export const FOLDER = 'Shared'
export const SIGN_IN_PROCESS = 'SignIn'
