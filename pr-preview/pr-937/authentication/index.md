# Authentication

The SDK supports multiple authentication methods depending on your use case.

## Coded Apps

Once your app is deployed as a [Coded App](../coded-apps/getting-started/), the platform injects all configuration automatically at deploy time. You can construct `UiPath` with no arguments — the SDK reads from the injected meta tags:

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath();
await sdk.initialize();
```

See [Coded Apps — Getting Started](../coded-apps/getting-started/) for the full setup guide.

## OAuth Authentication (Recommended)

For OAuth, first create a non confidential [External App](https://docs.uipath.com/automation-cloud/automation-cloud/latest/admin-guide/managing-external-applications).

1. In UiPath Cloud: **Admin** → **External Applications**
1. Click **Add Application** → **Non Confidential Application**
1. Configure:

- **Name**: Your app name
- **Redirect URI**: For eg, `http://localhost:3000` (for development)
- **Scopes**: Select permissions you need ([see scopes guide](/uipath-typescript/oauth-scopes))

4. Save and copy the **Client ID**

Add the Client ID and other config to your `uipath.json`. The `@uipath/coded-apps-dev` bundler plugin injects these as meta tags during local development; at deploy time the platform injects them automatically.

With config in place, initialize the SDK with no arguments — it reads everything from the injected meta tags:

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath();
await sdk.initialize();
```

### Token renewal

With OAuth sign-in, the SDK renews the access token about a minute before it expires, on the next request your app makes, so users stay signed in.

### Enforcing sign-in through the organization's identity provider

By default users see the UiPath account sign-in screen. Set `enforceSso: true` to send them straight to the organization's configured identity provider instead.

```
const sdk = new UiPath({ enforceSso: true });
```

Only where everyone signs in through SSO

Users who sign in with a UiPath account do not exist in the organization's identity provider and will be rejected by it.

Organization name or id

`orgName` can be either the organization name or the organization id.

## Secret-based Authentication

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath({
  baseUrl: 'https://api.uipath.com',
  orgName: 'your-organization',
  tenantName: 'your-tenant',
  secret: 'your-secret' //PAT Token or Bearer Token
});
```

Using externally obtained tokens

If you have backend / external system that handles authentication and token generation, you can pass the token directly to the SDK via the `secret` parameter at initialization. When the token expires, your backend / external system can inject a refreshed token into the same instance via `sdk.updateToken()` to keep it authenticated. In this setup, token lifecycle management stays entirely on your side. In a deployed coded app the platform has already injected OAuth meta tags; passing `secret` still selects secret authentication and those injected fields are dropped.

To Generate a PAT Token:

1. Log in to [UiPath Cloud](https://cloud.uipath.com)
1. Go to **User Profile** → **Preferences** → **Personal Access Token**
1. Click **Create Token**
1. Give it a name and expiration date
1. Provide relevant scopes

### Confidential App-scoped External App (client-credentials)

You can also authenticate the SDK with a token issued to a confidential, app-scoped [External App](https://docs.uipath.com/automation-cloud/automation-cloud/latest/admin-guide/managing-external-applications) via the client-credentials grant. Your backend requests the token using the app's Client ID and Client Secret, then passes it to the SDK through the `secret` parameter — like any other bearer token above.

To create a confidential app-scoped External App:

1. In UiPath Cloud: **Admin** → **External Applications**
1. Click **Add Application** → **Confidential Application**
1. Configure:
   - **Name**: Your app name
   - **Scopes**: Select the permissions you need ([see scopes guide](/uipath-typescript/oauth-scopes)). All scopes must be added as **Application** scopes, not **User** scopes.
1. Save and copy the **Client ID** and the **Client Secret** — you will not be shown the Client Secret again
1. Follow the [official UiPath documentation](https://docs.uipath.com/automation-cloud/automation-cloud/latest/api-guide/accessing-uipath-resources-using-external-applications) on how to request client-credentials tokens for a confidential app with application scopes
1. Pass this token as your `secret`, as shown in the Secret-based Authentication example above

Keep the Client Secret confidential

The Client Secret must never be exposed to public or client-side consumers. If it is exposed, revoke it immediately and generate a new one.

No refresh tokens

The client-credentials flow does **not** support refresh tokens. To refresh, request a new token directly using the External App's client-credentials.

## Coded Functions

In a coded function, wrap a service with `invocationScoped()` from `@uipath/uipath-typescript/coded-functions`, the entry point for coded functions. The wrapped service acts for the invocation that calls it, with that invocation's organization, tenant, folder and token, so it can live at module scope even when the runtime serves several invocations at the same time.

Preview

The coded functions entry point is experimental and may change or be removed in future releases.

```
import { defineFunction } from '@uipath/coded-functions-js-sdk';
import { Assets } from '@uipath/uipath-typescript/assets';
import { invocationScoped } from '@uipath/uipath-typescript/coded-functions';

const assets = invocationScoped(Assets);

export default defineFunction({
  name: 'read-config',
  handler: async () => {
    const asset = await assets.getByName('Config');
    return { name: asset.name };
  },
});
```

Make every call from a handler and await it before the handler returns. A call outside a handler fails with an `AuthenticationError` and sends no request. That covers a call at module top level, under `uip function run` and `serve` alike, a call in a timer the handler left running, and a call that produces a streamed response body, which is read after the handler returns. Catch errors in any work the handler leaves running, because an unhandled rejection can stop the process and the other invocations it serves. An event listener runs in the invocation that emits the event, so give a listener on a shared emitter a client [built from its own handler's context](#with-your-own-instance).

Only SDK services are scoped to the invocation. Other state at module level, such as a cache or a variable, is shared by every invocation the process serves at the same time.

Inside an invocation, a wrapped service never takes a coordinate from `UIPATH_*` variables when the invocation names a platform, and never sends the invocation's token to coordinates those variables name:

- It takes the base URL, organization, tenant and folder from the invocation's platform. A blank base URL, organization or tenant, or a base URL that is not http(s), fails the call with a `ValidationError` instead of being taken from the environment.
- It sends the invocation's token. While the invocation has none, `UIPATH_ACCESS_TOKEN` stands in only if `UIPATH_BASE_URL` names the platform's host, as when `uip function serve` runs locally and takes the platform from those variables.
- An invocation with neither a platform nor a token, such as a local `uip function run` without a context, uses the environment contract as a whole.
- An invocation with a token but no platform fails the call with a `ValidationError`, so its token never goes to coordinates that only the environment names.

A wrapped service needs `@uipath/coded-functions-js-runtime` 0.13.0 or later, which `@uipath/coded-functions-js-cli` 0.3.6 and later run. Outside a coded functions runtime, such as in a script or a test, the service uses the [environment contract](#server-side-and-scripts-environment-contract). An older runtime cannot name the invocation. From 0.9.5 to 0.12, a call fails with a `ValidationError` that names 0.13.0, except in code that runs before the runtime installs its host, such as at a served module's top level, which uses the environment contract. A runtime older than 0.9.5 installs no host, so every call there uses the environment contract. A service with members that answer without a promise, such as Conversational Agent, takes an explicit client.

The coded functions entry point also exports `execute()`, `executeActivity()` and `executeHttp()`, which take the connection first and no client, as [Integration Service Execution](../integration-service-execution/#in-a-coded-function) shows.

### With your own instance

To choose the client yourself, pass the handler's `ctx` to the SDK. It maps the context itself, so the handler names no credential fields and never touches the workload token:

```
import { defineFunction } from '@uipath/coded-functions-js-sdk';
import { UiPath } from '@uipath/uipath-typescript/core';
import { Entities } from '@uipath/uipath-typescript/entities';

export default defineFunction({
  name: 'list-entities',
  handler: async (_input, ctx) => {
    const sdk = new UiPath(ctx);

    const entities = await new Entities(sdk).getAll();
    return { entityCount: entities.length };
  },
});
```

Construct the SDK **inside the handler**, once per invocation. A single instance hoisted to module scope would keep serving the org, tenant and token of whichever invocation created it.

The constructor reads `ctx.platform` — `baseUrl`, reduced to its origin, and the `orgId` and `tenantId` GUIDs, which the platform accepts in place of names — and `ctx.robot.accessToken` as the bearer token. When the context also has `ctx.robot.getAccessToken()`, the instance calls it before each request while `ctx.robot.accessToken` is set, and sends the token it returns. Depending on the runtime, that token is renewed as it nears expiry. If the getter rejects or returns no token, the call fails with an `AuthenticationError` that gives the reason, and `UIPATH_ACCESS_TOKEN` is not used in its place. Without the getter, the instance reads `ctx.robot.accessToken` again for every request, so a token the runtime renews in place applies from the next call. While the context holds no token, `UIPATH_ACCESS_TOKEN` is the fallback, but only if `ctx.platform` is null, its `baseUrl` is empty or not http(s), or `UIPATH_BASE_URL` has the same origin, so the environment's token never goes to a host that only the context names. If the token clears during the invocation and no fallback applies, the next call fails with an `AuthenticationError` that says why. To call as another identity, use `sdk.updateToken()`, which selects the supplied token for this instance: a getter need not follow an assignment to `ctx.robot.accessToken`. `ctx.platform.folderKey` is the fallback folder for a call that needs a folder and names none, such as a lookup by name, which runs against the invocation's folder. Integration Service calls are left unscoped: Integration Service rejects a connection outside the folder a call names, and the connection a function uses often lives in another folder. Explicit `folderId`, `folderKey` or `folderPath` options still win. On a local run, where `ctx.platform` is null, the constructor falls through to the environment contract below; when neither supplies a coordinate, the error names it. If such a context still has a token, the instance sends it to the coordinates the environment names, a case a [wrapped service](#coded-functions) refuses.

## Server-side and scripts (environment contract)

Outside the browser — a script, a test, a CI job — the SDK configures itself from environment variables, so `new UiPath()` needs no arguments:

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath();
```

```
UIPATH_BASE_URL=https://cloud.uipath.com
UIPATH_ORG_NAME=<organization>          # an id works here as well as a name
UIPATH_TENANT_NAME=<tenant>
UIPATH_ACCESS_TOKEN=<accessToken>       # PAT or bearer token
```

These are the names this SDK already uses elsewhere for the same values, so one `.env` serves a script and a test run alike.

The variables are read from `process.env` or `Deno.env`, whichever the runtime provides.

To state the configuration explicitly instead, pass it to the constructor — this takes precedence over both the environment and meta tags:

```
const sdk = new UiPath({
  baseUrl: 'https://cloud.uipath.com',
  orgName: '<organizationId>',   // an id works here as well as a name
  tenantName: '<tenantId>',
  secret: '<accessToken>'        // any bearer token
});
```

The access token is consumed internally and is never exposed on `sdk.config`.

Precedence

Constructor arguments win over meta tags, which win over the environment. Meta tags apply in the browser only; the environment contract applies outside it.

Precedence is per field, so a config passing only `secret` still inherits any injected `clientId`, `redirectUri` and `scope`. Naming one method drops the other's inherited fields. If the merge still carries `secret` beside a **complete** OAuth set, the constructor throws, naming each field and its source.

## SDK Initialization - The initialize() Method

### When to Use initialize()

The `initialize()` method completes the authentication process for the SDK:

- **Secret Authentication**: Auto-initializes when creating the SDK instance - **no need to call initialize()**. This covers `secret`, `accessToken`, a coded function's `ctx`, and the environment contract.
- **OAuth Authentication**: **MUST call** `await sdk.initialize()` before using any SDK services

### Example: Secret Authentication (Auto-initialized)

```
import { UiPath } from '@uipath/uipath-typescript/core';
import { Tasks } from '@uipath/uipath-typescript/tasks';

const sdk = new UiPath({
  baseUrl: 'https://api.uipath.com',
  orgName: 'your-organization',
  tenantName: 'your-tenant',
  secret: 'your-secret' //PAT Token or Bearer Token
});

// Ready to use immediately - no initialize() needed
const tasks = new Tasks(sdk);
const allTasks = await tasks.getAll();
```

### Example: OAuth Authentication (Requires initialize)

```
import { UiPath } from '@uipath/uipath-typescript/core';
import { Tasks } from '@uipath/uipath-typescript/tasks';

const sdk = new UiPath({
  baseUrl: 'https://api.uipath.com',
  orgName: 'your-organization',
  tenantName: 'your-tenant',
  clientId: 'your-client-id',
  redirectUri: 'http://localhost:3000',
  scope: 'your-scopes'
});

// Must initialize before using services
try {
  await sdk.initialize();
  console.log('SDK initialized successfully');

  // Now you can use the SDK
  const tasks = new Tasks(sdk);
  const allTasks = await tasks.getAll();
} catch (error) {
  console.error('Failed to initialize SDK:', error);
}
```

## OAuth Integration Patterns

### Auto-login on App Load

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath({...oauthConfig});

useEffect(() => {
  const initSDK = async () => {
    await sdk.initialize();
  };
  initSDK();
}, []);
```

### User-Triggered Login

```
import { UiPath } from '@uipath/uipath-typescript/core';

const sdk = new UiPath({...oauthConfig});

const onLogin = async () => {
  await sdk.initialize();
};

// Handle OAuth callback
const oauthCompleted = useRef(false);
useEffect(() => {
  if (sdk.isInitialized() && !oauthCompleted.current) {
    oauthCompleted.current = true;
    sdk.completeOAuth();
  }
}, []);
```

### Using the token in your own requests

For requests your app makes outside the SDK, get the token from `sdk.getValidToken()`. It resolves with an access token that is valid right now and renews it first when needed, exactly as the SDK does for its own calls:

```
const token = await sdk.getValidToken();
const { baseUrl, orgName, tenantName } = sdk.config;

const response = await fetch(`${baseUrl}/${orgName}/${tenantName}/<servicePath>`, {
  headers: { Authorization: `Bearer ${token}` }
});
```

Call it before each request instead of keeping the result. It answers from memory until a renewal is due, and calls made at the same time share one renewal. `sdk.getToken()` only reads the token the SDK holds and never renews it, so a token read from it can expire while your app still holds it.

The SDK renews the tokens of its own OAuth sign-in. A token you passed as `secret` is returned as it is: the SDK does not know when it expires and cannot renew it. An instance built from a coded function's context returns the context's token, from `ctx.robot.getAccessToken()` when the context has it.

`getValidToken()` rejects with an `AuthenticationError` when it cannot return a token, for example before sign-in or when the renewal failed. A renewal can fail for a temporary reason such as a network error, so retry before calling `sdk.initialize()` to sign in again.

### Available Auth Methods

- `sdk.initialize()` - Start OAuth flow (auto completes also based on callback state)
- `sdk.isInitialized()` - Check if SDK initialization completed
- `sdk.isAuthenticated()` - Check if user has valid token
- `sdk.isInOAuthCallback()` - Check if processing OAuth redirect
- `sdk.completeOAuth()` - Manually complete OAuth (advanced use)
- `sdk.getToken()` - Get the logged-in user's access token
- `sdk.logout()` - Logout and clear all authentication state (requires re-initialization to authenticate again). The SDK also asks UiPath to revoke the refresh token, so it can no longer be used to get access tokens; an access token issued earlier stays valid until it expires. The revocation is best effort: `logout()` does not wait for the answer, and a failure is only logged as a warning. By default the UiPath session (Automation Cloud or Automation Suite) stays active, so the next sign-in completes silently. Pass `sdk.logout({ endSession: true })` to also sign the user out of UiPath session — the browser is redirected to end the session and returns to your app.
- `sdk.updateToken()` - Inject a refreshed token into the SDK instance (useful for backend services managing token lifecycle)
- `sdk.getValidToken()` - Get an access token that is valid right now, renewing it first when needed. Use it for requests your app makes outside the SDK
- `sdk.setDebugContext()` - Attach a parent job key to the jobs the app starts so Orchestrator links them to it and, when that parent is a debug run, routes them as debug sub-jobs. Studio Web debug sessions and Action Center debug tasks hand the key to the SDK themselves; call this only when another host runs the app inside a job

## Quick Test Script

Create `.env` file:

```
# .env
UIPATH_BASE_URL=https://api.uipath.com
UIPATH_ORG_NAME=your-organization-name
UIPATH_TENANT_NAME=your-tenant-name
UIPATH_SECRET=your-pat-token
```

Verify your authentication setup:

```
// test-auth.ts
import 'dotenv/config';
import { UiPath } from '@uipath/uipath-typescript/core';
import { Assets } from '@uipath/uipath-typescript/assets';

async function testAuthentication() {
  const sdk = new UiPath({
    baseUrl: process.env.UIPATH_BASE_URL!,
    orgName: process.env.UIPATH_ORG_NAME!,
    tenantName: process.env.UIPATH_TENANT_NAME!,
    secret: process.env.UIPATH_SECRET!
  });

  try {
    // Test with a simple API call
    const assets = new Assets(sdk);
    const allAssets = await assets.getAll();
    console.log('Authentication successful!');
    console.log(`Connected to ${process.env.UIPATH_ORG_NAME}/${process.env.UIPATH_TENANT_NAME}`);
    console.log(`Found ${allAssets.items.length} assets`);

  } catch (error) {
    console.error('Authentication failed:');
    console.error(error.message);
  }
}

testAuthentication();
```

Run it: `npx ts-node test-auth.ts`
