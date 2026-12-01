import { useEffect, useState, type FormEvent } from 'react'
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
    <main>
      <header>
        <h1>Feedback Portal</h1>
        <p className="muted">Tell us what works and what doesn't. No account needed.</p>
      </header>

      {error && <p className="error">{error}</p>}
      {!ready && <p className="muted">Loading…</p>}

      {ready && (
        <>
          <section>
            <h2>Announcements</h2>
            {announcements.length === 0 && <p className="muted">Nothing new right now.</p>}
            {announcements.map(item => (
              <article key={item.id} className="card">
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </section>

          <FeedbackForm onSent={onSent} />

          {sent.length > 0 && (
            <section>
              <h2>Sent this visit</h2>
              {sent.map(item => (
                <article key={item.id} className="card">
                  <h3>{item.title}</h3>
                  <p>{item.message}</p>
                  <p className="muted">
                    Reference: <strong>{item.reference ?? 'pending'}</strong>
                    {item.screenshotPath && ' · screenshot attached'}
                  </p>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </main>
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
    <section>
      <h2>Send feedback</h2>
      <p className="muted">Don't include personal details. Anyone with this page's link can use it.</p>
      <form className="card" onSubmit={onSubmit}>
        <label>
          Title
          <input name="title" required maxLength={100} />
        </label>
        <label>
          Message
          <textarea name="message" required rows={4} maxLength={2000} />
        </label>
        <label>
          Screenshot (optional)
          <input name="screenshot" type="file" accept="image/*" />
        </label>
        <button type="submit" disabled={sending}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {confirmation && (
        <p className="success">
          Thanks! Your reference number is <strong>{confirmation.reference ?? 'on its way'}</strong>.
        </p>
      )}
    </section>
  )
}

export default App
