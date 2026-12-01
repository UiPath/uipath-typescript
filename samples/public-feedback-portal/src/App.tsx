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
import { getFeedback, getReference, listAnnouncements, submitFeedback, type Announcement, type Feedback } from './feedback'
import { sdk } from './uipath'

// What this visitor sent: the record id, the job key, and the reference once the job returns it. Kept for
// every tab of this browser. Only the visitor session that added a record can read it, and that session expires.
const SENT_KEY = 'feedback-portal:sent'
type SentEntry = { id: string; jobKey?: string; reference?: string }
const readSent = (): SentEntry[] => JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]')
const writeSent = (entries: SentEntry[]) => localStorage.setItem(SENT_KEY, JSON.stringify(entries))

// A new or expired session gets 404 or 403 for earlier records, so those are dropped from the list.
// Other errors (a network blip) keep the entry for the next load.
const gone = (result: PromiseSettledResult<Feedback>) =>
  result.status === 'rejected' && [403, 404].includes(result.reason?.statusCode)

async function loadSent(): Promise<Feedback[]> {
  const entries = readSent()
  const results = await Promise.allSettled(entries.map(entry => getFeedback(entry.id)))
  writeSent(entries.filter((_, i) => !gone(results[i])))
  return entries.flatMap((entry, i) => {
    const result = results[i]
    return result.status === 'fulfilled' ? [{ ...result.value, ...entry }] : []
  })
}

function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [sent, setSent] = useState<Feedback[]>([])

  useEffect(() => {
    sdk
      .initialize()
      .then(() => Promise.all([listAnnouncements(), loadSent()]))
      .then(([announcementList, sentList]) => {
        setAnnouncements(announcementList)
        setSent(sentList)
        sentList.forEach(fetchReference)
      })
      .catch(err => {
        // Visitors see a plain message; the SDK's error can name internal services, so it goes to the console.
        console.error('Could not load the portal', err)
        setError("The portal couldn't load. Refresh the page to try again.")
      })
      .finally(() => setReady(true))
  }, [])

  // The reference is not saved on the record. It comes from the job's output, and is kept with the id.
  function fetchReference({ id, jobKey, reference }: Feedback) {
    if (!jobKey || reference) return
    getReference(jobKey).then(found => {
      if (!found) return
      writeSent(readSent().map(entry => (entry.id === id ? { ...entry, reference: found } : entry)))
      setSent(previous => previous.map(item => (item.id === id ? { ...item, reference: found } : item)))
    })
  }

  const onSent = (feedback: Feedback) => {
    writeSent([{ id: feedback.id, jobKey: feedback.jobKey }, ...readSent()])
    setSent(previous => [feedback, ...previous])
    fetchReference(feedback)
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
                  <CardTitle>You sent</CardTitle>
                  <CardDescription>Only this browser can see these, for a few hours.</CardDescription>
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
  const [sentOk, setSentOk] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const screenshot = data.get('screenshot')
    setSending(true)
    setError(undefined)
    setSentOk(false)
    try {
      const feedback = await submitFeedback({
        title: String(data.get('title')),
        message: String(data.get('message')),
        screenshot: screenshot instanceof File && screenshot.size > 0 ? screenshot : undefined,
      })
      setSentOk(true)
      onSent(feedback)
      form.reset()
    } catch (err) {
      console.error('Could not send feedback', err)
      setError("Your feedback wasn't sent. Please try again.")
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
        {sentOk && (
          <Alert variant="success" className="mt-4">
            <CheckCircle2 className="h-4 w-4" />
            <AlertDescription>Thanks! Your reference number appears below once it's ready.</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

export default App
