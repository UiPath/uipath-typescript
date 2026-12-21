import { FOLDER, SIGN_IN_PROCESS, jobs, processes } from './uipath'

export type AuthError = 'invalid_request' | 'not_allowed' | 'signed_out' | 'unavailable'

export interface User {
  email: string
  name?: string
}

export interface Session {
  token: string
  expiresAt: string
  user: User
}

interface AuthOutput {
  ok: boolean
  error?: AuthError
  token?: string
  expiresAt?: string
  user?: User
}

type AuthInput = { action: 'signIn'; idToken: string } | { action: 'profile'; token: string }

// getOutput returns null until the job has written its output.
const isAuthOutput = (output: Record<string, unknown> | null): output is Record<string, unknown> & AuthOutput =>
  typeof output?.ok === 'boolean'

// Thrown when the job doesn't answer: it faulted, or the platform is slow. The function's own answers
// (an account that isn't allowed, an expired sign-in) come back as `error`.
export class AuthUnavailableError extends Error {}

// Starts the SignIn function and waits for its output. SignIn is in `session` mode, so only this
// browser session can read the output, which is how the session token reaches only this visitor.
// Public calls are rate limited, so the polling backs off.
async function runAuth(input: AuthInput): Promise<AuthOutput> {
  const [job] = await processes.start(
    { name: SIGN_IN_PROCESS },
    { folderPath: FOLDER, inputArguments: JSON.stringify(input) },
  )
  const delays = [1000, 1000, 2000, 2000, 3000, 3000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000]
  for (const delay of delays) {
    await new Promise(resolve => setTimeout(resolve, delay))
    const output = await jobs.getOutput(job.key).catch((error: unknown) => {
      console.warn(error)
      return null
    })
    if (isAuthOutput(output)) return output
  }
  throw new AuthUnavailableError('The sign-in service did not answer in time.')
}

/** Trades Microsoft's ID token for the app's session token. */
export async function signIn(idToken: string): Promise<{ session?: Session; error?: AuthError }> {
  const { ok, token, expiresAt, user, error } = await runAuth({ action: 'signIn', idToken })
  return ok && token && expiresAt && user ? { session: { token, expiresAt, user } } : { error: error ?? 'not_allowed' }
}

/** A protected call: the function checks the token and answers for that user only. */
export async function getProfile(token: string): Promise<{ user?: User; error?: AuthError }> {
  const { user, error } = await runAuth({ action: 'profile', token })
  return { user, error }
}

// The session lives in sessionStorage: it ends with the tab, like the platform's own visitor session.
const SESSION_KEY = 'microsoft-signin:session'

export function loadSession(): Session | undefined {
  const raw = sessionStorage.getItem(SESSION_KEY)
  if (!raw) return undefined
  try {
    const session = JSON.parse(raw) as Session
    if (Date.parse(session.expiresAt) > Date.now()) return session
  } catch (error) {
    console.warn('Could not restore the session from storage', error)
  }
  sessionStorage.removeItem(SESSION_KEY)
  return undefined
}

export const saveSession = (session: Session) => sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
export const clearSession = () => sessionStorage.removeItem(SESSION_KEY)
