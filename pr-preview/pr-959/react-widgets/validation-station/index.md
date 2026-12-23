# Validation Station

Package: `@uipath/ui-widgets-validation-station`

React component for the UiPath Document Understanding **Validation Station**, the screen where a reviewer checks and corrects the values extracted from a document, side by side with the document itself. Give it the output of an extraction and it fetches the document, shows it for review, and saves the reviewer's changes. It runs in any React app, typically a [Coded Action App](../../coded-action-apps/getting-started/) whose task includes a review step.

## Pick your path

Your workflow decides the contract:

- **A Document Understanding workflow** hands over the `ContentValidationData` that its *Create Document Validation Artifacts* activity outputs (IntelligentOCR, DocumentUnderstanding.Activities). Pass it as `data`.
- **A Flow IXP extract node** hands over a `ProcessedDocument`. Pass it as `processedDocument`.

Then send it one of two ways, as in the diagram's middle column:

- **① One payload:** `sdk` + `data`, or `sdk` + `processedDocument`. The widget fetches the document and saves the review. The quick start below does this.
- **② Individual inputs:** pass `artifacts`, the pieces the widget would otherwise fetch: the taxonomy, the extraction result, the document's DOM and text, the document itself, and its customization info. To retrieve them, use the helpers `fetchDuDocumentArtifacts(sdk, data)` or `fetchProcessedDocumentArtifacts(sdk, processedDocument)`. Use this when you need to change the taxonomy or the extraction before the reviewer sees it, or when you already hold the artifacts. Saving the review is then up to you.

`ValidationStation` and its [subcomponents](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/validation-station-subcomponents.md) accept either contract, sent either way, except `BusinessRulesPanel` and `DocumentTypeField`, which apply only to the Document Understanding contract. Start with `ValidationStation`; reach for the subcomponents only when the standard screen does not fit your layout.

## Install

```
npm install @uipath/ui-widgets-validation-station @uipath/uipath-typescript react@^19.2.0 react-dom@^19.2.0
```

`@uipath/uipath-typescript` `>= 1.5.1` is required.

The widget brings `@uipath/du-validation-station-wc`, the web component it renders, at the version it is built for. With pnpm, see [Hosting in depth](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/hosting.md#staging-it).

The package is written in TypeScript. Its own types are exported from its root; the SDK's, such as `DuFramework.ContentValidationData`, come from `@uipath/uipath-typescript`.

## Host the web component

The widget renders the Validation Station web component, which is loaded at runtime from your app's own files. Three steps:

1. **Stage it.** Copy `node_modules/@uipath/du-validation-station-wc` into `public/du-vs-wc` before every `dev` and `build`. Take the `stage-du-wc.mjs` script from the samples as-is:

package.json

```
{
  "scripts": {
    "stage-du-wc": "node scripts/stage-du-wc.mjs",
    "predev": "npm run stage-du-wc",
    "prebuild": "npm run stage-du-wc"
  }
}
```

2. **Load it once,** at startup, before rendering any widget:

src/main.tsx

```
import { configureValidationStationWc } from "@uipath/ui-widgets-validation-station";

configureValidationStationWc({ includeFonts: true }).catch((error) => {
  console.error("Validation Station web component failed to load", error);
});
```

3. **Keep `public/du-vs-wc` out of git.** It is generated, and tens of megabytes.

The default location works for a Coded App and for a plain host alike. For another location, CSP and version skew, see [Hosting in depth](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/hosting.md).

## Quick start: a Coded Action App

A Document Understanding workflow raises a validation action, and Action Center opens your app on it. The app reads the task, renders the widget, and completes the task once the reviewer approves or rejects the document. The `action-app-with-document-validation` sample is the full app, with loading state, error and draft messages, and theming.

```
npm install @uipath/coded-action-app
```

The app's `action-schema.json` names the task data it reads and returns, and the outcomes it completes with; shape it to your use case. Completing a task replaces its data with what the app passes, and opening the completed task loads the app read-only on that data. This example takes the `ContentValidationData` as an input, returns the reviewer's reason on a rejection, and completes with one of two outcomes:

action-schema.json

```
{
  "inputs": {
    "type": "object",
    "properties": {
      "contentValidationData": {
        "type": "ContentValidationData",
        "required": true,
        "description": "Handed over by the Document Understanding workflow"
      }
    }
  },
  "outputs": {
    "type": "object",
    "properties": {
      "exceptionReason": {
        "type": "string",
        "description": "The reviewer's reason, on Reject"
      }
    }
  },
  "inOuts": { "type": "object", "properties": {} },
  "outcomes": {
    "type": "object",
    "properties": {
      "Approve": { "type": "string" },
      "Reject": { "type": "string" }
    }
  }
}
```

```
import { UiPath } from "@uipath/uipath-typescript/core";
import { CodedActionApp } from "@uipath/coded-action-app";
import { ValidationStation } from "@uipath/ui-widgets-validation-station";

const sdk = new UiPath();
const app = new CodedActionApp();

// task = await app.getTask()
function Validation({ task }) {
  return (
    // The widget fills its parent: give the parent a definite height, not min-height.
    <div style={{ height: "100vh" }}>
      <ValidationStation
        sdk={sdk}
        data={task.data.contentValidationData}
        isReadonly={task.isReadOnly}
        onSubmit={(_request, result) => {
          if (result?.success) app.completeTask("Approve", task.data);
        }}
        onReportException={(request) =>
          app.completeTask("Reject", {
            contentValidationData: task.data.contentValidationData,
            exceptionReason: (request.exceptionReport as { Reason?: string })
              ?.Reason,
          })
        }
      />
    </div>
  );
}
```

`new UiPath()` takes no configuration here: Action Center signs the app in. Outside it, see [As a standalone web app](#as-a-standalone-web-app).

The widget saves nothing for a Document Understanding exception report, and `OrchestratorDuModule.submitExceptionReport` doesn't accept a Coded Action App task, so the reason travels in the task's completion data.

### From a Flow IXP extract node

The Flow binds the extract node's `ProcessedDocument` to one of the app's fields, and reads the completed task's data as the step's output, with the outcome as `Action`. The widget records the review against the Flow run, so the validated document travels back in the task data. This example's schema has an inOut `processedDocument`, an output `exceptionReason`, and outcomes `Approve` and `Reject`:

```
<ValidationStation
  sdk={sdk}
  processedDocument={task.data.processedDocument}
  onSubmit={(_request, result) => {
    // Set even when the review record failed to save, so the review still completes.
    if (result?.processedDocument)
      app.completeTask("Approve", {
        processedDocument: result.processedDocument,
      });
  }}
  onReportException={(request) =>
    app.completeTask("Reject", {
      processedDocument: task.data.processedDocument,
      exceptionReason: (request.exceptionReport as { Reason?: string })?.Reason,
    })
  }
/>
```

The full IXP behaviour, from loading drafts to the record format, is in [Data sources](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/data-sources.md#ixp-processeddocument).

### As a standalone web app

Outside Action Center, construct the SDK with your external application and sign in first: `new UiPath({ baseUrl, orgName, tenantName, clientId, redirectUri, scope })`, then `await sdk.initialize()` inside an effect, since under OAuth it navigates to the identity provider and back. Serve `redirectUri` from the same app. The `document-validation-app` sample is a full inbox built this way.

## Saving

The widget's own action bar offers **Submit**, **Save as draft** and **Report as exception**. Each fires one callback, with the request the web component produced and, when the widget saved it itself (①), the outcome as `result`. The widget shows no success or error messages of its own: use `result` in the callback to show them to the reviewer.

| Callback            | With `sdk` + `data`, the widget…                                              | Left to you                                                                                          |
| ------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `onSubmit`          | runs `ProcessExtractedData` and uploads to `ValidatedExtractionResultsPath`   | **Completing the task**, and only when `result.success` is true                                      |
| `onSaveAsDraft`     | uploads the in-progress values; the next load opens on them                   | Telling the reviewer                                                                                 |
| `onReportException` | does nothing for a DU document; records a rejection for a `ProcessedDocument` | For DU, completing the task with the reason, or hiding the button with `hideReportAsExceptionButton` |

With ② (`artifacts`, no `sdk`), every callback carries only the request and the saving is yours; the exported `submitValidatedData` and `saveValidatedDataAsDraft` do what the widget would have. See [Data sources](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/data-sources.md#owning-the-round-trip).

**OAuth scopes.** The token needs `OR.Buckets` for a DU document, and `Traces.Api`, `OR.Buckets.Read` and `OR.Users.Read` for a `ProcessedDocument`. The app needs `OR.Tasks` to read and complete the task. In a Coded Action App, set them as `scope` in `uipath.json`, on an external application that grants them.

## Going further

- [Data sources and the round trip](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/data-sources.md): pre-fetched artifacts, loading and saving from your own code, and IXP documents in full.
- [Props, events and commands](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/events-and-commands.md): every prop and callback, setting and focusing values by path, the language list.
- [Customizing the component further](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/customizing.md): restyle the popover on a value's confidence indicator, or render your own.
- [Hosting in depth](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/hosting.md): the served folder's layout, `deploymentUrl`, fonts, CSP and version skew.
- [Troubleshooting](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/troubleshooting.md): symptoms and their usual causes.
- [Subcomponents](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/docs/validation-station-subcomponents.md): build your own layout from the fields form, table editor, document viewer, business rules and document type panels.
- [Upgrading](https://github.com/UiPath/uipath-ui-widgets/blob/develop/packages/validation-station/UPGRADING.md): what each web component release changed, and moving off `1.0.x`.
- Sample apps, each with setup steps, also in the [Sample Apps Gallery](../../samples/):

| Sample                                                                | What it shows                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `coded-action-apps/action-app-with-document-validation`               | The quick start in full: `ValidationStation` as a Coded Action App        |
| `coded-action-apps/action-app-with-document-validation-subcomponents` | The subcomponents in a custom layout, as a Coded Action App               |
| `document-validation-app`                                             | A standalone inbox of validation tasks, reviewed with `ValidationStation` |
| `document-validation-subcomponents-app`                               | The same inbox, built from the subcomponents                              |
