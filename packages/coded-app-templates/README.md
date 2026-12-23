# @uipath/coded-app-templates

Runtime for UiPath out of the box coded app templates. It prepares the page so the
[UiPath TypeScript SDK](https://www.npmjs.com/package/@uipath/uipath-typescript) can sign the user in
with no configuration in the template's code, and it resolves the template's inputs.

It has no dependency on the SDK. It talks to it through the page: the meta tags the SDK reads its
configuration from, and `window.__UIPATH_ENV__`, which the SDK's `env` reads.

## Usage

```typescript
import { UiPath, env } from '@uipath/uipath-typescript';
import { startTemplate } from '@uipath/coded-app-templates';
import manifest from '../template.json';

const context = await startTemplate(manifest);

const sdk = new UiPath();
await sdk.initialize();

const folder = env.UIPATH_APPS_FOLDER;
```

Call `startTemplate()` once and wait for it before creating the SDK, reading `env` or rendering. The
SDK's `env` keeps what it finds on its first read.

## What it does

On a templates host, `{org}.templates.uipath.host/{template-id}/`:

| Value | Source | Where it is put |
|---|---|---|
| Organization | First host label | `uipath:org-name` meta tag |
| Redirect URI | Origin plus the template's root path | `uipath:redirect-uri` meta tag |
| Tenant | `?tenant=` in the link | `uipath:tenant-name` meta tag |
| Inputs | The link, with manifest defaults for inputs it does not carry | `window.__UIPATH_ENV__` as `UIPATH_APPS_*` |

The base URL, client id, scope and `uipath:template-id` are already on the served page. None of them
is in the template's source: the server writes the base URL and the publish pipeline writes the rest
into the built page. So a deployed copy never carries the template id. The SDK adds the template id
to its sign-in storage keys, so each template signs in on its own. `startTemplate()` throws when the
tag is missing or does not match the manifest id.

It also carries `?tenant=`, `?version=` and the inputs through the sign-in round trip, and reloads
the pinned build when the sign-in callback lands on a different version.

On any other host the page is a deployed copy. The deployment has already written the meta tags and
`env.js`, so nothing is changed and the context reports `mode: TemplateMode.Deployed`.

## The context

`startTemplate()` returns:

| Field | Meaning |
|---|---|
| `mode` | `TemplateMode.Template` on a templates host, `TemplateMode.Deployed` on a deployed copy |
| `tenant` | The tenant the SDK will use, or `null` |
| `inputs` | The input values, converted to the types `template.json` declares |
| `missing` | Required inputs that have no value |
| `rejected` | Inputs whose value did not fit its declaration. Each one falls back to its default |
| `getLink(options?)` | A link to the template with the given tenant and inputs, the current ones by default, and the given version. On a deployed copy, the app's address |

It throws when the link names a malformed tenant, or when `template.json` declares an input the
package cannot serve. Catch it and show a message.

## Inputs

Inputs are declared in `template.json` as a JSON Schema object. The package reads `type`, `default`,
`enum` and `items` of each input, and `required`.

- Types: `string`, `number`, `integer`, `boolean`, `array`. For an array, `items.type` sets the type of
  each element, `string` by default, and `items.enum` the values allowed.
- A list in a link is `states=Running&states=Faulted` or `states=Running,Faulted`. `states=` is an
  empty list.
- On a deployed copy the values come from the deployment's environment variables. The input
  `entityId` is read from `UIPATH_APPS_ENTITY_ID`. A list is `Running,Faulted` or a JSON list.
- A list item cannot contain a comma.
- An input name has letters and digits only, and is not `tenant`, `version`, `code`, `state`, `error`,
  `scope` or `iss`.

A template that has its own routes must keep `tenant`, `version` and its inputs in the address on
every route. The package reads them from the address on each load.

## Requirements

The template must use a version of `@uipath/uipath-typescript` that supports the
`uipath:template-id` meta tag in its sign-in storage keys. Older versions share one sign-in across
all templates of an org.
