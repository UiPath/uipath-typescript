# Bolt

Host a coded app on Bolt's built-in hosting. The published app is served from a `bolt.host` address or a custom domain.

!!! info "Builds on External Hosting"
    This page covers the Bolt-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

To build the app in Bolt and deploy it to UiPath instead, see [App Builder Integrations → Bolt](../../ai-app-builders/bolt.md).

---

## Step 1: Serve `index.html` for every route

Add a `_redirects` file to the `public` folder, so that the build copies it to the root of `dist`:

```text title="public/_redirects"
/* /index.html 200
```

If the project has a `netlify.toml`, add the same rule there as a redirect instead.

---

## Step 2: Set the base path

Bolt builds the project with its build script, so set the base path in the bundler config:

```typescript title="vite.config.ts"
export default defineConfig({
  base: '/',
  plugins: [react(), uipathCodedApps()],
})
```

If you also deploy the app to UiPath, build that package with `npm run build -- --base=./`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

---

## Step 3: Publish

1. Select **Publish** in the top right.
2. In the **Publish your project** menu, select **Publish** again.

Bolt builds the project and reports **Your site is live** with a generated `bolt.host` address. You can rename it from the same menu.

Changes you make afterwards are not applied to the published site. To publish them, open the **Publish** menu and select **Update**.

---

## Step 4: Register the redirect URL

Register the published URL on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`:

```text
https://<site>.bolt.host
https://<site>.bolt.host/
```

Register the new URL again if you rename the site, connect a custom domain, or switch the hosting provider to Netlify (which serves the site from a `netlify.app` address).

!!! warning "The preview URL changes between sessions"
    Bolt's preview runs on a `webcontainer-api.io` address that is different in every session. Register it only for a quick test, and use the published URL for anything users sign in to.

---

## Troubleshooting

- **"Page not found" on every page except the home page.** The `_redirects` file is missing from the published site. Add it under `public`, then **Publish → Update**.
- **Blank page on a nested route.** The build uses relative asset paths. See Step 2.
- **Edits are not visible on the published site.** Bolt does not publish changes automatically. Select **Publish → Update**.
- **Sign-in fails in the preview.** The preview URL is not registered, and it changes between sessions. Sign in from the published URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Bolt: Publish your project](https://support.bolt.new/bolt-cloud/hosting/publish)
- [Bolt: Connect a custom domain](https://support.bolt.new/bolt-cloud/domains/connect)
- [Bolt: Publishing issues](https://support.bolt.new/troubleshooting/publish-issues)
