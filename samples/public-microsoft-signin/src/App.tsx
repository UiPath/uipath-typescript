import { CheckCircle2, KeyRound, LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertDescription } from '@uipath/apollo-wind/components/ui/alert'
import { Button } from '@uipath/apollo-wind/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@uipath/apollo-wind/components/ui/card'
import { Spinner } from '@uipath/apollo-wind/components/ui/spinner'
import { ThemeToggle } from './components/Theme'
import { clearSession, getProfile, loadSession, saveSession, signIn, type AuthError, type Session } from './auth'
import { clearMicrosoftAccount, completeMicrosoftSignIn, isConfigured, startMicrosoftSignIn } from './microsoft'
import { sdk } from './uipath'

// Visitors see plain messages; errors from the SDK or MSAL can name internal services, so they go to the console.
const MESSAGES: Record<AuthError | 'failed', string> = {
  invalid_request: 'Something went wrong. Try again.',
  not_allowed: "This account can't sign in here. Try another Microsoft account.",
  signed_out: 'Your sign-in has ended. Sign in again.',
  unavailable: "We couldn't check your account right now. Try again in a minute.",
  failed: 'Something went wrong. Try again.',
}

function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()
  const [session, setSession] = useState<Session | undefined>(loadSession)

  useEffect(() => {
    // Coming back from Microsoft, the page has an ID token. The SignIn function checks it and returns the
    // app's own session token: the ID token alone is never trusted by anything but that function.
    Promise.all([sdk.initialize(), completeMicrosoftSignIn()])
      .then(async ([, idToken]) => {
        if (!idToken) return
        const result = await signIn(idToken)
        if (result.session) {
          saveSession(result.session)
          setSession(result.session)
        } else {
          setError(MESSAGES[result.error ?? 'failed'])
        }
      })
      .catch(err => {
        console.error('Sign-in failed', err)
        setError(MESSAGES.failed)
      })
      .finally(() => setReady(true))
  }, [])

  const signOut = () => {
    clearSession()
    setSession(undefined)
    clearMicrosoftAccount().catch(err => console.warn('Could not clear the Microsoft account', err))
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <KeyRound className="h-5 w-5 shrink-0 text-primary" />
          <h1 className="truncate text-base font-semibold">Partner Portal</h1>
        </div>
        <div className="flex items-center gap-2">
          {session && (
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </Button>
          )}
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-10">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!ready ? (
          <div className="flex justify-center py-12">
            <Spinner label="Signing in…" showLabel />
          </div>
        ) : session ? (
          <SignedIn session={session} onSignedOut={signOut} />
        ) : (
          <SignIn />
        )}
      </main>
    </div>
  )
}

function SignIn() {
  const [busy, setBusy] = useState(false)

  if (!isConfigured()) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Sign-in isn't set up yet: set VITE_ENTRA_CLIENT_ID and rebuild the app.</AlertDescription>
      </Alert>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Use your work, school or personal Microsoft account.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          className="w-full"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            startMicrosoftSignIn().catch(err => {
              console.error('Could not start the Microsoft sign-in', err)
              setBusy(false)
            })
          }}
        >
          {busy ? 'Opening Microsoft…' : 'Sign in with Microsoft'}
        </Button>
      </CardContent>
    </Card>
  )
}

function SignedIn({ session, onSignedOut }: { session: Session; onSignedOut: () => void }) {
  const [checked, setChecked] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  // The protected call: the function checks the token before it answers. Your own functions do the same
  // before they read or change anything for this user.
  const check = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const { user, error: refused } = await getProfile(session.token)
      if (user) setChecked(user.name ?? user.email)
      else if (refused === 'signed_out') onSignedOut()
      else setError(MESSAGES.failed)
    } catch (err) {
      console.error('The protected call failed', err)
      setError(MESSAGES.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome{session.user.name ? `, ${session.user.name}` : ''}</CardTitle>
        <CardDescription>
          You're signed in as {session.user.email} until {new Date(session.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Start your own pages here. Every call that reads or changes this visitor's data goes through a
          function that checks the session token first.
        </p>
        <Button variant="outline" onClick={check} disabled={busy}>
          {busy ? 'Checking…' : 'Make a protected call'}
        </Button>
        {checked && (
          <Alert variant="success">
            <CheckCircle2 className="h-4 w-4" />
            <AlertDescription>The function checked your token and answered for {checked}.</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

export default App
