import { CheckCircle2, Megaphone, MessageSquare } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, AlertDescription } from '@uipath/apollo-wind/components/ui/alert'
import { Badge } from '@uipath/apollo-wind/components/ui/badge'
import { Button } from '@uipath/apollo-wind/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@uipath/apollo-wind/components/ui/card'
import { EmptyState } from '@uipath/apollo-wind/components/ui/empty-state'
import { Input } from '@uipath/apollo-wind/components/ui/input'
import { Label } from '@uipath/apollo-wind/components/ui/label'
import { Spinner } from '@uipath/apollo-wind/components/ui/spinner'
import { Textarea } from '@uipath/apollo-wind/components/ui/textarea'
import { ThemeToggle } from './components/Theme'
import { getFeedback, listAnnouncements, submitFeedback, type Announcement, type Feedback } from './feedback'
import { sdk } from './uipath'

// The ids this visitor sent. The session that can read them back ends with the browser session too.
const SENT_KEY = 'feedback-portal:sent'
const readSentIds = (): string[] => JSON.parse(sessionStorage.getItem(SENT_KEY) ?? '[]')

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [sent, setSent] = useState<Feedback[]>([])

  useEffect(() => {
    sdk
      .initialize()
      .then(() => Promise.all([listAnnouncements(), Promise.all(readSentIds().map(getFeedback))]))
      .then(([announcementList, sentList]) => {
        setAnnouncements(announcementList)
        setSent(sentList)
      })
      .catch(err => setError(errorMessage(err)))
      .finally(() => setReady(true))
  }, [])

  const onSent = (feedback: Feedback) => {
    sessionStorage.setItem(SENT_KEY, JSON.stringify([feedback.id, ...readSentIds()]))
    setSent(previous => [feedback, ...previous])
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
          <h1 className="truncate text-base font-semibold">Feedback Portal</h1>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
        <p className="text-muted-foreground">Tell us what works and what doesn't. No account needed.</p>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!ready ? (
          <div className="flex justify-center py-12">
            <Spinner label="Loading…" showLabel />
          </div>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-primary" /> Announcements
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {announcements.length === 0 && (
                  <EmptyState size="compact" title="Nothing new right now" />
                )}
                {announcements.map(item => (
                  <div key={item.id} className="space-y-1">
                    <p className="font-medium">{item.title}</p>
                    <p className="text-sm text-muted-foreground">{item.body}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <FeedbackForm onSent={onSent} />

            {sent.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Sent this visit</CardTitle>
                  <CardDescription>Only you can see these, until you close the browser.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {sent.map(item => (
                    <div key={item.id} className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{item.title}</p>
                        <Badge variant="secondary">{item.reference ?? 'Reference pending'}</Badge>
                        {item.screenshotPath && <Badge variant="outline">Screenshot</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">{item.message}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function FeedbackForm({ onSent }: { onSent: (feedback: Feedback) => void }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()
  const [confirmation, setConfirmation] = useState<Feedback>()

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const screenshot = data.get('screenshot')
    setSending(true)
    setError(undefined)
    setConfirmation(undefined)
    try {
      const feedback = await submitFeedback({
        title: String(data.get('title')),
        message: String(data.get('message')),
        screenshot: screenshot instanceof File && screenshot.size > 0 ? screenshot : undefined,
      })
      setConfirmation(feedback)
      onSent(feedback)
      form.reset()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Send feedback</CardTitle>
        <CardDescription>Don't include personal details. Anyone with this page's link can use it.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input id="title" name="title" required maxLength={100} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="message">Message</Label>
            <Textarea id="message" name="message" required rows={4} maxLength={2000} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="screenshot">Screenshot (optional)</Label>
            <Input id="screenshot" name="screenshot" type="file" accept="image/*" />
          </div>
          <Button type="submit" disabled={sending}>
            {sending ? 'Sending…' : 'Send'}
          </Button>
        </form>
        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {confirmation && (
          <Alert variant="success" className="mt-4">
            <CheckCircle2 className="h-4 w-4" />
            <AlertDescription>
              Thanks! {confirmation.reference
                ? <>Your reference number is <strong>{confirmation.reference}</strong>.</>
                : 'Your reference number is on its way.'}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

export default App
