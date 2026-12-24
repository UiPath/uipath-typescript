# Production Rules

Rules that apply when deploying JS Functions. Violations typically cause silent failures or 15-minute hangs at cold start with no logs.

______________________________________________________________________

## Prefer `FunctionError` over plain `Error` for meaningful error responses

Every thrown error forwards its message — but a plain `Error` renders as a 500 with no error code, while a `FunctionError` lets you pick the status (and, in the job error info, a machine-readable code):

```
// ⚠️ HTTP caller sees 500 {"error":"Asset not found"}; job error info: code JsCodedFunction.HandlerError
throw new Error("Asset not found");

// ✅ HTTP caller sees 404 {"error":"Asset not found"}; job error info: code ASSET_NOT_FOUND, status 404
throw new FunctionError("Asset not found", 404, "ASSET_NOT_FOUND");
```

See [FunctionError](../api/function-error/).

______________________________________________________________________

## Functions must complete within ~20 seconds

The platform times out HTTP trigger calls at 25 seconds and issues an `HTTP 303 See Other` redirect to a polling URL. The redirect target is served from the `api.*` subdomain and sends `Access-Control-Allow-Origin: *`, so a browser follows it transparently and still receives the result.

Keep every function well under 20 seconds anyway: the redirect turns a fast call into a slow one, any intermediate proxy or client timeout in the path can still cut the connection, and work that legitimately runs longer belongs in a job-mode function (omit `method` and `path`), which has no gateway in front of it at all.

For any external API call, enforce a timeout:

```
const result = await fetch(url, {
  signal: AbortSignal.timeout(8_000),  // 8s per external call
});
```

For the overall handler:

```
handler: async (input, ctx) => Promise.race([
  actualHandler(input, ctx),
  new Promise<never>((_, reject) =>
    AbortSignal.timeout(18_000).addEventListener("abort", () =>
      reject(new FunctionError("Function timed out", 504))
    )
  ),
])
```

______________________________________________________________________

## Text-sourced input: a query string and a path segment are strings

A URL carries text and nothing else, and the runtime does not convert it. A contract declaring `folderId: number` for a query parameter describes something the request cannot deliver, so validation rejects it. Declare what arrives and convert in the handler, where you also decide what an unconvertible value means:

```
interface ListInput {
  folderId: string;   // "123" arrives as text, because that is what a query string carries
}

handler: (input) => {
  const folderId = Number(input.folderId);
  if (!Number.isInteger(folderId)) {
    return { status: 400, body: { error: "folderId must be an integer" } };
  }
  ...
}
```

The same holds for a path segment on any verb. A **JSON body** is unaffected: it carries its own types, so `{"folderId": 123}` is a number and `{"folderId": "123"}` is rejected.

A zod contract follows the same rule, and can state the conversion itself: `z.number()` rejects a query value, `z.coerce.number()` accepts and converts it.

______________________________________________________________________

## Always send `body: '{}'` for POST functions with empty input

The platform gateway always parses the body as JSON when `Content-Type: application/json` is set. A POST request with no body returns `400 { "errorCode": 4804, "message": "Could not parse body as json." }` even when the function declares an empty input object.

```
// ❌ 400 errorCode 4804
await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" } });

// ✅ send empty object
await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: "{}",
});
```

______________________________________________________________________

## Regenerate the lockfile after any dependency change

The `.nupkg` ships a `package-lock.json` that `pack` writes from your installed `node_modules/`, and your functions run with the versions it pins ([Lockfile](../deployment/#lockfile)). Install after any `package.json` change, so the lock matches it; a lock that misses a declared dependency fails the production install with errorCode 4801 on all routes.

```
npm install
uip functions pack
```

______________________________________________________________________

## Import paths must include `.ts` extension

```
// ✅ correct
import { helper } from "./lib/helper.ts";

// ❌ hangs silently in production
import { helper } from "./lib/helper";
```

The local dev server (`tsx`) resolves extensionless imports. The production runtime does not. A broken import crashes the entire function runtime at cold start — all functions in the package hang with no logs.

______________________________________________________________________

## Runtime dependencies must be in `dependencies`, not `devDependencies`

The production worker runs `npm install --omit=dev`. Any package imported by your functions must be in `dependencies`.

```
{
  "dependencies": {
    "@uipath/uipath-typescript": "^1.x"   // ← must be here if your functions import it
  },
  "devDependencies": {
    "@uipath/coded-functions-js-sdk": "^0.x",
    "@uipath/functions-tool": "...",
    "typescript": "..."
  }
}
```

Schema-first contracts (`defineSchema<T>()` / JSON Schema literals) need **no** runtime dependency — validation lives in the platform runtime. Only packages your handlers actually import belong in `dependencies` (including a validator like `zod`, if you still use one for contracts).

If an import fails silently at cold start, all functions in the package hang for up to 15 minutes with no logs.

______________________________________________________________________

## Node globals are available

`Buffer`, `process`, `setImmediate`, `clearImmediate` and `global` are all present, and `await import("node:buffer")` resolves.

Keep `Buffer` out of declared contracts: a JSON output schema serializes it as `{"type":"Buffer","data":[104,105]}`, not bytes — cross the boundary as base64 or `number[]`.

______________________________________________________________________

## A function runs with limited permissions

The function process starts in its package folder, where its code and `node_modules` are. It can read files anywhere, make network calls, read environment variables and access basic system information such as the host name or CPU count. It can write only to `os.tmpdir()`, a temp folder private to its job or server process. It cannot start other processes. A call outside these limits fails the function.

### TLS session reuse (FTPS)

In cloud jobs the runtime does not resume a TLS session on a second `node:tls` connection. An FTPS server that requires session reuse on the data connection rejects it with `425 ... TLS session resumption required`. Use SFTP for such a server. A local run on a newer runtime can succeed where the cloud job fails.

______________________________________________________________________

## Declare contracts schema-first

Declare `input`/`output` as a `defineSchema<T>()` marker (TypeScript) or a JSON Schema literal (JavaScript) — see [defineFunction — Declaring contracts](../api/define-function/#declaring-contracts). These are statically extractable (Studio Web reads the contract without executing your code) and add no runtime dependency.

Validator schemas remain supported for backwards compatibility: any object implementing both [Standard Schema](https://standardschema.dev/) and Standard JSON Schema works (`zod` >= 4.2, `arktype` >= 2.1.28, `valibot` >= 1.2 via `@valibot/to-json-schema` >= 1.5), but the contract can then only be obtained by executing the module, and the validator must ship in `dependencies`.

______________________________________________________________________

## The workload token is absent locally

`ctx.robot` is only populated by the platform in a deployed environment. In local `serve` mode it is `null`, so `await ctx.robot?.getAccessToken()` is `undefined`. Always provide an environment variable fallback, as [`getAccessToken`](../api/function-context/#getaccesstoken) shows:

```
const token =
  (await ctx.robot?.getAccessToken()) ||
  process.env["UIPATH_ACCESS_TOKEN"] ||
  "";
```

Set `UIPATH_ACCESS_TOKEN` in a `.env` file at the project root or in your shell before starting the server; `serve` loads `.env` on both runtimes (see [Getting Started — local dev](../getting-started/#2-run-locally)).

______________________________________________________________________

## Read Orchestrator coordinates from `ctx.platform`, not input

The runtime injects `baseUrl`, `orgId`, and `tenantId` as `ctx.platform`. Do not accept them as input fields (`_baseUrl`/`_orgId`/`_tenantId` — deprecated): input is caller-controlled and can redirect the function's outbound Orchestrator calls. Environment variables are only a local-dev fallback and are `undefined` in production. See [Platform Context](../platform-context/#org--tenant-context-ctxplatform).

______________________________________________________________________

## Re-packing the same version overwrites the .nupkg

`uip functions pack` overwrites `.uipath/<name>.<version>.nupkg` if the file already exists. Older version files stay in `.uipath/`. The `publish` command picks the most recently modified file by mtime.

______________________________________________________________________

## `uip functions serve --production`

The production container passes `--production`. The CLI then serves the package as provisioned by `install-server`: no check that dependencies are installed, no `freePort` kill, no file watching on either runtime, no design-time environment, and contracts read from the packed `entry-points.json` instead of derived from source. A blocking diagnostic stops the start and is reported to the host rather than printed.
