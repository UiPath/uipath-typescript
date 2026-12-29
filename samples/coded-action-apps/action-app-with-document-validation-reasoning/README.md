# Action App With Document Validation Reasoning

A UiPath Coded Action App whose entire UI is the **Document Understanding Validation Station** widget, extended to record why the reviewer changed each field and why they submitted or reported an exception. It writes that reasoning under one `reasoning` key when it completes the task.

It adds nothing beside the widget. Field reasoning uses the widget's own **Validator Notes**, which the taxonomy turns on per field and which render inside the fields panel. Decision reasoning uses the widget's own **Submit** and **Report as exception** flows.

The bundled sample document, a prior authorization determination letter, and its taxonomy and extraction result are made up.

## Preview

![Validation Station: the reviewer corrects Strength and Authorization number, picks a Validator Note on each, and submits](./screenshots/preview.gif)

---

## Pre-requisites

- **Node.js** 20.x or later
- **npm** 8.x or later
- A **UiPath Automation Cloud** tenant with:
  - **Document Understanding**, and a workflow that raises validation actions (so there is a task to open)
  - A taxonomy with **Validator Notes** turned on for the fields you want reasons for. See [Turning on Validator Notes](#turning-on-validator-notes)
  - A non-confidential **External Application** (OAuth client) registered with the following:
    - Scopes:
        - `OR.Buckets` (to read the document and its extraction artifacts from the storage bucket, and write the validated result back)
        - `OR.Tasks` (to read the action and complete it)
    - Redirect URI `https://<host>/<orgId>/<tenantId>/actions_`, where `<host>` is the environment you sign in to (`cloud.uipath.com`, `alpha.uipath.com`, …) and `<orgId>`/`<tenantId>` are the **GUIDs, not the org and tenant names shown in the browser address bar**.
- Install [UiPath CLI](https://github.com/UiPath/cli#installation)

  ```bash
  npm i -g @uipath/cli
  ```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure `uipath.json`

Copy the committed template and fill in your values:

```bash
cp uipath.json.example uipath.json
```

- **`clientId`**: the App ID of your registered External Application in UiPath Cloud
- **`scope`**: the scopes required by the app. This must be a subset of the scopes granted to the external client above.

### 3. Run it locally

```bash
npm run dev
```

Opened outside Action Center, the app has no task to read, so it loads the bundled document from `src/dev/sample-artifacts.json` instead of a storage bucket. Two fields come in wrong on purpose: `Strength` reads `15 mg/mL` and `Authorization number` reads `PA-EX-48231`. Submit and Report as exception log the data they would complete the task with to the browser console. Inside Action Center the real task is used.

### 4. Deploy to UiPath Cloud

```bash
uip login
npm run build
uip codedapp pack dist -n <appName> --version 1.0.0
uip codedapp publish --type Action
uip codedapp deploy
```

> The Validation Station ships as a **separate web-component bundle**, loaded at runtime from `<app base>/du-vs-wc` by `configureValidationStationWc()` in `src/main.tsx`. `scripts/stage-du-wc.mjs` copies it from `node_modules` into `public/du-vs-wc`. It runs through the `predev` and `prebuild` hooks.

---

## Action Schema

Defined in `action-schema.json`.

### Inputs

| Field | Type | Required | Description |
|---|---|---|---|
| `contentValidationData` | ContentValidationData | Yes | Document Understanding payload locating the document, its taxonomy and its extraction results in the storage bucket |

### Outputs

| Field | Type | Required | Description |
|---|---|---|---|
| `reasoning` | object | No | Why the reviewer submitted or reported an exception, and why each corrected field changed. See [The reasoning object](#the-reasoning-object) |

The validated extraction result still travels back through the storage bucket.

### Outcomes

| Outcome | Triggered by |
|---|---|
| `Submit` | A successful **Submit** in the Validation Station |
| `ReportException` | Confirming **Report as exception** in the Validation Station |

---

## The reasoning object

The decision is the outcome, so `decision.field` is `outcome`. `fields` holds the corrected fields only. Empty parts are left out.

```json
"reasoning": {
  "decision": { "field": "outcome", "final": "Submit" },
  "fields": {
    "Strength": { "proposed": "15 mg/mL", "final": "150 mg/mL", "tags": ["Letter misread"] },
    "AuthorizationNumber": { "proposed": "PA-EX-48231", "final": "PA-EX-48213", "tags": ["Digits swapped"] }
  }
}
```

- **`fields.<FieldId>.proposed`** is the model's value, from the `predictedExtractionResult` the app fetches with `fetchDuDocumentArtifacts`.
- **`fields.<FieldId>.final`** is the latest value the widget reported through `onExtractionResultChanged`, which needs `options.emitDtoStateChanges`. `onFieldValueChanged` is not used because it carries the old value.
- **`fields.<FieldId>.tags`** is the Validator Notes option the reviewer picked on that field, read from the validated result.
- A field whose value did not change is left out, even if it has a note.
- Only regular fields are compared. Corrections inside a table (`ResultsDocument.Tables`) are not recorded in `fields`.
- On **Report as exception**, `decision.final` is `ReportException`. A reason picked from the taxonomy's `ExceptionReasonOptions` goes in `decision.tags`. The free text typed under "Other" goes in `decision.rationale`.

Because the app fetches the artifacts itself and hands them to the widget, it also does the write-back the widget would otherwise do, with `submitValidatedData` and `saveValidatedDataAsDraft`.

### Turning on Validator Notes

Validator Notes are per field metadata in the taxonomy. This is what `src/dev/sample-artifacts.json` sets on each field:

```json
"Metadata": [
  { "Key": "EnableValidatorNotes", "Value": "true" },
  {
    "Key": "ValidatorNotesSettings",
    "Value": "{\"Type\":\"OptionSelection\",\"Level\":\"Field\",\"ReadOnly\":false,\"TypeSettings\":{\"OptionSet\":[\"Letter misread\",\"Digits swapped\",\"Wrong patient matched\",\"Other\"]}}"
  }
]
```

The exception reasons come from the taxonomy's `ReportAsExceptionSettings.ExceptionReasonOptions`.

---

## Viewing the coded action app in Action Center

1. Import the [Template With Document Validation Reasoning.uis](./Template%20With%20Document%20Validation%20Reasoning.uis) solution in **Studio Web**. Its app task allows the `Submit` and `ReportException` outcomes and has the `reasoning` output. Validator Notes come from the taxonomy of your Document Understanding project, so turn them on there as shown in [Turning on Validator Notes](#turning-on-validator-notes).
2. In the **Properties** panel of the Create App Task activity, update the **Apps** field to point to your deployed coded action app.
3. Click **Debug** to run the process. This creates an Action Center task backed by your app.
4. Open Action Center, correct a field, pick a note on it and submit. The task's data holds the `reasoning` object.

--- OR ---

Create the task using an RPA workflow in **Studio Desktop** that uses the **Create App Task** activity, pointing to your deployed coded action app and passing the required inputs.

---

## Expected Results

When the app loads inside Action Center:

1. **Document review** - The Validation Station fills the action pane: the document viewer on one side, the extracted fields on the other, with its own action bar. Fields with Validator Notes turned on show their note options inside the fields panel.

2. **Save as draft** - Uploads the in-progress data to the storage bucket and shows a confirmation. The action stays open.

3. **Submit** - Uploads the validated result, then completes the action with the `Submit` outcome and the `reasoning` object.

4. **Report as exception** - Asks for a reason in the widget's own dialog, then completes the action with the `ReportException` outcome and the `reasoning` object. The exception report itself is not recorded in Document Understanding: that API takes a Document Understanding validation task id, and this action is an app task.

5. **Theme** - The app follows the Action Center theme preference, including the high-contrast variants.

6. **Read-only mode** - If the task is already completed or the current user does not have edit access, the widget renders the same view non-editable.
