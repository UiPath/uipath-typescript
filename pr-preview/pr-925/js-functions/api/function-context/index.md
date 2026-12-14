# Handler context

The second argument to every handler. An HTTP function's handler receives an `HttpContext`: caller identity, the function's own platform identity, path parameters, and request headers. A job-only function's handler receives a [`JobContext`](#jobcontext). `FunctionContext` is a deprecated alias of `HttpContext`.

```
import type { HttpContext } from "@uipath/coded-functions-js-sdk";
```

## Interface

```
interface HttpContext {
  user: IdentityContext | null;
  robot: RobotContext | null;
  platform: PlatformContext | null;
  job: JobInfo | null;
  trace: TraceInfo | null;
  release: ReleaseInfo | null;
  package: PackageInfo | null;
  function: FunctionInfo;
  params: Record<string, string>;
  headers: Record<string, string>;
}
```

## JobContext

A job-only function's handler receives a `JobContext`: `user`, `robot`, `platform`, `job`, `trace`, `release`, `package` and `function`, without `params` and `headers`.

```
import type { JobContext } from "@uipath/coded-functions-js-sdk";
```

## user

The identity of the caller. `null` if the platform cannot identify the caller (unauthenticated request).

A job invocation has no caller, so `ctx.user?.sub` and `ctx.user?.accessToken` are both `undefined` there. Guard on `ctx.user?.accessToken` rather than on `ctx.user` itself, and use [`ctx.robot.accessToken`](#accesstoken_1) for a job's outbound calls.

### IdentityContext

```
interface IdentityContext {
  sub: string;                     // caller's user ID
  name?: string;                   // display name, if present in claims
  email?: string;                  // email, if present in claims
  accessToken?: string;            // caller's OAuth token (from Authorization header)
}
```

#### `accessToken`

The OAuth token from the caller's `Authorization: Bearer` header. Use for delegated calls to Orchestrator — the caller's own folder permissions apply.

```
if (!ctx.user?.accessToken) {
  throw new FunctionError("Not authenticated", 403);
}
const sdk = new UiPath({ secret: ctx.user.accessToken, ... });
```

## robot

The function's own platform identity — the serverless robot it runs as. `null` on local runs.

### RobotContext

```
interface RobotContext {
  key: string | null;          // serverless robot key
  accessToken: string | null;  // platform-issued workload token (~24h RS256 JWT)
}
```

#### `accessToken`

A platform-issued RS256 JWT (`sub_type: robot.user`, ~24h TTL) for the function's service account. Use for Secret Vault pattern — reads assets without requiring the caller to have folder access.

In a long job, read `ctx.robot.accessToken` right before each outbound call. The runtime renews the token before it expires and puts the new one in the property. A value your code assigns to the property stays there for the rest of the run.

**Availability:**

| Context                   | Available?                               |
| ------------------------- | ---------------------------------------- |
| HTTP trigger (deployed)   | Yes                                      |
| Job invocation (deployed) | Yes                                      |
| Local `serve`             | No — use `UIPATH_ACCESS_TOKEN` in `.env` |

```
const token =
  ctx.robot?.accessToken ||
  process.env["UIPATH_ACCESS_TOKEN"] ||
  "";
```

#### `key`

The serverless robot's key. Required by Orchestrator's per-robot endpoints — notably `GetRobotAssetByNameForRobotKey`, the only endpoint that releases a **Credential** asset's username and password (the OData asset endpoints return those fields empty). See [Calling Orchestrator — Credential assets are not readable through the SDK](../../calling-orchestrator/#credential-assets-are-not-readable-through-the-sdk).

## platform

Trusted platform coordinates for outbound UiPath calls, injected by the runtime. Use these instead of caller-forwarded input fields — input is caller-controlled and can redirect your Orchestrator calls.

### PlatformContext

```
interface PlatformContext {
  baseUrl: string;           // bare authority, e.g. "https://cloud.uipath.com"
  orgId: string;             // organization id (GUID, not slug)
  tenantId: string;          // tenant id (GUID, not slug)
  folderKey: string | null;  // folder key of the invocation, if any
}
```

**Availability:**

| Context                   | Available?                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| HTTP trigger (deployed)   | Yes — from handler-authored headers                                                                           |
| Job invocation (deployed) | Yes — from the runtime context (requires a handler that writes the platform fields; `null` on older handlers) |
| Local `serve`             | Only with `UIPATH_BASE_URL`, `UIPATH_ORG_ID`, `UIPATH_TENANT_ID` set                                          |
| Local `run`               | No — `run` reads the runtime-context file, never the environment                                              |

`platform` is all-or-nothing: it is `null` unless `baseUrl`, `orgId`, and `tenantId` are all available. `folderKey` can be `null` independently (folderless invocation).

```
if (!ctx.platform) {
  throw new FunctionError("Platform context unavailable — local dev: set UIPATH_BASE_URL/UIPATH_ORG_ID/UIPATH_TENANT_ID", 500);
}
const sdk = new UiPath({
  baseUrl: ctx.platform.baseUrl,
  orgName: ctx.platform.orgId,
  tenantName: ctx.platform.tenantId,
  secret: token,
});
```

The org-scoped URL (as sent in `X-UiPath-Url`) is `${baseUrl}/${orgId}/${tenantId}`.

## job

The Orchestrator job this invocation runs under. `null` when the invocation carries no job key, as on local `serve` and `run`.

### JobInfo

```
interface JobInfo {
  key: string;  // Orchestrator job key (GUID)
}
```

## trace

The platform trace this invocation belongs to. Stamp `traceId` and `parentSpanId` on your own telemetry to link it to the job's trace.

| Where the function runs | `ctx.trace`                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Serverless or Robot     | Always set. Without a trace id from Orchestrator, `traceId` is the job key as 32 hex digits without dashes, the same id the platform uses for the job. |
| Local `serve` and `run` | `null`                                                                                                                                                 |

### TraceInfo

```
interface TraceInfo {
  traceId: string;              // platform trace id of the job
  parentSpanId: string | null;  // span id the platform sent, if any
}
```

```
const traceId = ctx.trace?.traceId ?? "local";
```

Parent your own top-level spans under `parentSpanId`, as the Robot and the Python runtime do.

## release and package

The Orchestrator release this invocation runs under, and the package it runs from. A release is what the Orchestrator UI calls a process. Stamp these on your own telemetry to tell rows from different releases and package versions apart.

| Invocation                                              | `ctx.release` | `ctx.package` |
| ------------------------------------------------------- | ------------- | ------------- |
| A job of a release, on serverless or a Robot            | Set           | Set           |
| A job on an offline Robot                               | `null`        | Set           |
| A job without a release, such as a Studio Web debug run | `null`        | `null`        |
| Local `serve` and `run`                                 | `null`        | `null`        |

Both are `null` on a handler version that predates these fields. A served function whose package id or version is not ASCII gets a `null` `ctx.package`, because the handler cannot send it as a header; a job of the same package gets it.

### ReleaseInfo

```
interface ReleaseInfo {
  key: string;  // Orchestrator release key (GUID), the key StartJobs takes
}
```

### PackageInfo

```
interface PackageInfo {
  id: string;       // package id, e.g. "invoice-functions"
  version: string;  // package version the job was started with, e.g. "1.0.3"
}
```

```
const packageVersion = ctx.package?.version ?? "local";
```

## function

The function definition this invocation runs. `ctx.function` is always set, on local `serve` and `run` too. `name` is `null` when the definition has no name or a blank one.

### FunctionInfo

```
interface FunctionInfo {
  name: string | null;  // the name given to defineFunction
}
```

## params

Path parameters from `:param` segments in the function's `path`.

```
// defineFunction({ path: "/invoices/:id/approve" })
const invoiceId = ctx.params.id;   // "INV-001"
```

## headers

All request headers, with lowercase keys.

```
const auth = ctx.headers["authorization"];   // "Bearer eyJ..."
const type = ctx.headers["content-type"];
```

## Typing helper functions

Import the context type when you split handler logic into typed helper functions. Type the helper's `ctx` as `JobContext` when it reads only `user`, `robot`, `platform`, `job`, `trace`, `release`, `package` or `function`, so HTTP and job-only handlers can both pass their context to it. Use `HttpContext` when it reads `params` or `headers`.

```
import type { JobContext } from "@uipath/coded-functions-js-sdk";

interface MyInput {
  id: string;
}

// The same interface declares the contract (input: defineSchema<MyInput>()) and types the helper.
async function processItem(input: MyInput, ctx: JobContext) {
  const userId = ctx.user?.sub ?? "anonymous";
  // ...
}
```

Without the explicit import, the only alternative is `ctx: any`, which loses all type safety.

## Usage example

```
interface ExampleOutput {
  userId: string;
  resourceId: string;
}

export default defineFunction({
  name: "example",
  method: "POST",
  path: "/example/:id",
  output: defineSchema<ExampleOutput>(),
  handler: async (input, ctx) => {
    // Identity
    const userId = ctx.user?.sub ?? "anonymous";

    // Path param
    const resourceId = ctx.params.id;

    // Token selection
    const token =
      ctx.robot?.accessToken ||
      process.env["UIPATH_ACCESS_TOKEN"] ||
      "";

    return { userId, resourceId };
  },
});
```
