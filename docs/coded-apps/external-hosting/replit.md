# Replit

Host a coded app on Replit by publishing it. The published app is served from a `replit.app` address or a custom domain.

!!! info "Builds on External Hosting"
    This page covers the Replit-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

To build the app in Replit and deploy it to UiPath instead, see [App Builder Integrations → Replit](../../ai-app-builders/replit.md).

---

## Step 1: Choose the deployment type

Replit publishes an app as one of several deployment types. Two of them fit a coded app:

| Deployment type | Use it when |
|---|---|
| **Static pages** | The app has no server. Replit builds it and serves the output directly. Static deployments run in North America only |
| **Autoscale** | Static pages is not available for the app. Replit's documentation excludes apps created with Replit Agent from static deployments, so a small web server serves the build output instead |

Select the type under **Publish → Settings → Advanced settings → Deployment type**.

---

## Step 2: Configure the deployment

=== "Static pages"

    1. Add the build command and a rewrite that sends every route to `index.html` to the `.replit` file at the root of the project:

        ```toml title=".replit"
        [deployment]
        deploymentTarget = "static"
        build = "npm run build -- --base=/"
        publicDir = "dist"

        [[deployment.rewrites]]
        from = "/*"
        to = "/index.html"
        ```

    2. Install the dependencies in the **Shell** with `npm ci`, if the app has not been run in the workspace yet.
    3. In the publishing settings, under **Advanced settings**, set **Deployment type** to **Static pages** and **Public directory** to `dist`.

    A file that exists is served as is, so assets are not affected by the rewrite. Republish after you change these settings.

=== "Autoscale"

    Set the build command to `npm run build -- --base=/`, and the run command to a static file server that serves `dist` and answers unknown paths with `index.html`. For example, with the [`serve`](https://www.npmjs.com/package/serve) package:

    ```bash
    npx serve -s dist
    ```

    The server must listen on the port Replit exposes for the app.

In both cases `--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

---

## Step 3: Publish

1. Select **Publish**.
2. Under **Domain**, keep the suggested `.replit.app` name or change it.
3. Under **Who can access your app**, choose the audience: **Public**, **Password protected**, **Workspace only**, or **Invite only**.
4. Select **Publish**. Replit confirms that the project is live and shows its URL.

With **Invite only**, Replit asks visitors to sign in to Replit before it serves the app, and UiPath sign-in works the same way after that. A team workspace may default to **Invite only**.

Changes you make in the editor afterwards do not reach the published app until you publish again.

---

## Step 4: Register the redirect URL

Register the published URL on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`:

```text
https://<app>.replit.app
https://<app>.replit.app/
```

If you connect a custom domain, register that URL as well.

!!! warning "Development URLs change"
    The development URL of a Replit App (`*.replit.dev`) is live only while you work on the app and can change each time you reopen it. Register it only for a quick test, and use the published URL for anything users sign in to.

---

## Troubleshooting

- **Static pages is not offered as a deployment type.** Use an Autoscale deployment.
- **404 when refreshing a route.** The rewrite is missing from `.replit`, or the app was not republished after it was added. With Autoscale, the server is not running in single-page mode (`-s`).
- **Blank page on a nested route.** The build uses relative asset paths. See Step 2.
- **Sign-in fails after the workspace was reopened.** The app is running on a development URL that has changed. Sign in from the published URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Replit Static Deployments](https://docs.replit.com/cloud-services/deployments/static-deployments)
- [Replit App configuration (`.replit`)](https://docs.replit.com/replit-app/configuration)
- [Replit custom domains](https://docs.replit.com/features/publishing/custom-domains)
