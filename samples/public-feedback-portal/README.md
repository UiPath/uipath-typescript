# Public Feedback Portal

A **public coded app** that anyone with its link can use without signing in. Visitors read announcements,
send feedback with an optional screenshot, and get a reference number back. Public coded apps are in
preview: see [Public coded apps](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#public-coded-apps-preview).

## Preview

![A visitor reads the announcements, sends feedback with a screenshot, and gets a reference number](./screenshots/preview.gif)

## What it uses

| Visitor action | SDK call ([`src/feedback.ts`](./src/feedback.ts)) | Access mode |
| --- | --- | --- |
| Reads announcements | `entities.getRecordsByName('Announcements')` | `all` |
| Attaches a screenshot | `buckets.uploadFile({ name: 'FeedbackScreenshots' }, ...)` | |
| Sends feedback | `entities.insertRecord({ name: 'Feedback' }, ...)` | `session` |
| Gets a reference number | `processes.start({ name: 'TriageFeedback' }, ...)`, then `jobs.getOutput(jobKey)` | `session` |
| Sees what they sent, after a reload | `entities.getRecordByName('Feedback', id)` | `session` |

## Deploy

[`FeedbackPortal.uis`](./FeedbackPortal.uis) is the whole solution: the app, the
[`TriageFeedback`](./triage-function) function, the `Feedback` and `Announcements` entities and the
`FeedbackScreenshots` bucket. The function runs on serverless robots, so the tenant needs Robot Units.

1. In UiPath Admin, create a **confidential external application** with the application scopes
   `OR.Execution OR.Jobs OR.Buckets DataFabric.Data.Read DataFabric.Data.Write`. Note its secret.
2. Import `FeedbackPortal.uis` in **Studio Web** (or `uip solution upload FeedbackPortal.uis`).
3. Select **Deploy** > **Customize**, and in the app's settings set a **Routing name** (for example
   `feedback`), **Authentication: Public**, and the external application and its secret.
4. In Orchestrator, assign the external application to the deployment folder with **Automation User**.
5. Add a record or two to `Announcements` in that folder.

Open `https://<org>.uipath.host/feedback` in a private window.

## Run it locally

1. Copy `uipath.json.example` to `public/uipath.json` and fill in `orgName`, `tenantName` and `baseUrl`.
2. Copy `.env.local.example` to `.env.local` and fill in the external application's id and secret, and the
   key of the folder that holds the entities.
3. Run `npm install && npm run dev`.

## Change it

`FeedbackPortal.uis` holds a build of the app, so after changing the source, rebuild the solution with UiPath
CLI `1.206.0` or later and deploy it as above:

```bash
uip solution init FeedbackPortal && cd FeedbackPortal
uip codedapp init ./feedback-portal
npx degit UiPath/uipath-typescript/samples/public-feedback-portal feedback-portal/source --force
mv feedback-portal/source/bindings_v2.json feedback-portal/
mv feedback-portal/source/triage-function ./TriageFeedback
(cd TriageFeedback && uip function init)
mkdir -p feedback-portal/source/public
cp feedback-portal/source/uipath.json.example feedback-portal/source/public/uipath.json
rm feedback-portal/source/uipath.json
(cd feedback-portal/source && npm install && npm run build)
uip solution resources refresh   # needs the entities and bucket in the tenant, e.g. from a deployment
uip solution pack . ./output --version 1.0.0
uip solution publish ./output/FeedbackPortal_1.0.0.zip
```

Every resource the app calls must be in [`bindings_v2.json`](./bindings_v2.json); anything else gets `403`.
`TriageFeedback` can be any process that takes `recordId`, `title` and `message` and returns `reference`.
Treat its input as untrusted, and return nothing secret: the visitor's browser reads the job output.
