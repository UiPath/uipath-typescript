# External Hosting

A coded app is a static web app. It signs users in with OAuth and calls UiPath APIs from the browser through `@uipath/uipath-typescript`. `uip codedapp deploy` hosts it on UiPath at `https://<orgName>.uipath.host/<appName>`, and the same project can also be hosted outside UiPath: on Vercel, Replit, Bolt, Lovable, Azure, AWS, Google Cloud, or any web server that serves static files.

This page covers what is the same on every host. The host pages cover the steps that are specific to each one.

!!! warning "Cloud only"
    This guide applies to **UiPath Automation Cloud**, where the SDK calls `https://api.uipath.com`.

---

## UiPath hosting and external hosting

| | UiPath hosting | External hosting |
|---|---|---|
| URL | `https://<orgName>.uipath.host/<appName>` | The host's domain, or your own domain |
| Deployment | `uip codedapp` commands, Solutions, or Studio Web | The host's own deploy flow or pipeline |
| SDK configuration | Injected by the platform at deploy time | Written into the build from `uipath.json` |
| Redirect URL | Set by the platform | You register the app's URL on the external application |
| Base path | The platform injects `<base href>`, and `getAppBase()` returns the app path | The app is served from the root of its domain |
| Credentials needed to deploy | A UiPath sign-in, a confidential external application, or a PAT | The host's credentials. No UiPath credential is involved |
| Sign-in and API calls | OAuth with a non-confidential external application | The same |

Host externally when you need your own domain, your own CDN or WAF in front of the app, or a deploy pipeline you already run on that host.

Some features depend on UiPath hosting. See [Not available outside UiPath hosting](#not-available-outside-uipath-hosting).

---

## Choose a host

| Host | Service | Default domain | Guide |
|---|---|---|---|
| Vercel | Vercel deployments, including **Publish** from v0 | `*.vercel.app` | [Vercel](vercel.md) |
| Replit | Static or Autoscale deployment | `*.replit.app` | [Replit](replit.md) |
| Bolt | Bolt hosting | `*.bolt.host` | [Bolt](bolt.md) |
| Lovable | Lovable publishing | `*.lovable.app` | [Lovable](lovable.md) |
| Microsoft Azure | Static Web Apps, or a Storage static website | `*.azurestaticapps.net` | [Azure](azure.md) |
| AWS | Amplify, or S3 with CloudFront | `*.amplify.app`, `*.cloudfront.net` | [AWS](aws.md) |
| Google Cloud | Firebase Hosting, Cloud Run, or Cloud Storage with a load balancer | `*.web.app`, `*.run.app` | [Google Cloud](gcp.md) |

Any other static host works the same way. Follow [What every host needs](#what-every-host-needs).

---

## What every host needs

### 1. Create a non-confidential external application

An externally hosted app signs users in the same way a UiPath-hosted one does: with a **non-confidential** external application and the authorization code flow with PKCE. Create one in **Admin → External Applications** with the user scopes your app calls. See [Authentication](../../authentication.md#oauth-authentication-recommended) and [OAuth Scopes](../../oauth-scopes.md).

You do not need a confidential application or a PAT. Those are used only by `uip login` to deploy to UiPath.

### 2. Put the full configuration in `uipath.json`

On UiPath hosting the platform fills in the SDK configuration at deploy time. An external host does not, so `uipath.json` must hold all six fields:

```json title="uipath.json"
{
  "clientId": "<non-confidential-client-id>",
  "scope": "OR.Folders.Read OR.Tasks",
  "orgName": "<orgName>",
  "tenantName": "<tenantName>",
  "baseUrl": "https://api.uipath.com",
  "redirectUri": "https://my-app.example.com"
}
```

| Field | Value for external hosting |
|---|---|
| `clientId` | Client ID of the non-confidential external application |
| `scope` | The scopes the app requests, separated by spaces. List them explicitly: nothing fills them in for you |
| `orgName` | Organization name or ID |
| `tenantName` | Tenant name or ID |
| `baseUrl` | `https://api.uipath.com`. See [Use the API domain](#4-use-the-api-domain) |
| `redirectUri` | The URL the app is served at. See [Register the redirect URL](#3-register-the-redirect-url) |

The [`@uipath/coded-apps-dev`](../getting-started.md#set-up-local-development) bundler plugin writes these values into `index.html` as `<meta name="uipath:*">` tags, in the production build as well as on the dev server. The built `dist/index.html` therefore carries the configuration, and the SDK reads it with no constructor arguments:

```typescript
import { UiPath } from '@uipath/uipath-typescript/core'

const sdk = new UiPath()
await sdk.initialize()
```

Two things follow:

- **`uipath.json` must be present when the host builds the app.** If the host builds from your Git repository, commit the file. It holds no secrets: a non-confidential client ID is safe to publish. The [React + Vite starter](https://github.com/UiPath/uipath-typescript/tree/main/samples/react-vite-starter) lists `uipath.json` in `.gitignore`, so remove that entry first.
- **The values are fixed at build time.** After you edit `uipath.json`, rebuild and redeploy.

### 3. Register the redirect URL

After sign-in, UiPath sends the user back to the redirect URL. It only does so for URLs registered on the external application:

1. In **Admin → External Applications**, open the non-confidential application.
2. Add the app's URL as a **Redirect URL**, for example `https://my-app.example.com`.
3. Use the same URL as the app's `redirectUri`.

The match is exact: scheme, host, port, path, and trailing slash. Register the URL with and without the trailing slash, and register every URL users sign in from. A custom domain and the host's default domain are two different URLs.

`uipath.json` holds one `redirectUri`, and local development needs it to be `http://localhost:5173`. To use one file for local development and for every hosted URL, leave the local value in `uipath.json` and compute the redirect URL in code:

```typescript
import { UiPath } from '@uipath/uipath-typescript/core'
import { getAppBase } from '@uipath/uipath-typescript'

const sdk = new UiPath({
  redirectUri: window.location.origin + getAppBase(),
})
await sdk.initialize()
```

The other fields still come from `uipath.json`. Outside UiPath hosting `getAppBase()` returns `/`, so the redirect URL is the origin with a trailing slash, for example `https://my-app.example.com/`. Register that exact URL for each origin.

!!! warning "Preview deployments"
    Most hosts give every preview deployment, branch, or pull request its own generated URL. Sign-in fails with `Invalid redirect_uri` on a URL that is not registered. Sign in from a stable URL (the production domain or a fixed staging domain), or register the preview URL you need.

### 4. Use the API domain

Keep `baseUrl` set to `https://api.uipath.com`. The app calls UiPath from a different origin, and `api.uipath.com` is the domain that accepts cross-origin browser requests. With `https://cloud.uipath.com` the browser blocks the calls with a CORS error.

If the host adds a `Content-Security-Policy` header, its `connect-src` must include `https://api.uipath.com`.

### 5. Build with an absolute base path

The [pre-deployment checklist](../getting-started.md#pre-deployment-checklist) sets relative asset paths (`base: './'` in Vite), because UiPath serves the app under `/<appName>/` and injects a matching `<base href>`. An external host serves the app from the root of its domain and injects nothing, so a relative path resolves against the current route. Opening or refreshing a nested route such as `/invoices/42` then requests `/invoices/assets/…`, and the page stays blank with this console error:

```text
Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".
```

Build with an absolute base path for the external host:

=== "External hosting only"

    Set the base path in the bundler config.

    ```typescript title="vite.config.ts"
    export default defineConfig({
      base: '/',
      plugins: [react(), uipathCodedApps()],
    })
    ```

=== "UiPath and external hosting"

    Keep `base: './'` in the bundler config for UiPath, and override it in the build command on the external host.

    ```bash
    npm run build -- --base=/
    ```

    If the host does not let you change the build command, do the reverse: set `base: '/'` in the config and build with `npm run build -- --base=./` before `uip codedapp pack`.

Keep `getAppBase()` as the router `basename`. It returns `/` outside UiPath hosting, so the same router code works on both.

!!! note "Host that serves the app under a subpath"
    The steps above assume the app sits at the root of its domain. A subpath host, such as a GitHub Pages project site at `https://<user>.github.io/<repo>/`, needs two more changes. Build with that path as the base (`npm run build -- --base=/<repo>/`), and add the app root to `index.html` so that `getAppBase()` returns it:

    ```html title="index.html"
    <meta name="uipath:app-base" content="/<repo>/">
    ```

    The router `basename` and the redirect URL are then `/<repo>/` and `https://<user>.github.io/<repo>/`. Register that URL as described in [Register the redirect URL](#3-register-the-redirect-url).

### 6. Serve `index.html` for every route

A coded app is a single-page app: the browser asks the host for `/invoices/42`, and only `index.html` knows how to render it. Configure the host to answer any path that is not a file with `index.html`. Each host page shows the setting. Without it, refreshing a route or opening a link to one returns the host's 404 page.

The redirect URL needs the same treatment when it has a path. A redirect URL at the root of the domain always works.

### 7. Serve over HTTPS

Sign-in uses the browser's Web Crypto API, which browsers provide only on HTTPS pages and on `localhost`. Every host in this guide serves HTTPS on its default domain. If you add a custom domain, wait for its certificate before you test sign-in.

### 8. Keep secrets out of the build

Everything in the build output can be read by anyone who can open the app. `uipath.json` and the non-confidential client ID are meant to be public. These are not:

- A client secret or a PAT. Never pass one as `secret` in browser code.
- Any host environment variable that the bundler exposes to client code. In Vite, every variable prefixed with `VITE_` ends up in the bundle.

To call UiPath with an application identity, do it from server code on your host and keep the credential in the host's secret store. See [Secret-based Authentication](../../authentication.md#secret-based-authentication).

---

## Deploy

With the configuration in place, every host follows the same three steps:

1. Build the app. The output is the `dist` folder.
2. Publish `dist` with the host's deploy flow.
3. Open the app's URL and sign in.

The host pages give the commands and settings for step 2.

---

## Hosting on UiPath and externally

One project can be deployed to both:

- Build each target with its own base path, as shown in [Build with an absolute base path](#5-build-with-an-absolute-base-path).
- Compute the redirect URL in code, as shown in [Register the redirect URL](#3-register-the-redirect-url). On UiPath it resolves to the app's `uipath.host` URL, and on the external host to that host's origin.
- Deploy to UiPath with the usual [`uip codedapp` commands](../getting-started.md#deploy). The platform injects its own configuration there.

!!! tip "A separate configuration file per environment"
    To build against a different tenant or external application on the external host, keep those values in a second file and pass its path to the bundler plugin:

    ```typescript title="vite.config.ts"
    uipathCodedApps({ configPath: process.env.UIPATH_CONFIG ?? 'uipath.json' })
    ```

    Then set `UIPATH_CONFIG=uipath.hosted.json` in the host's build environment.

---

## Calls that need a folder

On UiPath hosting the platform tells the SDK which Orchestrator folder the app is deployed in, and a call that needs a folder and names none uses that folder. An externally hosted app is not deployed in a folder, so such a call fails with an error that asks for a folder context.

Pass `folderId`, `folderKey` or `folderPath` on those calls. To set a default for the whole app instead, add `folderKey` to `uipath.json`. The build writes it into the page as the `uipath:folder-key` meta tag, and the SDK uses that as the default folder:

```json title="uipath.json"
{
  "folderKey": "<folder-key>"
}
```

---

## Not available outside UiPath hosting

- **[Public coded apps](../getting-started.md#public-coded-apps-preview).** The platform holds the confidential application's secret and makes the calls for the visitor. An external host has no equivalent, so users always sign in.
- **[Coded action apps](../../coded-action-apps/getting-started.md).** Action Center loads the app from UiPath.
- **[Deploying with Solutions](../getting-started.md#deploy-with-solutions)** and the deploy-time settings that come with it.
- **Deployment environment variables.** The SDK's `env` reads the `UIPATH_APPS_*` values from an `env.js` file that UiPath writes next to `index.html` when it deploys the app, and the platform adds the `<script>` tag that loads it. An external host has neither, so `env` is empty and every read returns `undefined`. Give each read a fallback in code, or supply the value at build time in a `VITE_` variable. See [Keep secrets out of the build](#8-keep-secrets-out-of-the-build).
- **Managing the deployed app in UiPath.** The app does not appear in Orchestrator, and `uip codedapp` commands such as `deploy` and `delete` do not apply to it. Versions, rollback and access to the site are managed on the host.

Signing in still requires a UiPath account in your organization, and every SDK call runs with that user's permissions. The static files themselves are served to anyone who can reach the URL, so use the host's access controls if the app's code should not be public.

---

## Troubleshooting

- **`invalid_request` / `Invalid redirect_uri` on sign-in.** The URL the app runs on is not registered on the external application, or differs from the app's `redirectUri` by a trailing slash, the scheme, or the host. See [Register the redirect URL](#3-register-the-redirect-url) and [Authentication Errors](../../FAQ.md#authentication-errors).
- **`invalid_scope` on sign-in.** `scope` in `uipath.json` requests a scope that the external application does not grant.
- **`UiPath SDK configuration not found`.** The build ran without `uipath.json`, or the bundler plugin is not in the bundler config. Check that the host's build has the file, and that `dist/index.html` contains the `uipath:*` meta tags.
- **`UiPath SDK configuration is incomplete`.** A field is missing from `uipath.json`. The message names it. An externally hosted app needs all six fields.
- **Blank page on a nested route, with a module script MIME type error.** The build uses relative asset paths. See [Build with an absolute base path](#5-build-with-an-absolute-base-path).
- **404 when refreshing or opening a link to a route.** The host is not serving `index.html` for unknown paths. See [Serve `index.html` for every route](#6-serve-indexhtml-for-every-route).
- **CORS error on API calls.** `baseUrl` is not `https://api.uipath.com`. See [CORS Issues](../../FAQ.md#cors-issues).
- **A call fails asking for a folder context.** See [Calls that need a folder](#calls-that-need-a-folder).
- **Changed `uipath.json` but the app still uses the old values.** The configuration is fixed at build time. Rebuild, redeploy, then sign out or close the tab so a token cached under the old values is not reused.

---

## Related docs

- [Coded Apps → Getting Started](../getting-started.md)
- [Authentication](../../authentication.md)
- [OAuth Scopes](../../oauth-scopes.md)
- [App Builder Integrations → Getting Started](../../ai-app-builders/getting-started.md)
- [FAQ](../../FAQ.md)
