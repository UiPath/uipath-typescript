# Vercel

Host a coded app on Vercel, either by publishing it from v0 or by deploying a project from Git or the Vercel CLI. The app is served from the project's `vercel.app` domain or a custom domain.

!!! info "Builds on External Hosting"
    This page covers the Vercel-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

To build the app in v0 and deploy it to UiPath instead, see [App Builder Integrations → Vercel (v0)](../../ai-app-builders/vercel.md).

---

## Step 1: Serve `index.html` for every route

Add a `vercel.json` at the project root:

```json title="vercel.json"
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

Vercel serves a file when one exists at the requested path, so assets are not affected.

---

## Step 2: Set the build

Vercel detects Vite and fills in the build command and the output directory. In the project's build settings, check that:

- **Output Directory** is `dist`.
- **Build Command** produces an absolute base path. If `vite.config.ts` keeps `base: './'` for UiPath hosting, set the command to `npm run build -- --base=/`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

`uipath.json` must be in the project Vercel builds from. With a Git-connected project, commit it.

---

## Step 3: Deploy

=== "From v0"

    1. In the chat header, select **Publish**.
    2. Confirm the Vercel project name, the visibility, and the `vercel.app` domain.
    3. Select **Publish** to start the production deployment.

    To ship later changes, select **Publish Changes**. The production URL does not change between deployments.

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
- **Blank page on a nested route.** The build uses relative asset paths. See Step 2.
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
