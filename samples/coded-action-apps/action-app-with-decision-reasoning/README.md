# Action App With Decision Reasoning

A UiPath Coded Action App template for a **specialty drug prior authorization review**. An extraction model reads the payer's determination letter and proposes the determination. The reviewer checks the letter, keeps or corrects the determination, and can say why. The app writes that reasoning under one `reasoning` key when it completes the task.

The patient, payer, prescriber, drug and authorization number in the bundled letter and sample task are made up.

## Preview

![Prior authorization review: the letter on the left, the determination on the right. The reviewer changes APPROVED to DENIED, picks a reason, adds their own, and submits](./screenshots/preview.gif)

---

## Pre-requisites

- **Node.js** 20.x or later
- **npm** 8.x or later
- A **UiPath Automation Cloud** tenant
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

### 2. Run it locally

```bash
npm run dev
```

Opened outside Action Center, the app has no task to read, so it serves `src/dev/sample-task-data.json` as the task. Submit logs the data it would complete the task with to the browser console. Add `?theme=dark` or `?readonly=1` to the URL to try those modes. Inside Action Center the real task is used.

### 3. Deploy to UiPath Cloud

Build and deploy using the [`UiPath CLI`](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#deploy):

```bash
uip login
npm run build
uip codedapp pack dist -n <appName> --version 1.0.0
uip codedapp publish --type Action
uip codedapp deploy
```

---

## Action Schema

Defined in `action-schema.json`.

### Inputs

| Field | Type | Required | Description |
|---|---|---|---|
| `PatientName` | string | No | Patient named on the letter |
| `DateOfBirth` | string | No | Patient date of birth |
| `MemberId` | string | No | Insurance member ID |
| `PayerName` | string | No | The payer that sent the letter |
| `Prescriber` | string | No | Prescribing provider and clinic |
| `Medication` | string | No | Drug the request is for |
| `Strength` | string | No | Requested strength |
| `AuthorizationNumber` | string | No | Authorization number on the letter |
| `DocumentType` | string | No | The kind of letter the model detected, such as `Approval letter` |
| `LetterDate` | string | No | Date on the letter |

### In/Outs

| Field | Type | Required | Description |
|---|---|---|---|
| `PADetermination` | string | Yes | The determination. One text field, pre-filled with the model's proposal, that the reviewer can edit |

### Outputs

| Field | Type | Required | Description |
|---|---|---|---|
| `reasoning` | object | No | Why the reviewer kept or changed the determination. See [The reasoning object](#the-reasoning-object) |

### Outcomes

| Outcome | Triggered by |
|---|---|
| `Submit` | Clicking the **Submit** button |

---

## The reasoning object

The decision here is the field `PADetermination`, so `decision.field` names it. Only `decision.final` is required. Empty parts are left out.

```json
"reasoning": {
  "decision": {
    "field": "PADetermination",
    "proposed": "APPROVED",
    "final": "DENIED",
    "proposedBy": "Letter extraction model v3",
    "rationale": "Page 1 says the request is denied",
    "tags": ["Letter misread"],
    "guidance": { "nextTime": "Read the Determination line first" }
  },
  "reasons": [
    { "id": "approval-letter", "text": "The payer letter is an approval letter", "supports": "APPROVED", "criticality": "medium", "evidence": ["DocumentType"] },
    { "id": "auth-number", "text": "The letter carries an authorization number", "supports": "APPROVED", "criticality": "low", "evidence": ["AuthorizationNumber"] },
    { "text": "The letter body says the request is denied", "criticality": "high", "custom": true }
  ]
}
```

- `decision.proposed` and `decision.proposedBy` come from the task data and `src/reasoning.ts`.
- `rationale`, `tags` and `guidance` are asked for only when the reviewer changes the determination. All of them are optional: Submit never waits on them.
- `reasons` lists the model's reasons whose evidence fields hold a value on this task, with the criticality the reviewer set, plus any reason the reviewer added (`custom: true`).
- `fields` is left out because this app has no other editable field. An app that lets the reviewer correct a field adds it under `fields` with its `proposed` and `final` values.

The reasons, the tag options and the proposer are design-time content in `src/reasoning.ts`. Change them there for your own decision.

---

## Viewing the coded action app in Action Center

1. Import the [Template With Decision Reasoning.uis](./Template%20With%20Decision%20Reasoning.uis) solution in **Studio Web**. It starts the process with the sample letter's values and passes them to the user task.
2. In the **Properties** panel of the User Task node, update the **Action App** field to point to your deployed coded action app.
3. Click **Debug** to run the process. This creates an Action Center task backed by your app.
4. Open Action Center and complete the task. The task's data holds the `reasoning` object.

--- OR ---

Create the task using an RPA workflow in **Studio Desktop** that uses the **Create App Task** activity, pointing to your deployed coded action app and passing the inputs above.

---

## Expected Results

When the app loads inside Action Center:

1. **Layout** - The letter is on the left, with page navigation and zoom. The task fields and the determination are on the right.

2. **Determination** - `PADetermination` is one text field, pre-filled with the model's proposal. Editing it to a different value shows the tag options and the optional rationale, next time and what would change it inputs. Editing it back hides them and drops them from the reasoning.

3. **Reasons** - The model's reasons show with a High / Medium / Low criticality the reviewer can change. The reviewer can add their own.

4. **Submit** - Completes the task with the `Submit` outcome, the task data, the chosen `PADetermination` and the `reasoning` object.

5. **Theme** - The app starts in the Action Center theme and supports toggling with the button in the top-right corner.

6. **Read-only mode** - If the task is already completed or the current user does not have edit access, the determination, the reasons and Submit are disabled.
