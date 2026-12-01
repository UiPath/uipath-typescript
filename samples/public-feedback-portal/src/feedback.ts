import type { EntityRecord } from '@uipath/uipath-typescript/entities'
import {
  ANNOUNCEMENTS_ENTITY,
  FEEDBACK_ENTITY,
  FOLDER,
  SCREENSHOTS_BUCKET,
  TRIAGE_PROCESS,
  buckets,
  entities,
  jobs,
  processes,
} from './uipath'

export interface Announcement {
  id: string
  title: string
  body: string
}

export interface Feedback {
  id: string
  title: string
  message: string
  screenshotPath?: string
  reference?: string
}

export interface FeedbackInput {
  title: string
  message: string
  screenshot?: File
}

const toFeedback = (record: EntityRecord): Feedback => ({
  id: record.Id,
  title: record.title,
  message: record.message,
  screenshotPath: record.screenshotPath || undefined,
  reference: record.reference || undefined,
})

// Announcements is in `all` mode: every visitor reads the same records, so it can be listed.
export async function listAnnouncements(): Promise<Announcement[]> {
  const { items } = await entities.getRecordsByName(ANNOUNCEMENTS_ENTITY, { pageSize: 20 })
  return items.map(record => ({ id: record.Id, title: record.title, body: record.body }))
}

// Feedback is in `session` mode: a visitor reads back only the records they added, one by one.
// Listing it is refused, so the app keeps the ids it created.
export async function getFeedback(id: string): Promise<Feedback> {
  return toFeedback(await entities.getRecordByName(FEEDBACK_ENTITY, id))
}

export async function submitFeedback({ title, message, screenshot }: FeedbackInput): Promise<Feedback> {
  // The bucket stores the upload under a new name, so a visitor never overwrites another file.
  const screenshotPath = screenshot
    ? (await buckets.uploadFile({ name: SCREENSHOTS_BUCKET }, screenshot.name, screenshot, { folderPath: FOLDER })).path
    : undefined

  const record = await entities.insertRecord({ name: FEEDBACK_ENTITY }, { title, message, screenshotPath })

  // A public app can only add records. Anything more (triage, a ticket in another system, an
  // email to the team, updating the record) runs in a process the app starts.
  const [job] = await processes.start(
    { name: TRIAGE_PROCESS },
    { folderPath: FOLDER, inputArguments: JSON.stringify({ recordId: record.Id, title, message }) },
  )
  // The feedback is saved by now, so a failed read leaves the reference pending instead of failing the send.
  const output = await waitForOutput(job.key).catch(() => null)

  // The insert response carries only the new record's Id, so show what the visitor sent.
  const reference = typeof output?.reference === 'string' ? output.reference : undefined
  return { id: record.Id, title, message, screenshotPath, reference }
}

// getOutput returns null until the job has written its output arguments.
// ponytail: fixed 2s poll for up to a minute; a faulted job just times out here.
async function waitForOutput(jobKey: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const output = await jobs.getOutput(jobKey)
    if (output) return output
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  return null
}
