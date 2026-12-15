# Google Cloud

Host a coded app on Google Cloud. Firebase Hosting is the service built for static single-page apps, and a Firebase project is a Google Cloud project, so it is the one to use unless you have a reason not to.

!!! info "Builds on External Hosting"
    This page covers the Google Cloud-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

| Service | Use it when | Default domain |
|---|---|---|
| [Firebase Hosting](#firebase-hosting) | Hosting a single-page app. Includes HTTPS, custom domains, and preview channels | `*.web.app`, `*.firebaseapp.com` |
| [Cloud Storage with a load balancer](#cloud-storage-with-a-load-balancer) | You already serve static sites from Cloud Storage behind an Application Load Balancer | Your own domain |
| [Cloud Run](#cloud-run) | The app ships as a container, or you want a web server such as nginx in front of the build | `*.run.app` |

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

- HTTPS needs an external Application Load Balancer with the bucket as its backend, and a domain you control for the certificate.
- The bucket's main page and error page settings apply to requests that come through the load balancer.
- With only those settings, a route such as `/invoices/42` is answered with the app's `index.html` but an HTTP `404` status. A URL map rule changes the status to `200`.
- The load balancer's forwarding rule is billed for every hour it exists. Delete it when you stop using it.

### Step 1: Create the bucket and upload the build

```bash
gcloud storage buckets create gs://<bucket> --location=<region> --uniform-bucket-level-access
gcloud storage buckets update gs://<bucket> --web-main-page-suffix=index.html --web-error-page=index.html
gcloud storage buckets add-iam-policy-binding gs://<bucket> --member=allUsers --role=roles/storage.objectViewer

npm run build -- --base=/
gcloud storage rsync dist gs://<bucket> --recursive --delete-unmatched-destination-objects
```

`--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

The second command makes `index.html` both the main page and the error page. The third makes the bucket's objects public, which is what a public static site needs.

### Step 2: Create the load balancer

Reserve a global address:

```bash
gcloud compute addresses create <ip-name> --network-tier=PREMIUM --ip-version=IPV4 --global
gcloud compute addresses describe <ip-name> --global --format="value(address)"
```

The certificate needs a domain name that resolves to this address. Create an `A` record for your domain that points to it. If you do not have a domain, Cloud Endpoints can give the address a name under `cloud.goog`. Save this as `endpoints.yaml`, with your names and the address filled in:

```yaml title="endpoints.yaml"
swagger: "2.0"
info:
  title: <service-name>
  version: "1.0.0"
host: "<service-name>.endpoints.<project-id>.cloud.goog"
x-google-endpoints:
- name: "<service-name>.endpoints.<project-id>.cloud.goog"
  target: "<ip-address>"
paths: {}
```

```bash
gcloud endpoints services deploy endpoints.yaml
```

The command can keep waiting for a rollout for several minutes. The name resolves before it finishes. Use `<service-name>.endpoints.<project-id>.cloud.goog` as `<domain>` in the next commands. See [Cloud Endpoints DNS](https://docs.cloud.google.com/endpoints/docs/openapi/cloud-goog-dns-configure).

Create the backend bucket and the URL map, and request a Google-managed certificate for the domain:

```bash
gcloud compute backend-buckets create <backend-name> --gcs-bucket-name=<bucket>
gcloud compute url-maps create <map-name> --default-backend-bucket=<backend-name>
gcloud compute ssl-certificates create <cert-name> --domains=<domain> --global
```

Attach the certificate and open port 443:

```bash
gcloud compute target-https-proxies create <proxy-name> --url-map=<map-name> --ssl-certificates=<cert-name>
gcloud compute forwarding-rules create <rule-name> \
    --load-balancing-scheme=EXTERNAL_MANAGED --network-tier=PREMIUM \
    --address=<ip-name> --global --target-https-proxy=<proxy-name> --ports=443
```

The certificate starts as `PROVISIONING`. Check it with:

```bash
gcloud compute ssl-certificates describe <cert-name> --global --format="value(managed.status)"
```

When it reads `ACTIVE`, `https://<domain>` serves the app. In a test it took about 11 minutes. See [Use Google-managed SSL certificates](https://docs.cloud.google.com/load-balancing/docs/ssl-certificates/google-managed-certs) if it stays in `PROVISIONING`.

### Step 3: Return `200` for every route

Without this step, `https://<domain>/invoices/42` loads the app but with a `404` status. A custom error response rule on the URL map serves `/index.html` with a `200` status when the bucket returns `404`. For the URL map created above, the complete file is:

```yaml title="url-map.yaml"
name: <map-name>
defaultService: https://www.googleapis.com/compute/v1/projects/<project-id>/global/backendBuckets/<backend-name>
defaultCustomErrorResponsePolicy:
  errorResponseRules:
  - matchResponseCodes:
    - '404'
    path: /index.html
    overrideResponseCode: 200
  errorService: https://www.googleapis.com/compute/v1/projects/<project-id>/global/backendBuckets/<backend-name>
```

```bash
gcloud compute url-maps import <map-name> --source=url-map.yaml --global
```

Quote the status code as `'404'`. The import rejects a bare number. The rule takes several minutes to apply, so a route can keep returning `404` for a while after the import finishes. A request for a missing file, such as `/assets/old.js`, now returns the app's `index.html` with a `200` status as well. See [Configure custom error responses](https://docs.cloud.google.com/load-balancing/docs/https/configure-custom-error-responses).

### Step 4: Register the redirect URL

```text
https://<domain>
```

Register the domain on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`.

!!! note "Caching"
    Cloud Storage serves public objects with `Cache-Control: public, max-age=3600` unless the object sets its own value, so a replaced `index.html` can keep being served from cache for up to an hour.

---

## Cloud Run

Cloud Run runs the app as a container. Use it when the app already ships as one, or when you want a web server such as nginx in front of the build. The container serves `dist` and falls back to `index.html` for every route.

### Step 1: Add a Dockerfile and a server configuration

```dockerfile title="Dockerfile"
FROM nginx:alpine
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY dist /usr/share/nginx/html
```

```nginx title="nginx.conf"
server {
  listen ${PORT};
  root /usr/share/nginx/html;
  location / {
    try_files $uri /index.html;
  }
}
```

Cloud Run tells the container which port to listen on through the `PORT` variable. The nginx image fills `${PORT}` in when it starts, and leaves `$uri` alone.

### Step 2: Keep `dist` in the upload

`gcloud run deploy --source` leaves out the files listed in `.gitignore`. The Vite starter lists `dist`, and the container build fails without it. Add a `.gcloudignore` file, which replaces `.gitignore` for the upload:

```text title=".gcloudignore"
node_modules/
```

### Step 3: Deploy

Enable the services that a source deployment uses, build the app, and deploy:

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

npm run build -- --base=/
gcloud run deploy <service> --source . --region <region> --allow-unauthenticated
```

`--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. `--allow-unauthenticated` makes the service public, which a browser app needs.

The first deployment in a project creates an Artifact Registry repository named `cloud-run-source-deploy` and a Cloud Storage bucket for the uploaded source. When it finishes, the command prints the service URL.

!!! warning "Build permission error"
    A project that was created recently can fail the build with `Invalid build request … does not have storage.objects.get access`. Grant the Cloud Run Builder role to the default Compute Engine service account, wait a minute, and deploy again:

    ```bash
    gcloud projects add-iam-policy-binding <project-id> \
        --member=serviceAccount:<project-number>-compute@developer.gserviceaccount.com \
        --role=roles/run.builder
    ```

    See [Deploy services from source code](https://docs.cloud.google.com/run/docs/deploying-source-code).

### Step 4: Register the redirect URL

```text
https://<service>-<project-number>.<region>.run.app
```

Register the service URL that the deploy command printed on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`. If you map a custom domain to the service, register that URL as well.

---

## Troubleshooting

- **404 when refreshing a route on Firebase Hosting.** The `rewrites` entry is missing from `firebase.json`, or `public` does not point at `dist`.
- **Firebase deploys an empty or default page.** The app was not built before `firebase deploy`, or `public` points at a folder other than the build output.
- **Blank page on a nested route.** The build uses relative asset paths. Build with `--base=/`.
- **Sign-in fails on a preview channel, or on `firebaseapp.com` but not `web.app`.** That URL is not registered as a redirect URL.
- **A route returns `404` on Cloud Storage behind a load balancer.** Step 3 is not applied yet. The URL map rule takes several minutes to take effect.
- **The Cloud Run build fails.** Either `dist` is in `.gitignore` without a `.gcloudignore`, or the default Compute Engine service account lacks the Cloud Run Builder role. See the steps in [Cloud Run](#cloud-run).

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Firebase Hosting: get started](https://firebase.google.com/docs/hosting/quickstart)
- [Firebase Hosting: configure hosting behavior](https://firebase.google.com/docs/hosting/full-config)
- [Cloud Storage: host a static website](https://docs.cloud.google.com/storage/docs/hosting-static-website)
- [Load balancer backend buckets](https://docs.cloud.google.com/load-balancing/docs/https/ext-load-balancer-backend-buckets)
- [Cloud Run: deploy services from source code](https://docs.cloud.google.com/run/docs/deploying-source-code)
