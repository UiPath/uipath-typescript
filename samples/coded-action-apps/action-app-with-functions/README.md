# Action App With Coded Functions

A UiPath Coded Action App template for **Discount Approval**. A customer asks for a larger discount than usual, and a sales manager reviews the order, changes the discount if needed, and completes the task with an Approve or Reject decision.

This template demonstrates how to call a **coded function** from a coded action app. The function prices the order and checks it against the company's costs and minimum profit margin, which are kept in an Orchestrator Secret asset. The reviewer sees whether the discount is **Within policy** or **Below minimum profit margin**, but never the costs or the margin.

## Preview

![Discount approval: a 30% discount is below the minimum profit margin, the reviewer lowers it until it is within policy and approves it](./screenshots/preview.gif)

---

## Pre-requisites

- **Node.js** 20.19+ or 22.12+
- **npm** 8.x or later
- A **UiPath Automation Cloud** tenant with:
  - An Orchestrator folder for the asset, the function, the app and the tasks. The app calls the function in the task's own folder, so use the same folder for all of them.
  - Reviewers with a role in that folder that has **View** on Triggers and **Create** on Jobs, so the app can find and call the function for them.
  - A non-confidential **External Application** (OAuth client) registered with the following:
    - Scopes:
        - `OR.Jobs` — finding and calling the function
        - `OR.Folders.Read` — looking up the folder's key, which the SDK does only if the function's trigger doesn't include it
    - Redirect URI `https://<host>/<orgId>/<tenantId>/actions_`, where `<host>` is the environment you sign in to (`cloud.uipath.com`, `alpha.uipath.com`, …) and `<orgId>`/`<tenantId>` are the **GUIDs — not the org and tenant names shown in the browser address bar**. `uip login status` prints both.
- Install [UiPath CLI](https://github.com/UiPath/cli#installation) and sign in

  ```bash
  npm i -g @uipath/cli
  uip login
  ```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create the Secret asset

The function reads an asset named `discount-policy`. [`discount-policy.json.example`](./discount-policy.json.example) has a cost for every product and a 10% minimum profit margin.

```bash
uip or folders list --output table             # <folder-key>
uip or credential-stores list --output table   # <credential-store-key>

uip or assets create discount-policy "$(cat discount-policy.json.example)" \
  --type Secret \
  --credential-store-key <credential-store-key> \
  --folder-key <folder-key>
```

The type must be `Secret`. A Text asset could be read from the browser.

### 3. Deploy the function

```bash
cd coded-functions
npm install
uip function pack

uip or feeds list --output table               # <feed-id>
uip function publish --feed-id <feed-id>

uip or processes create \
  --name discount-approval-fn \
  --package-key discount-approval-fn --package-version 1.0.0 \
  --folder-key <folder-key> \
  --auto-create-triggers
cd ..
```

- **`<feed-id>`** — the feed your folder uses. For most folders, including `Shared`, this is the tenant's `Processes` feed.

**Using a different process name?** Orchestrator names the function `<process name>_<function name>`. If you change `--name` above, update the name the app calls in [`src/api.ts`](./src/api.ts):

```ts
const REVIEW_DISCOUNT_FUNCTION = '<your-process-name>_review-discount';
```

### 4. Configure `uipath.json`

```bash
cp uipath.json.example uipath.json
```

Open `uipath.json` and update the values:

- **`clientId`** — the App ID of your registered External Application in UiPath Cloud
- **`scope`** — the scopes required by the app. This must be a subset of the scopes granted to the external client above.
- **`orgName`** / **`tenantName`** — your organization and tenant
- **`baseUrl`** — keep the API subdomain, for example `https://api.uipath.com`

### 5. Run it locally

```bash
npm run dev
```

Open the Action Center debug page, `https://<host>/<orgName>/<tenantName>/actions_/debug/coded-action-app`. Set the URL to `http://localhost:5173`, choose the folder you deployed the function to, and paste the [example inputs](#inputs) as the task data.

### 6. Deploy to UiPath Cloud

Build and deploy using the [`UiPath CLI`](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#deploy):

```bash
npm run build
uip codedapp pack dist -n <appName> --version 1.0.0
uip codedapp publish --type Action
uip codedapp deploy --folder-key <folder-key>
```

---

## Action Schema

The action schema that drives this app expects the following inputs and produces the following outputs (defined in `action-schema.json`).

### Inputs

| Field | Type | Required | Description |
|---|---|---|---|
| `customerName` | string | Yes | Customer asking for the discount |
| `items` | array | Yes | Order lines, each with a `productId` and a `quantity` |
| `requestedDiscountPercent` | number | Yes | Discount asked for (0–100) |
| `reason` | string | No | Why the customer is asking |

Example inputs:

```json
{
  "customerName": "Northwind Traders",
  "items": [
    { "productId": "p-1001", "quantity": 5 },
    { "productId": "p-1003", "quantity": 5 },
    { "productId": "p-1005", "quantity": 10 }
  ],
  "requestedDiscountPercent": 30,
  "reason": "Fitting out a new office and comparing us with one other supplier."
}
```

### Outputs

| Field | Type | Required | Description |
|---|---|---|---|
| `approvedDiscountPercent` | number | No | Discount the reviewer approved. Not set on a rejection |
| `finalTotal` | number | No | Order total at that discount. Not set on a rejection |
| `withinPolicy` | boolean | No | Whether that discount keeps the minimum profit margin. Not set on a rejection |
| `reviewerComments` | string | No | Free-text notes from the reviewer |

### Outcomes

| Outcome | Triggered by |
|---|---|
| `Approve` | Clicking the **Approve** button |
| `Reject` | Clicking the **Reject** button |

---

## Calling the coded function

The app sends product ids, quantities and a discount, and gets back the priced order and a verdict:

```ts
const functions = new Functions(new UiPath());
const task = await codedActionApp.getTask();

const review = await functions.invoke<ReviewDiscountInput, ReviewDiscountOutput>(
  { name: 'discount-approval-fn_review-discount' },
  { items: [{ productId: 'p-1001', quantity: 5 }], discountPercent: 20 },
  { folderId: task.folderId },
);
```

The check has to run in a function because the browser cannot read a Secret asset: its value is only returned to a deployed job running as a robot. It runs when the task opens, and again each time the reviewer changes the discount and recalculates.

Two things to know before you adapt this:

- **Check the result again after the task completes.** `finalTotal` and `withinPolicy` come back through the reviewer's browser. Have the automation call the function with `approvedDiscountPercent` before it acts on an approval.
- **A reviewer can work out the limit** by trying different discounts. That is fine for a sales manager, but don't offer the same check to customers.

---

## Viewing the coded action app in Action Center

1. Import the [Template With Coded Functions.uis](./Template%20With%20Coded%20Functions.uis) solution in **Studio Web**.

   <img width="3836" height="1977" alt="Screenshot 2026-03-10 174451" src="https://github.com/user-attachments/assets/36046521-a49c-49f6-b103-01164828d6fb" />

2. In the **Properties** panel of the User Task node, update the **Action App** field to point to your deployed coded action app.

   <img width="3453" height="1788" alt="Screenshot 2026-12-22 at 16-08-09" src="https://github.com/user-attachments/assets/2c10644f-dde0-4b5e-900d-859242554ab1" />


3. Click **Debug** and enter the input arguments to run the process — this will create an Action Center task backed by your app. You can use the [example inputs](#inputs) above.
4. Open Action Center and complete the task to verify the full flow end-to-end.

--- OR ---

Create the task using an RPA workflow in **Studio Desktop** that uses the **Create App Task** activity, pointing to your deployed coded action app and passing the required inputs.

<img width="3838" height="1875" alt="Screenshot 2026-03-10 182414" src="https://github.com/user-attachments/assets/5c72d051-bb7c-4cb4-a23a-2751ffda3e69" />

---

## Expected Results

When the app loads inside Action Center:

1. **Request and Order** — Displays the customer, the requested discount, the reason, and the order priced by the function (read-only).

2. **Decision** — Shows **Within policy** or **Below minimum profit margin** for the discount in the box. With the example inputs and policy, 30% is below the minimum and 20% is within policy. After changing the discount, the reviewer clicks **Recalculate** to check it again. **Approve** is available once the discount has been checked, and a discount below the minimum also needs a comment.

3. **Theme** — The app initializes in light or dark mode based on the Action Center theme preference and supports toggling via the button in the top-right corner.

4. **Read-only mode** — If the task is already completed or the current user does not have edit access, all input fields are disabled and the Approve / Reject buttons are greyed out.

---

## Troubleshooting

| Symptom | Cause |
|---|---|
| **Couldn't price this order** | The function call failed. See the browser console, or the function's job in Orchestrator |
| Console shows `403` | `OR.Jobs` or `OR.Folders.Read` is missing from `uipath.json` or from the External Application |
| Console shows `Function ... not found` | The function is not in the task's folder, or its name differs from `REVIEW_DISCOUNT_FUNCTION` in `src/api.ts` |
| Job fails with `ASSET_READ_FAILED` | There is no `discount-policy` asset in the function's folder |
| Job fails with `POLICY_INVALID` or `POLICY_INCOMPLETE` | The asset is not valid JSON in the expected shape, or has no cost for a product in the order |
