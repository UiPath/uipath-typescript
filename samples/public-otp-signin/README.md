# Public OTP Sign-in

A **public coded app** where visitors sign in with a code sent to their email. They need no UiPath
account and no password. A UiPath function checks the code and gives the browser a signed session
token, and every protected call checks that token. Start a customer or partner portal from here. Public
coded apps are in preview: see [Public coded apps](https://uipath.github.io/uipath-typescript/coded-apps/getting-started/#public-coded-apps-preview).

## Preview

![A visitor enters their email, types the emailed code, signs in, and makes a protected call](./screenshots/preview.gif)

The preview runs the app against a stand-in for the platform: the function's own code makes the
challenge and the session token, but no email is sent.

## How sign-in works

A public app has no user identity of its own: a visitor is a browser session. So the app's
[`SignIn`](./signin-function) function proves who the visitor is and hands out a token.

| Step | Browser ([`src/auth.ts`](./src/auth.ts)) | `SignIn` function ([`functions/auth.js`](./signin-function/functions/auth.js)) |
| --- | --- | --- |
| Ask for a code | `processes.start` with `{ action: 'sendCode', email }` | Makes an 8-digit code, emails it, returns a **challenge** signed with the code. The challenge holds no code. |
| Sign in | `{ action: 'verifyCode', challenge, code }` | Checks the code against the challenge and that 10 minutes haven't passed, then returns a **session token** for 8 hours. |
| Protected call | `{ action: 'profile', token }` | Checks the token first, then answers for that user only. |

The browser reads each answer with `jobs.getOutput`. `SignIn` is in `session` access mode, so a job's
output can be read only by the browser session that started it: that's how the token reaches only
this visitor. The token lives in `sessionStorage` and ends with the tab.

Both the challenge and the token are signed with the `AppSessionKey` Secret asset, which only the
function can read. No table stores codes or sessions; rotating the asset signs everyone out.

## Build on it

Add your pages to `SignedIn` in [`src/App.tsx`](./src/App.tsx). For anything that reads or changes
the visitor's data, add an action to `SignIn` (or a new function) that starts the same way as
`profile`:

```js
const session = readSession(secret, input.token);
if (!session) return fail("signed_out");
// From here on, act only for session.email.
```

Never declare an entity or bucket that holds per-user data in `bindings_v2.json`: the browser could
then reach it without a token. Only functions touch it.

## Deploy

The app and the `SignIn` function deploy together as a solution, from UiPath CLI `1.206.0` or later.
The function runs on serverless robots, so the tenant needs Robot Units.

1. In UiPath Admin, create a **confidential external application** with the application scopes
   `OR.Execution OR.Jobs`. Note its secret.
2. In the Orchestrator folder that holds `SignIn` (`Shared` in [`bindings_v2.json`](./bindings_v2.json)),
   add these assets:

    | Asset | Type | Value |
    | --- | --- | --- |
    | `AppSessionKey` | Secret | At least 32 random characters, for example from `openssl rand -base64 48` |
    | `EmailApiKey` | Secret | A SendGrid API key that can send mail |
    | `EmailFrom` | Text | The sender address, verified in SendGrid |
    | `AppName` | Text, optional | The name in the email, for example `Contoso Portal` |
    | `AllowedEmailDomains` | Text, optional | Who can sign in, for example `contoso.com, fabrikam.com`. Without it, any email can. |

3. Build and publish the solution:

    ```bash
    uip solution init OtpSignIn && cd OtpSignIn
    uip codedapp init ./otp-signin
    npx degit UiPath/uipath-typescript/samples/public-otp-signin otp-signin/source --force
    mv otp-signin/source/bindings_v2.json otp-signin/
    mv otp-signin/source/signin-function ./SignIn
    (cd SignIn && npm install && uip function init)
    mkdir -p otp-signin/source/public
    cp otp-signin/source/uipath.json.example otp-signin/source/public/uipath.json
    (cd otp-signin/source && npm install && npm run build)
    uip solution pack . ./output --version 1.0.0
    uip solution publish ./output/OtpSignIn_1.0.0.zip
    ```

4. In Studio Web, deploy the solution with **Customize**. In the app's settings set a **Routing name**,
   **Authentication: Public**, and the external application and its secret.
5. In Orchestrator, assign the external application to the deployment folder and to `Shared` with
   **Automation User**.

Open `https://<org>.uipath.host/<routing name>` in a private window.

To send email another way, such as an Integration Service connection, change only
[`lib/mailer.js`](./signin-function/lib/mailer.js).

## Run it locally

1. Copy `uipath.json.example` to `public/uipath.json` and fill in `orgName`, `tenantName` and `baseUrl`.
2. Copy `.env.local.example` to `.env.local` and fill in the external application's id and secret.
3. Run `npm install && npm run dev`. The app calls the deployed `SignIn` function.

To run the function on its own, `cd signin-function && npm install && npm test` checks the code and
token logic. On a local `uip functions run`, assets come from environment variables (`APP_SESSION_KEY`,
`EMAIL_API_KEY`, `EMAIL_FROM`), and without `EMAIL_API_KEY` the code is written to the log instead of
emailed.

## Security notes

- Give each app its own `AppSessionKey`. A token only works for the sign-in method that issued it, but
  two apps of the same kind that share a key accept each other's tokens.
- The code has 8 digits because there is no store to count wrong guesses. With a 10-minute expiry and
  public-app rate limits, guessing is not practical. If you need a lockout, keep a counter per challenge
  in a Data Fabric entity that only the function can reach.
- Anyone with the link can start `SignIn`, and each start uses Robot Units. Watch usage, and set
  `AllowedEmailDomains` if your visitors come from known companies.
- A visitor whose email isn't allowed gets the same answer as everyone else, so the answer doesn't
  reveal who has access. The timing can: an allowed address waits for the email to go out, so a
  patient caller can tell the two apart. If the list of who has access is itself sensitive, add a
  rate limit in front of `sendCode` or pad its answer to a fixed time.
- The function returns nothing secret: the visitor's browser reads every answer.
