# Azure

Host a coded app on Microsoft Azure. Azure Static Web Apps is the service built for single-page apps and is the one to use unless you have a reason not to.

!!! info "Builds on External Hosting"
    This page covers the Azure-specific steps. Complete [What every host needs](index.md#what-every-host-needs) first: the non-confidential external application, `uipath.json`, the redirect URL, and the base path.

| Service | Use it when | Default domain |
|---|---|---|
| [Static Web Apps](#static-web-apps) | Hosting a single-page app. Includes HTTPS, custom domains, and pull request environments | `*.azurestaticapps.net` |
| [Storage static website](#storage-static-website) | You already serve static sites from a storage account | `*.web.core.windows.net` |
| App Service | The app has its own server. See the [App Service overview](https://learn.microsoft.com/azure/app-service/overview) | `*.azurewebsites.net` |

---

## Static Web Apps

### Step 1: Serve `index.html` for every route

Add `staticwebapp.config.json` to the `public` folder, so that the build copies it to the root of `dist`:

```json title="public/staticwebapp.config.json"
{
  "navigationFallback": {
    "rewrite": "/index.html",
    "exclude": ["/assets/*"]
  }
}
```

Unknown paths return `index.html`. A missing file under `/assets/` returns a 404 instead of the page, which keeps a stale asset URL from loading HTML as a script.

### Step 2: Create the Static Web App

Create it in the Azure portal, or with the Azure CLI:

```bash
az staticwebapp create --name <app-name> --resource-group <resource-group> --query "defaultHostname"
```

The command prints the app's default hostname.

### Step 3: Deploy

=== "SWA CLI"

    Build the app, then upload `dist` with the [Static Web Apps CLI](https://learn.microsoft.com/azure/static-web-apps/static-web-apps-cli-deploy). The CLI reads the deployment token from the `SWA_CLI_DEPLOYMENT_TOKEN` environment variable:

    ```bash
    npm run build -- --base=/
    npx @azure/static-web-apps-cli deploy ./dist --env production
    ```

    `--env` defaults to `preview`, so pass `production` to update the live site.

    The deployment token is a deploy credential: anyone who has it can publish to the site. Keep it in your CI secret store and expose it to this step as `SWA_CLI_DEPLOYMENT_TOKEN`. Do not pass it with `--deployment-token`, because a value on the command line ends up in shell history and process listings. Get the token from the portal (**Overview → Manage deployment token**) or with:

    ```bash
    az staticwebapp secrets list --name <app-name> --query "properties.apiKey"
    ```

=== "GitHub Actions"

    When you connect a repository, Azure adds a workflow to it. Set the app and output locations and the build command on its deploy step:

    ```yaml title=".github/workflows/azure-static-web-apps-<name>.yml"
    - uses: Azure/static-web-apps-deploy@v1
      with:
        azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
        repo_token: ${{ secrets.GITHUB_TOKEN }}
        action: upload
        app_location: /
        output_location: dist
        app_build_command: npm run build -- --base=/
    ```

    `uipath.json` must be committed, because the workflow builds from the repository.

=== "Azure Pipelines"

    ```yaml title="azure-pipelines.yml"
    - task: AzureStaticWebApp@0
      inputs:
        app_location: /
        output_location: dist
        app_build_command: npm run build -- --base=/
        azure_static_web_apps_api_token: $(deployment_token)
    ```

`--base=/` overrides `base: './'` from `vite.config.ts`. Leave it out if the config already sets `base: '/'`. See [Build with an absolute base path](index.md#5-build-with-an-absolute-base-path).

### Step 4: Register the redirect URL

Register the default hostname on the non-confidential external application, with and without a trailing slash, and use it as the app's `redirectUri`:

```text
https://<generated-name>.<number>.azurestaticapps.net
https://<generated-name>.<number>.azurestaticapps.net/
```

If you add a custom domain, register that URL as well. Static Web Apps issues a free certificate for it.

!!! warning "Pull request environments"
    Each pull request is deployed to its own URL, formed from the default hostname and the pull request number. Sign-in works there only if that URL is registered as a redirect URL.

---

## Storage static website

A storage account can serve the `dist` folder from its `$web` container.

```bash
az storage blob service-properties update --account-name <storage-account> --static-website \
  --index-document index.html --404-document index.html

npm run build -- --base=/
az storage blob upload-batch --source dist --destination '$web' --account-name <storage-account>

az storage account show --name <storage-account> --resource-group <resource-group> \
  --query "primaryEndpoints.web" --output tsv
```

The last command prints the site URL, of the form `https://<storage-account>.z<number>.web.core.windows.net/`. Register it as the redirect URL.

Setting the error document to `index.html` is what makes client-side routes load. Know the limits before choosing this option:

- Routes other than `/` are answered with `index.html` and an HTTP `404` status. The app renders, but monitoring and link checkers see a 404.
- A custom domain over HTTPS requires Azure Front Door or Azure CDN in front of the storage account.
- You cannot set response headers.

---

## Troubleshooting

- **404 when refreshing a route on Static Web Apps.** `staticwebapp.config.json` is not at the root of the deployed folder. Check that it is in `dist` after the build.
- **The deploy succeeded but the live site did not change.** The SWA CLI deployed to the `preview` environment. Pass `--env production`.
- **Blank page on a nested route.** The build uses relative asset paths. Build with `--base=/`.
- **Sign-in fails on a pull request environment.** Its URL is not registered as a redirect URL.

For problems that are the same on every host, see [External Hosting → Troubleshooting](index.md#troubleshooting).

---

## Related docs

- [External Hosting](index.md)
- [Configure Azure Static Web Apps](https://learn.microsoft.com/azure/static-web-apps/configuration)
- [Build configuration for Azure Static Web Apps](https://learn.microsoft.com/azure/static-web-apps/build-configuration)
- [Static website hosting in Azure Storage](https://learn.microsoft.com/azure/storage/blobs/storage-blob-static-website)
