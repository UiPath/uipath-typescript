# Lovable

Host a coded app on Lovable by publishing it. The published app is served from a `lovable.app` address or a custom domain.

!!! info "Builds on External Hosting"
    This page covers the Lovable-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

To build the app in Lovable and deploy it to UiPath instead, see [App Builder Integrations → Lovable](../../ai-app-builders/lovable.md).

---

## Step 1: Build a static single-page app

Lovable's hosting serves the root `index.html` for page routes, so client-side routing works without a rewrite rule. This requires a static build with `index.html` at the root of the output.

New Lovable projects may start as a server-rendered app. Keep the app a static single-page app, as described in [App Builder Integrations → Lovable](../../ai-app-builders/lovable.md#step-2-build-your-app).

---

## Step 2: Set the base path

Lovable builds the project with its build script, so set the base path in the bundler config:

```typescript title="vite.config.ts"
export default defineConfig({
  base: '/',
  plugins: [react(), uipathCodedApps()],
})
```

If you also deploy the app to UiPath, build that package with `npm run build -- --base=./`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

---

## Step 3: Publish

1. Select **Publish** in the top-right corner of the editor.
2. Under **Website URL**, keep the suggested `lovable.app` address or change the subdomain.
3. Select **Publish**. Lovable confirms with **Your website is live** and the URL.

The live site is a snapshot of the last publish. To ship later changes, select **Publish**, and then **Publish changes**.

---

## Step 4: Register the redirect URL

Register the published URL on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`:

```text
https://<app>.lovable.app
https://<app>.lovable.app/
```

Changing the subdomain moves the site to a new address, so register the new URL when you do.

Custom domains are available on Lovable's paid plans. When a custom domain is set as primary, the `lovable.app` address redirects to it, so register the custom domain as the redirect URL.

!!! warning "The editor preview is a different URL"
    The preview in the editor runs on its own URL, of the form `https://id-preview--<project-id>.lovable.app`, and requires a Lovable sign-in. Sign in to the app from the published URL.

---

## Troubleshooting

- **Edits are not visible on the published site.** Lovable does not publish changes automatically. Select **Publish → Publish changes**.
- **Blank page on a nested route.** The build uses relative asset paths. See Step 2.
- **Sign-in fails after connecting a custom domain.** The `lovable.app` address now redirects to the custom domain, which is not registered as a redirect URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Lovable: Publish](https://docs.lovable.dev/features/publish)
- [Lovable: Hosting](https://docs.lovable.dev/features/hosting)
- [Lovable: Custom domains](https://docs.lovable.dev/features/custom-domain)
