import { PublicClientApplication } from '@azure/msal-browser'

// The visitor signs in with your own Entra app registration (a single-page application). Its client id
// is not a secret. Set both values in .env.local to run locally, and in .env.production.local before
// `npm run build` for a deployment.
const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID as string | undefined
// `common` lets work, school and personal Microsoft accounts sign in. Use
// https://login.microsoftonline.com/<tenant id> for one organization only.
const authority = (import.meta.env.VITE_ENTRA_AUTHORITY as string | undefined) ?? 'https://login.microsoftonline.com/common'

// Microsoft sends the visitor back to the app's own address, which must be a redirect URI of the
// app registration, for example https://<org>.uipath.host/<routing name>/.
const redirectUri = new URL('./', document.baseURI).href

const msal = clientId
  ? new PublicClientApplication({
      auth: { clientId, authority, redirectUri },
      cache: { cacheLocation: 'sessionStorage' },
    })
  : undefined

export const isConfigured = () => msal !== undefined

/** Finishes a sign-in that is coming back from Microsoft. Returns its ID token, or undefined. */
export async function completeMicrosoftSignIn(): Promise<string | undefined> {
  if (!msal) return undefined
  await msal.initialize()
  const result = await msal.handleRedirectPromise()
  return result?.idToken || undefined
}

/** Sends the visitor to Microsoft to sign in. They come back to this page. */
export async function startMicrosoftSignIn(): Promise<void> {
  if (!msal) throw new Error('VITE_ENTRA_CLIENT_ID is not set.')
  await msal.loginRedirect({ scopes: ['openid', 'profile', 'email'], prompt: 'select_account' })
}

/** Forgets the Microsoft account in this tab, without signing it out of Microsoft everywhere. */
export async function clearMicrosoftAccount(): Promise<void> {
  await msal?.clearCache()
}
