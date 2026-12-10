# Google Cloud

Host a coded app on Google Cloud. Firebase Hosting is the service built for static single-page apps, and a Firebase project is a Google Cloud project, so it is the one to use unless you have a reason not to.

!!! info "Builds on External Hosting"
    This page covers the Google Cloud-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

| Service | Use it when | Default domain |
|---|---|---|
| [Firebase Hosting](#firebase-hosting) | Hosting a single-page app. Includes HTTPS, custom domains, and preview channels | `*.web.app`, `*.firebaseapp.com` |
| [Cloud Storage with a load balancer](#cloud-storage-with-a-load-balancer) | You already serve static sites from Cloud Storage behind an Application Load Balancer | Your own domain |
| Cloud Run | The app has its own server and ships as a container. See [Deploy from source](https://docs.cloud.google.com/run/docs/deploying-source-code) | `*.run.app` |

---

## Firebase Hosting

### Step 1: Configure hosting

Add `firebase.json` at the root of the app. It names the folder to serve and rewrites every route to `index.html`:

```json title="firebase.json"
{
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [
      {
        "source": "**",
        "destination": "/index.html"
      }
    ]
  }
}
```

Firebase Hosting applies a rewrite only when no file exists at the requested path, so assets are not affected.

Running `firebase init hosting` creates the same file when you choose `dist` as the public directory and select the single-page app option.

### Step 2: Deploy

Create a Firebase project in the [Firebase console](https://console.firebase.google.com/) if you do not have one. Then sign in with the Firebase CLI, build, and deploy to that project:

```bash
npm install -g firebase-tools
firebase login

npm run build -- --base=/
firebase deploy --only hosting --project <project-id>
```

`--project` is not needed once `.firebaserc` records the project, which `firebase init hosting` and `firebase use --add` both do.

`--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

To deploy from GitHub, run `firebase init hosting:github`. It adds a workflow that deploys every pull request to a preview channel and, optionally, deploys to the live site on merge. `uipath.json` must be committed, because the workflow builds from the repository.

### Step 3: Register the redirect URL

Firebase serves the site on two domains:

```text
https://<project-id>.web.app
https://<project-id>.firebaseapp.com
```

Register the one users open on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`. Register both if users may open either, and compute the redirect URL in code as shown in [Register the redirect URL](index.md#3-register-the-redirect-url). If you connect a custom domain, register that URL as well.

!!! warning "Preview channels"
    `firebase hosting:channel:deploy <channel>` deploys to a temporary URL of the form `https://<project-id>--<channel>-<hash>.web.app`, which expires after 7 days by default. Sign-in works there only if that URL is registered as a redirect URL.

---

## Cloud Storage with a load balancer

A bucket can serve the `dist` folder, with these conditions:

- The bucket's website settings apply only to requests that arrive through your own domain. There is no default HTTPS URL that serves the app.
- HTTPS on that domain requires an external Application Load Balancer with the bucket as its backend.
- The bucket answers an unknown path with its error page and an HTTP `404` status.

Set the main page and the error page to `index.html`, then upload the build:

```bash
gcloud storage buckets update gs://<bucket> --web-main-page-suffix=index.html --web-error-page=index.html

npm run build -- --base=/
gcloud storage rsync dist gs://<bucket> --recursive --delete-unmatched-destination-objects
```

With this setup, routes other than `/` load the app but carry a `404` status. To return `200` instead, add a custom error response policy to the load balancer's URL map. See [Configure custom error responses](https://docs.cloud.google.com/load-balancing/docs/https/configure-custom-error-responses), which is supported on the global external Application Load Balancer.

Follow [Host a static website](https://docs.cloud.google.com/storage/docs/hosting-static-website) for the bucket permissions, the load balancer, and the certificate. Register your domain as the redirect URL.

---

## Troubleshooting

- **404 when refreshing a route on Firebase Hosting.** The `rewrites` entry is missing from `firebase.json`, or `public` does not point at `dist`.
- **Firebase deploys an empty or default page.** The app was not built before `firebase deploy`, or `public` points at a folder other than the build output.
- **Blank page on a nested route.** The build uses relative asset paths. Build with `--base=/`.
- **Sign-in fails on a preview channel, or on `firebaseapp.com` but not `web.app`.** That URL is not registered as a redirect URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Firebase Hosting: get started](https://firebase.google.com/docs/hosting/quickstart)
- [Firebase Hosting: configure hosting behavior](https://firebase.google.com/docs/hosting/full-config)
- [Cloud Storage: host a static website](https://docs.cloud.google.com/storage/docs/hosting-static-website)
