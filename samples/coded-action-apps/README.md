# Coded Action App Samples

A collection of UiPath **Coded Action App** samples, built with the `@uipath/coded-action-app` and `@uipath/uipath-typescript` SDKs. The starter is a bare template to build your own app from. Most other samples implement the same **Loan Application Review** action — a reviewer assesses an applicant and completes the task with an **Approve** or **Reject** decision — and each one demonstrates a different way of bringing the supporting document or data into the app.

Start from the starter for a blank app, or pick the sample that matches how your document/data is delivered, then open its folder and follow that README to set up and deploy.

## Choose a sample

| Sample | Use it when… | Demonstrates | OAuth scopes |
|--------|--------------|--------------|--------------------|
| [`react-vite-starter`](./react-vite-starter) | You want a **blank app** with only the SDKs installed | Loading the task with `getTask()`, plus a placeholder `action-schema.json` | _None_ |
| [`action-app-with-document`](./action-app-with-document) | The document ships **with the app** as a bundled asset | Rendering a bundled PDF alongside the review form | _None_ |
| [`action-app-with-image`](./action-app-with-image) | You need to show a **bundled image** instead of a PDF | Rendering a bundled image alongside the review form | _None_ |
| [`action-app-with-file-attachment-document`](./action-app-with-file-attachment-document) | The document arrives as a **direct file attachment** on the task, or the reviewer needs to attach a file back | Previewing a task file attachment via `Attachments`, and uploading one bound to the job with `attachments.create({ jobKey })` | `OR.Folders.Read`, `OR.Folders.Write` |
| [`action-app-with-storage-bucket-document`](./action-app-with-storage-bucket-document) | The document lives in an Orchestrator **Storage Bucket** | Looking up a bucket by name and fetching a file by path via `Buckets` | `OR.Buckets.Read` |
| [`action-app-with-functions`](./action-app-with-functions) | The decision depends on **data the reviewer must not see**, or on logic that has to run while the task is open | Calling a **coded function** with typed input and output via `Functions`, which checks a discount against a Secret asset and returns only the verdict | `OR.Jobs`, `OR.Folders.Read` |
| [`action-app-with-data-fabric-entity`](./action-app-with-data-fabric-entity) | Applicant data is stored in a **Data Fabric** entity | Reading an entity record, viewing its file attachment, and writing the decision back via `Entities` | `DataFabric.Schema.Read`, `DataFabric.Data.Read`, `DataFabric.Data.Write` |
| [`action-app-with-document-validation`](./action-app-with-document-validation) | A **Document Understanding** workflow raises a validation action | Embedding the **Validation Station** widget as the whole app — field correction, table editing, submit and save-as-draft | `OR.Buckets`, `OR.Tasks` |
| [`action-app-with-document-validation-subcomponents`](./action-app-with-document-validation-subcomponents) | You need a **custom layout** for that validation UI — rearranging, hiding, or embedding individual panels | Composing the Validation Station from its five subcomponents, linked by a shared `instanceId` | `OR.Buckets`, `OR.Tasks` |
| [`action-app-with-decision-reasoning`](./action-app-with-decision-reasoning) | A model **proposes a decision** and you want to record why the reviewer kept or changed it | A pre-filled decision field next to a bundled PDF, optional reason tags when it changes, reasons with a criticality, and one `reasoning` object on `completeTask` | _None_ |
| [`action-app-with-document-validation-reasoning`](./action-app-with-document-validation-reasoning) | You want the **reasons behind Validation Station corrections** | Validator Notes on each corrected field and the Submit / Report as exception reason, written as one `reasoning` object on `completeTask` | `OR.Buckets`, `OR.Tasks` |

## Common prerequisites

All samples share the same baseline:

- **Node.js** 20.19+ or 22.12+ (Vite 8) and **npm** 8.x or later
- A **UiPath Automation Cloud** tenant
- The [uip](https://github.com/UiPath/cli#installation) CLI: `npm i -g @uipath/cli`

The seven samples that call a UiPath service (file attachment, storage bucket, functions, data fabric, and the three document validation apps) additionally require a non-confidential **External Application** (OAuth client) with the scopes listed above. See the individual sample README for the exact registration steps.

## Getting started

```bash
cd <sample-folder>
npm install
```

Then follow the **Setup** section in that sample's README to build and deploy with the UiPath CLI.
