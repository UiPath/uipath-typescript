# Public Microsoft Sign-in

A **public coded app** where visitors sign in with their work, school or personal Microsoft account.
They need no UiPath account. A UiPath function checks Microsoft's ID token and gives the browser a
signed session token, and every protected call checks that token. Start a partner or B2B portal from
here. Public coded apps are in preview: see [Public coded apps](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#public-coded-apps-preview).

## Preview

![A visitor signs in with Microsoft and makes a protected call](./screenshots/preview.gif)

The preview runs the app against stand-ins for Microsoft and the platform: MSAL and the function's own
token checks run for real, with a test signing key.

## How sign-in works

A public app has no user identity of its own: a visitor is a browser session. The browser signs in to
Microsoft with [MSAL](https://learn.microsoft.com/entra/identity-platform/msal-overview), and the app's
[`SignIn`](./signin-function) function turns Microsoft's ID token into the app's own session token.

| Step | Browser | `SignIn` function ([`functions/auth.js`](./signin-function/functions/auth.js)) |
| --- | --- | --- |
| Sign in to Microsoft | `loginRedirect` in [`src/microsoft.ts`](./src/microsoft.ts) | |
| Sign in to the app | `processes.start` with `{ action: 'signIn', idToken }` ([`src/auth.ts`](./src/auth.ts)) | Checks the token's signature against Microsoft's published keys, that it was issued to your app registration, by the tenant it names, within its lifetime, and that the tenant is allowed. Returns a **session token** for 8 hours. |
| Protected call | `{ action: 'profile', token }` | Checks the session token first, then answers for that user only. |

The browser reads each answer with `jobs.getOutput`. `SignIn` is in `session` access mode, so a job's
output can be read only by the browser session that started it: that's how the token reaches only this
visitor. The token lives in `sessionStorage` and ends with the tab.

The user is identified by the Microsoft tenant id and object id (`session.sub`), which never change.
The email is for display only, because some tenants let users change it.

## Build on it

Add your pages to `SignedIn` in [`src/App.tsx`](./src/App.tsx). For anything that reads or changes the
visitor's data, add an action to `SignIn` (or a new function) that starts the same way as `profile`:

```js
const session = readSession(secret, input.token);
if (!session) return fail("signed_out");
// From here on, act only for session.sub.
```

Never declare an entity or bucket that holds per-user data in `bindings_v2.json`: the browser could then
reach it without a token. Only functions touch it.

## Deploy

The app and the `SignIn` function deploy together as a solution, from UiPath CLI `1.206.0` or later.
The function runs on serverless robots, so the tenant needs Robot Units.

1. In the Microsoft Entra admin center, register an application:
    - **Supported account types**: the accounts you want, for example any organization and personal
      Microsoft accounts.
    - **Redirect URI**: platform **Single-page application**, `https://<org>.uipath.host/<routing name>/`
      (and `http://localhost:5173/` to run locally).

    Note its **Application (client) id** and, for a single organization, its **Directory (tenant) id**.
2. In UiPath Admin, create a **confidential external application** with the application scopes
   `OR.Execution OR.Jobs`. Note its secret.
3. In the Orchestrator folder that holds `SignIn` (`Shared` in [`bindings_v2.json`](./bindings_v2.json)),
   add these assets:

    | Asset | Type | Value |
    | --- | --- | --- |
    | `AppSessionKey` | Secret | At least 32 random characters, for example from `openssl rand -base64 48` |
    | `EntraClientId` | Text | The Application (client) id |
    | `EntraAllowedTenants` | Text, optional | Tenant ids that may sign in, comma-separated. Personal Microsoft accounts use `9188040d-6c67-4c5b-b112-36a304b66dad`. Without it, any tenant can. |

4. Create `.env.production.local` in the app folder with `VITE_ENTRA_CLIENT_ID=<client id>`, and
   `VITE_ENTRA_AUTHORITY=https://login.microsoftonline.com/<tenant id>` to sign in one organization only.
   Then build and publish the solution:

    ```bash
    uip solution init MicrosoftSignIn && cd MicrosoftSignIn
    uip codedapp init ./microsoft-signin
    npx degit UiPath/uipath-typescript/samples/public-microsoft-signin microsoft-signin/source --force
    mv microsoft-signin/source/bindings_v2.json microsoft-signin/
    mv microsoft-signin/source/signin-function ./SignIn
    (cd SignIn && npm install && uip function init)
    mkdir -p microsoft-signin/source/public
    cp microsoft-signin/source/uipath.json.example microsoft-signin/source/public/uipath.json
    # add microsoft-signin/source/.env.production.local here
    (cd microsoft-signin/source && npm install && npm run build)
    uip solution pack . ./output --version 1.0.0
    uip solution publish ./output/MicrosoftSignIn_1.0.0.zip
    ```

5. In Studio Web, deploy the solution with **Customize**. In the app's settings set the same **Routing
   name** as in the redirect URI, **Authentication: Public**, and the external application and its secret.
6. In Orchestrator, assign the external application to the deployment folder and to `Shared` with
   **Automation User**.

Open `https://<org>.uipath.host/<routing name>/` in a private window.

## Run it locally

1. Copy `uipath.json.example` to `public/uipath.json` and fill in `orgName`, `tenantName` and `baseUrl`.
2. Copy `.env.local.example` to `.env.local` and fill in the external application's id and secret, and
   the Entra client id.
3. Run `npm install && npm run dev`. The app calls the deployed `SignIn` function.

`cd signin-function && npm install && npm test` checks the ID token and session token logic with a test
key.

## Security notes

- Give each app its own `AppSessionKey`. A token only works for the sign-in method that issued it, but
  two apps of the same kind that share a key accept each other's tokens.
- The function checks the ID token itself; nothing else trusts it. `aud` must be your client id, so a
  token issued to another app is refused.
- Set `EntraAllowedTenants` (or a single-tenant authority) unless any Microsoft account may sign in.
- Anyone with the link can start `SignIn`, and each start uses Robot Units. Watch usage.
- The function returns nothing secret: the visitor's browser reads every answer.
