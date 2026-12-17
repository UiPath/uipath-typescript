# Vercel

Host a coded app on Vercel, either by publishing it from v0 or by deploying a project from Git or the Vercel CLI. The app is served from the project's `vercel.app` domain or a custom domain.

!!! info "Builds on External Hosting"
    This page covers the Vercel-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

To build the app in v0 and deploy it to UiPath instead, see [App Builder Integrations → Vercel (v0)](../../ai-app-builders/vercel.md).

---

## Step 1: Add `vercel.json`

Add a `vercel.json` at the project root. It sets the build and serves `index.html` for every route:

```json title="vercel.json"
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "npm run build -- --base=/",
  "outputDirectory": "dist",
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

- `buildCommand` overrides `base: './'` from `vite.config.ts` with an absolute base path. Leave `--base=/` out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).
- `rewrites` only applies when no file exists at the requested path, so assets are not affected.

You can set the build command and output directory in the project's build settings instead of in this file.

---

## Step 2: Make `uipath.json` part of the build

Vercel builds the app from the files it receives, so `uipath.json` must be among them. Commit it, and make sure `.gitignore` does not list it.

---

## Step 3: Deploy

=== "From v0"

    1. In the chat header, select **Publish**.
    2. Enter the **Project name**, which becomes the Vercel project name, and select **Continue**.
    3. Check **Visibility** and the `vercel.app` domain under **Domains**, and then select **Publish**.

    v0 shows the production deployment and its domain when it is ready. To ship later changes, select **Publish**, and then **Update**. The production URL does not change between deployments.

    !!! note "The preview in v0"
        v0's in-chat preview runs the Vite dev server on a `vercel.run` address. Vite refuses that host with `Blocked request. This host is not allowed` until the host is added to `server.allowedHosts` in the Vite config. This affects the preview only: the published site is the production build.

=== "From Git"

    Import the repository as a new project in Vercel. Every push to the production branch creates a production deployment, and every other branch gets a preview deployment.

=== "From the CLI"

    ```bash
    npm install -g vercel
    vercel --prod
    ```

    Without `--prod`, `vercel` creates a preview deployment. The first deployment of a new project is always a production deployment.

---

## Step 4: Register the redirect URL

Register the production domain on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`:

```text
https://<project>.vercel.app
https://<project>.vercel.app/
```

If you add a custom domain under **Settings → Domains**, register that URL as well.

!!! warning "Preview deployments"
    Each preview deployment has its own URL. A commit URL (`<project>-<hash>-<scope>.vercel.app`) is different for every deployment. A branch URL (`<project>-git-<branch>-<scope>.vercel.app`) stays the same across pushes to that branch, so it can be registered for a long-lived staging branch.

    New projects also start with Vercel Authentication on everything except the production domains. Visitors to a preview deployment must sign in to Vercel before they reach the app.

---

## Troubleshooting

- **404 when refreshing a route.** `vercel.json` is missing or is not at the project root.
- **Blank page on a nested route.** The build uses relative asset paths. See Step 1.
- **`UiPath SDK configuration not found`.** `uipath.json` is not in the repository Vercel builds from.
- **Sign-in works on the production domain but fails on a preview URL.** The preview URL is not registered as a redirect URL.
- **A value set under Environment Variables is not visible in the app.** In a Vite app only variables prefixed with `VITE_` reach browser code, and a changed variable applies only to new deployments. Never put a secret in a `VITE_` variable.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- [Vercel generated URLs](https://vercel.com/docs/deployments/generated-urls)
- [v0 deployments](https://v0.app/docs/deployments)
