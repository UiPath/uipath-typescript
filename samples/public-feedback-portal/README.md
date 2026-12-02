# Public Feedback Portal

A **public coded app** that anyone with its link can use without signing in to UiPath. Visitors read
announcements, send feedback with an optional screenshot, and get a reference number back. Built with
React, Vite, the [`@uipath/uipath-typescript`](https://www.npmjs.com/package/@uipath/uipath-typescript)
SDK and the Apollo design system ([`@uipath/apollo-wind`](https://www.npmjs.com/package/@uipath/apollo-wind)),
with a light/dark theme toggle.

Public coded apps are in preview. For what they are and their limits, see
[Public coded apps](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#public-coded-apps-preview).

## Preview

![A visitor reads the announcements, sends feedback with a screenshot, and gets a reference number](./screenshots/preview.gif)

## What it demonstrates

It uses every call a public app supports, and both access modes:

| What the visitor does | SDK call | Access mode |
| --- | --- | --- |
| Reads the announcements | `entities.getRecordsByName('Announcements')` | `all`: every visitor sees the same records |
| Attaches a screenshot | `buckets.uploadFile({ name: 'FeedbackScreenshots' }, ...)` | |
| Sends feedback | `entities.insertRecord({ name: 'Feedback' }, ...)` | `session` |
| Gets a reference number | `processes.start({ name: 'TriageFeedback' }, ...)`, then `jobs.getOutput(jobKey)` | `session` |
| Sees what they sent, after a reload | `entities.getRecordByName('Feedback', id)` | `session`: only records they added |

The calls are in [`src/feedback.ts`](./src/feedback.ts). There is no sign-in code:
[`src/uipath.ts`](./src/uipath.ts) creates the SDK, and `sdk.initialize()` opens a visitor session.

A public app can add records but not change them, and a `session` entity can't be listed. Anything more,
such as triaging the feedback, opening a ticket, emailing the team or updating the record, runs in the
`TriageFeedback` process.

## Deploy as a public app

[`FeedbackPortal.uis`](./FeedbackPortal.uis) is the whole solution, ready to import: this app with its build,
the `TriageFeedback` function, the `Feedback` and `Announcements` entities and the `FeedbackScreenshots`
bucket. Each deployment creates its own copies in its own folder, so nothing is shared with other apps. The
function runs on serverless robots, so the tenant needs Robot Units.

1. Create a **confidential external application** in UiPath Admin with the application scopes
   `OR.Execution OR.Jobs OR.Buckets DataFabric.Data.Read DataFabric.Data.Write`, and note its client secret.
2. Import `FeedbackPortal.uis` in **Studio Web**, or upload it with UiPath CLI `1.206.0` or later:
   `uip solution upload FeedbackPortal.uis`.
3. Deploy it from Studio Web: open the solution, select **Deploy**, then the arrow on **Deploy** >
   **Customize**, and in the app's settings set:
   - **Routing name**: the end of the app's URL, for example `feedback`.
   - **Authentication**: **Public**.
   - **External application**: the confidential external application.
   - **Client secret**: its secret.
4. In Orchestrator, open the deployment folder, select **Assign accounts/group/external app**, and give the
   external application a role that covers the app's resources, such as **Automation User** (for the
   entities, Entity Records **View** and **Create**). The deployment does not do this.
5. Add a record or two to the `Announcements` entity in that folder. The deployment's copy starts empty.

Open `https://<org>.uipath.host/feedback` in a private window: it works without signing in.

## Change the app

The process is [`triage-function`](./triage-function), a coded function that returns a reference number.
Replace it with any process that takes `recordId`, `title` and `message` and returns a `reference` string:
an RPA workflow, an API workflow or an agent. That process is where the app does what a public app can't,
such as updating the record or opening a ticket. Validate the input there: anything a visitor sends is
untrusted.

The app declares all four resources in [`bindings_v2.json`](./bindings_v2.json). A resource that isn't
listed there is refused with `403`.

`FeedbackPortal.uis` holds a build of this app, so a change to the source reaches a deployment only after you
rebuild the app and the solution. To build the solution from this folder, with the `codedapp`, `solution`
and `function` tools of UiPath CLI `1.206.0` or later:

```bash
uip solution init FeedbackPortal && cd FeedbackPortal
uip codedapp init ./feedback-portal
npx degit UiPath/uipath-typescript/samples/public-feedback-portal feedback-portal/source --force
mv feedback-portal/source/bindings_v2.json feedback-portal/
mv feedback-portal/source/triage-function ./TriageFeedback
(cd TriageFeedback && uip function init)

mkdir -p feedback-portal/source/public
cp feedback-portal/source/uipath.json.example feedback-portal/source/public/uipath.json
rm feedback-portal/source/uipath.json   # the placeholder from codedapp init

(cd feedback-portal/source && npm install && npm run build)   # pack ships dist as it is, it doesn't build
uip solution resources refresh          # copies the entity and bucket definitions into the solution
uip solution pack . ./output --version 1.0.0
uip solution publish ./output/FeedbackPortal_1.0.0.zip
```

`public/uipath.json` goes into the build output, where the deployed app reads its `scope` and `access`
modes. `uip solution resources refresh` copies the entity and bucket definitions from the tenant, so they
must exist there first, for example from an earlier deployment of `FeedbackPortal.uis`.

Then deploy it as above, or with the CLI (keep `config.json` out of source control, it holds the secret):

```bash
uip solution deploy config get FeedbackPortal -d config.json
uip solution deploy config set config.json feedback-portal routingName feedback --output-filter Property
uip solution deploy config set config.json feedback-portal runtimeAuthMode application --output-filter Property
uip solution deploy config set config.json feedback-portal externalClientId "<external app id>" --output-filter Property
uip solution deploy config set config.json feedback-portal clientSecret "$APP_CLIENT_SECRET" --output-filter Property
uip solution deploy run -n FeedbackPortal --package-name FeedbackPortal --package-version 1.0.0 \
  --folder-name FeedbackPortal --parent-folder-path Shared --config-file config.json
```

## Run it locally

Requires Node.js 20.19+ or 22.12+ (Vite 8).

1. Copy `uipath.json.example` to `public/uipath.json`, and fill in `orgName`, `tenantName` and `baseUrl`.
2. Copy `.env.local.example` to `.env.local`, and fill in the external application's id and secret. Set
   `UIPATH_PUBLIC_APP_FOLDER_KEY` to the folder that holds the entities. `.env.local` is gitignored; the
   secret stays in the dev server and never reaches the browser.
3. Install and start:

   ```bash
   npm install
   npm run dev
   ```

The page opens without a sign-in and follows the same access rules as a deployed app. Locally, resources
resolve to the names and folders in `bindings_v2.json`: the entities in the folder above, and the bucket
and `TriageFeedback` in `Shared`. The external application needs a role in those folders. To act as a
second visitor, open the page in a private window: it sees the announcements, but not the first visitor's
feedback.

## Design notes

- **No personal data.** Anyone with the link can use the app, so the form asks for none.
- **Show results while the session lasts.** A visitor is identified by a session cookie, which lasts 8 hours
  by default. Another browser, a private window, cleared cookies or an expired session start a new session,
  which can't read earlier feedback. So the app shows the reference number right after sending, and keeps
  the ids it sent in `localStorage` to show them again after a reload.
- **No secrets in job output.** The visitor's browser receives the output of the jobs it starts, so
  `TriageFeedback` should return only the reference number.
