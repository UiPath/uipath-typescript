import { CheckCircle2, KeyRound, LogOut, Mail } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@uipath/apollo-wind/components/ui/alert'
import { Button } from '@uipath/apollo-wind/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@uipath/apollo-wind/components/ui/card'
import { Input } from '@uipath/apollo-wind/components/ui/input'
import { Label } from '@uipath/apollo-wind/components/ui/label'
import { Spinner } from '@uipath/apollo-wind/components/ui/spinner'
import { ThemeToggle } from './components/Theme'
import {
  clearSession,
  getProfile,
  loadSession,
  saveSession,
  sendCode,
  verifyCode,
  type AuthError,
  type Session,
} from './auth'
import { sdk } from './uipath'

// Visitors see plain messages; errors from the SDK can name internal services, so they go to the console.
const MESSAGES: Record<AuthError | 'failed', string> = {
  invalid_request: 'Enter a valid email address.',
  invalid_code: "That code didn't work. Check it, or ask for a new one.",
  signed_out: 'Your sign-in has ended. Sign in again.',
  unavailable: "We couldn't send the code right now. Try again in a minute.",
  failed: 'Something went wrong. Try again.',
}

function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()
  const [session, setSession] = useState<Session | undefined>(loadSession)

  useEffect(() => {
    sdk
      .initialize()
      .catch(err => {
        console.error('Could not start the app', err)
        setError("The app couldn't load. Refresh the page to try again.")
      })
      .finally(() => setReady(true))
  }, [])

  const signOut = () => {
    clearSession()
    setSession(undefined)
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <KeyRound className="h-5 w-5 shrink-0 text-primary" />
          <h1 className="truncate text-base font-semibold">Customer Portal</h1>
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
            <Spinner label="Loading…" showLabel />
          </div>
        ) : session ? (
          <SignedIn session={session} onSignedOut={signOut} />
        ) : (
          <SignIn
            onSignedIn={next => {
              saveSession(next)
              setSession(next)
            }}
          />
        )}
      </main>
    </div>
  )
}

function SignIn({ onSignedIn }: { onSignedIn: (session: Session) => void }) {
  const [email, setEmail] = useState('')
  const [challenge, setChallenge] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await work()
    } catch (err) {
      console.error('Sign-in failed', err)
      setError(MESSAGES.failed)
    } finally {
      setBusy(false)
    }
  }

  const onEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    run(async () => {
      const result = await sendCode(email)
      if (result.challenge) setChallenge(result.challenge)
      else setError(MESSAGES[result.error ?? 'failed'])
    })
  }

  const onCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get('code'))
    run(async () => {
      const result = await verifyCode(challenge!, code)
      if (result.session) onSignedIn(result.session)
      else setError(MESSAGES[result.error ?? 'failed'])
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          {challenge
            ? `If ${email} can sign in, we've sent it an 8-digit code. It works for 10 minutes.`
            : "No password needed. We'll email you a code."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!challenge ? (
          <form key="email" className="space-y-4" onSubmit={onEmail}>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={event => setEmail(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              <Mail className="mr-2 h-4 w-4" />
              {busy ? 'Sending…' : 'Email me a code'}
            </Button>
          </form>
        ) : (
          <form key="code" className="space-y-4" onSubmit={onCode}>
            <div className="space-y-2">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 \-]{8,10}"
                required
                maxLength={10}
                autoFocus
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Checking…' : 'Sign in'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              className="w-full"
              onClick={() => {
                setChallenge(undefined)
                setError(undefined)
              }}
            >
              Use another email
            </Button>
          </form>
        )}
        {busy && <p className="mt-4 text-sm text-muted-foreground">This takes a few seconds.</p>}
        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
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
      if (user) setChecked(user.email)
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
        <CardTitle>Welcome</CardTitle>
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
