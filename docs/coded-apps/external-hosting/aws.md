# AWS

Host a coded app on AWS, either with Amplify, which builds and hosts the app for you, or with an S3 bucket behind a CloudFront distribution.

!!! info "Builds on External Hosting"
    This page covers the AWS-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

| Service | Use it when | Default domain |
|---|---|---|
| [AWS Amplify](#aws-amplify) | You want AWS to build and host the app. AWS recommends it for new web apps | `*.amplify.app` |
| [Amplify Hosting](#amplify-hosting) | The app is already on Amplify Hosting | `*.amplifyapp.com` |
| [S3 with CloudFront](#s3-with-cloudfront) | You manage the bucket, the CDN, and anything in front of it yourself | `*.cloudfront.net` |

In every option `--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

---

## AWS Amplify

### Step 1: Configure the app

Add an `amplify.jsonc` file at the root of the app, with the build settings and the single-page fallback:

```json title="amplify.jsonc"
{
  "name": "<app-name>",
  "deploy": {
    "install": "npm ci",
    "build": "npm run build -- --base=/",
    "output_directory": "dist"
  },
  "spa_fallback": "/index.html"
}
```

`spa_fallback` is served for any request that matches no built file. A request for a missing file with an extension, such as `/assets/old.js`, still returns a 404.

### Step 2: Deploy

=== "Console"

    1. In the AWS Amplify console, select **Create app**, and then **Continue with .zip upload**.
    2. Upload a zip of the project with `amplify.jsonc` at its root. Leave `node_modules` and `dist` out.
    3. Keep **Build** selected, so that Amplify builds the source with the settings from `amplify.jsonc`.
    4. Select **Create and deploy**.

    Amplify deploys to the `production` environment and shows the app's domain.

=== "AWS CLI"

    Amplify is driven from the AWS CLI v2, through the `aws amplifygen3` commands. Sign in with `aws login` or any other method the AWS CLI supports, and configure a region. From the app folder:

    ```bash
    aws amplifygen3 deploy --env production
    ```

    `deploy` targets the `preview` environment unless you pass `--env production`. The first deploy creates the app and its IAM roles, builds the source in Amplify, and prints the app's URL, `https://<app-name>.amplify.app`. Without a configured region the command stops with `No AWS region is configured`. Pass `--region` or set `AWS_REGION`.

    To build in your own pipeline and upload the result, run `aws amplifygen3 deploy --prebuilt --env production`. It uploads the folder named by `deploy.output_directory`. See [Getting started](https://docs.aws.amazon.com/amplify/latest/userguide/getting-started.html) in the AWS Amplify User Guide for the first-time setup.

You can also connect a GitHub or GitLab repository, in which case the production branch deploys to `production` and every other branch to `preview`.

### Step 3: Register the redirect URL

Use the domain shown after the deploy. The production URL has the form:

```text
https://<app-name>.amplify.app
```

Register it on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`. If another app already has the name, Amplify adds a suffix, so copy the URL from the console or the deploy output.

!!! warning "Preview environments"
    A preview deployment has its own URL, such as `https://preview-xxxx--<app-name>.amplify.app`. Sign-in works there only if that URL is registered as a redirect URL.

---

## Amplify Hosting

### Step 1: Add the rewrite rule

A new app starts with one rule that serves `index.html` for unknown paths with a `404` status. Replace it with a `200` rewrite: in the Amplify console, open **Hosting → Rewrites and redirects → Manage redirects** and set the rules to:

```json
[
  {
    "source": "</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>",
    "status": "200",
    "target": "/index.html",
    "condition": null
  }
]
```

It rewrites every path to `index.html` except paths that end in one of the listed file extensions. The backslash is doubled because the editor takes JSON: with a single backslash it rejects the rule with `Bad escaped character in JSON`.

### Step 2: Set the build

For a Git-connected app, add `amplify.yml` at the root of the repository:

```yaml title="amplify.yml"
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build -- --base=/
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
```

`uipath.json` must be committed, because Amplify builds from the repository.

To deploy without Git, build locally with `npm run build -- --base=/`, zip the contents of `dist` (not the folder itself), and upload the archive with **Deploy an app → Deploy without Git → Drag and drop**. The branch name you enter there becomes the first part of the URL.

### Step 3: Register the redirect URL

Each branch is served from its own URL:

```text
https://<branch>.<app-id>.amplifyapp.com
```

Register the URL of the branch users sign in to, with and without a trailing slash. Pull request previews get separate URLs that must be registered before sign-in works on them.

---

## S3 with CloudFront

Use a private bucket as the origin and let CloudFront serve it over HTTPS. An S3 website endpoint on its own is not an option, because it does not support HTTPS.

### Step 1: Create the bucket and the distribution

1. Create an S3 bucket and keep **Block all public access** on.
2. In the CloudFront console, select **Create distribution** and go through the wizard:
    - **Get started.** Enter a name and keep **Single website configuration**.
    - **Specify origin.** Choose **Amazon S3**, enter the bucket as the **S3 origin**, and keep **Allow private S3 bucket access to CloudFront** and **Use recommended origin settings** selected. CloudFront then writes the bucket policy that restricts the bucket to this distribution.
    - **Enable security.** AWS WAF is selected by default and is billed separately. Choose **Do not enable security protections** if you do not need it.
3. In the distribution's general settings, set **Default root object** to `index.html`.

### Step 2: Serve `index.html` for every route

S3 answers a request for an object that does not exist with `403` or `404`, depending on the bucket policy. On the distribution's **Error pages** tab, create a custom error response for each:

| HTTP error code | Response page path | HTTP response code |
|---|---|---|
| `403` | `/index.html` | `200` |
| `404` | `/index.html` | `200` |

### Step 3: Deploy

```bash
npm run build -- --base=/
aws s3 sync dist s3://<bucket> --delete
aws cloudfront create-invalidation --distribution-id <distribution-id> --paths "/*"
```

The invalidation makes CloudFront fetch the new `index.html` instead of serving a cached copy.

### Step 4: Register the redirect URL

```text
https://<distribution-domain-name>
```

The distribution domain name is on the distribution's **General** tab and looks like `d1234567890abc.cloudfront.net`. It is not the distribution ID that you pass to `create-invalidation`. Register the URL on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`. If you attach your own domain to the distribution, register that URL as well.

---

## Troubleshooting

- **The deploy succeeded but the live site did not change (AWS Amplify).** The deploy went to `preview`. Pass `--env production`.
- **404 or "Access Denied" when refreshing a route.** The single-page fallback is missing: `spa_fallback` on AWS Amplify, the rewrite rule on Amplify Hosting, or the two custom error responses on CloudFront.
- **The old version is still served after a deploy (CloudFront).** `index.html` is cached. Create an invalidation.
- **`Your account must be verified before you can add new CloudFront resources`.** AWS has not yet cleared the account for CloudFront. Open an AWS Support case and include the message, as it asks, or use Amplify in the meantime.
- **Blank page on a nested route.** The build uses relative asset paths. Build with `--base=/`.
- **Sign-in fails on a branch or preview URL.** That URL is not registered as a redirect URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [AWS Amplify User Guide](https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html)
- [Amplify Hosting: redirect and rewrite examples](https://docs.aws.amazon.com/amplify/hosting/userguide/redirect-rewrite-examples.html)
- [CloudFront: restrict access to an S3 origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)
- [CloudFront: custom error responses](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/custom-error-pages-procedure.html)
