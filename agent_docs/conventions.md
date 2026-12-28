---
description: "SDK service and coding conventions: naming, types, transforms, JSDoc, and service patterns"
alwaysApply: true
---

# Service & Coding Conventions

## Code style

- **camelCase**: variables, functions, methods (`getUserById`, `pageSize`)
- **PascalCase**: classes, interfaces, types, enums (`TaskService`, `TaskType`)
- **UPPER_SNAKE_CASE**: constants (`DEFAULT_PAGE_SIZE`, `TASK_ENDPOINTS`)
- **File names**: kebab-case for general files (`api-client.ts`), dot-separated for type/model files (`tasks.types.ts`, `tasks.models.ts`)
- **Use path aliases for any import that leaves the current directory** — `@/` resolves to `src/`, `@tests/` to `tests/` (configured in `tsconfig.json`, `rollup.config.js` and both vitest configs). Write `import { track } from '@/core/telemetry'`, not `'../../../core/telemetry'`; in integration tests write `'@tests/integration/config/unified-setup'` and `'@/core/errors'`, not `'../../config/unified-setup'` or `'../../../../src/core/errors'`. Deep relative chains break silently when a file moves and hide which layer is being imported. Same-directory imports (`./folders.types`, `./folders`) stay relative. Applies to new and modified lines only — do not churn untouched imports in unrelated files.
- Prefer `private` keyword over underscore prefix for private methods
- **Place private methods at the bottom of the class** — public methods first, private helpers last. This keeps the public API surface visible at the top without requiring readers to scroll past implementation details.
- **Keep inline code comments concise** — say what is non-obvious in a single phrase. Avoid restating what the code already expresses or adding multi-sentence commentary where a short comment suffices.
- No `any` type — use `unknown` if truly unknown, then validate.
- **When using nullish assignment (`??=`) on a request field, that field must be declared in the public type** — `??=` documents the intent that callers can supply their own value, but callers can only actually do so if the field appears in the type. An undeclared field with `??=` forces callers to use an intersection cast (`OptionsType & { field: string }`) to override it, which is a leaky API. Either add the field to the public type so the semantics are reachable, or use plain `=` to make it explicit that the field is always SDK-controlled and callers cannot override it.
- Never use `as unknown as` type casts — refactor to make types flow naturally. Casts hide real type errors and break when upstream types change. **One accepted exception**: `transformData()` returns `Record<string, unknown>`, so `transformData(data, EntityMap) as unknown as TargetType` is permitted when no typed overload is available. Every other `as unknown as` must be refactored. **Refinement**: when `pascalToCamelCaseKeys()` precedes `transformData()` in the pipeline, `pascalToCamelCaseKeys()` returns `any`, which makes `transformData(camelCased, EntityMap)` also return `any`. In that case a single `as TargetType` cast is sufficient — drop the `as unknown` intermediate.
- **Generic constraints on utility functions: use `T extends object`, not `T extends Record<string, unknown>`** — interface types (e.g., `JobGetAllOptions`) do not structurally satisfy `Record<string, unknown>` because they lack an index signature, causing TS2345 at call sites. Use `T extends object` (matching the `transformRequest` pattern) and cast internally: `const result: Record<string, unknown> = { ...options as Record<string, unknown> }`. Never add a redundant `as T` cast when the function signature already declares the return type as `T` — the compiler infers it and the extra cast is noise.
- Mark optional fields as optional in type interfaces — over-requiring causes runtime `undefined` access on fields the API didn't return. **Equally, do not mark fields as optional when the API always returns them** — misleading optional markers force callers to add unnecessary `undefined` checks for fields that are always present, and mask real type errors when the field is guaranteed. **This rule applies to input types too**: for structured input types (join specifications, nested filter objects, inline configurations), fields that are structurally required for the server to execute the operation must be typed as required. Only use `?` when the server provides a meaningful default for that field. Example: in a join spec, the join key fields (`joinFieldName`, `relatedEntityName`, `relatedFieldName`) must be required because the server cannot execute any join without them; the entity alias field may be optional because the server defaults it to the queried entity.
- Use enums for fixed value sets — Never leave raw strings/numbers. Raw values lose type safety and autocomplete.
- Never write `param || {}` for required parameters — this hides bugs by silently accepting missing required data at call sites.

## General conventions

- Services follow the pattern: extend `BaseService`, call `super(uiPath)`, use `this.get()` / `this.post()` etc. Never bypass `BaseService` even for passthrough/proxy methods that use raw `fetch()` — extend `BaseService`, get the token via `this.getValidAuthToken()`, and use raw `fetch()` only within the specific method body (e.g., when the method must not throw on non-2xx responses). Services that bypass `BaseService` lose standard auth-flow integration and make tests harder to set up without `as unknown as` casts.
- Types live in `src/models/{domain}/{domain}.types.ts`. Internal-only types go in `*.internal-types.ts`.
- Constants live in `src/utils/constants/`. Endpoints live in one folder per domain under `src/utils/constants/endpoints/`, named after the service folder (e.g., `data-fabric/data-fabric.ts`, `maestro/maestro.ts`, `action-center/tasks.ts`).
- Subpath exports: when adding a new service module, add entries to `package.json` `exports` and `rollup.config.js`.
- Every public service method that makes an HTTP API call must be decorated with `@track('ServiceName.MethodName')` for telemetry — gaps are invisible until production debugging, when they're expensive. **Both segments must be PascalCase**: `@track('ConversationalAgent.DownloadCitationSource')`, not `@track('ConversationalAgent.downloadCitationSource')`. Using camelCase for the method name breaks dashboard queries that pattern-match on `ServiceName.*`. **Exception**: methods that are event handlers, window/DOM interactions, or UI-only operations (no HTTP calls) must NOT be tracked — tracking non-API methods causes excessive log ingestion with no diagnostic value. **Delegation anti-pattern**: when a public service method delegates to another service's public `@track`-decorated method, both `@track` decorators fire, causing double telemetry. Fix: extract the shared logic into an internal helper function (no `@track`) and have both public service methods call the helper directly. **Bound method factory anti-pattern**: when a bound entity method delegate (inside `create{Entity}Methods()`) calls a raw private helper that bypasses `@track`, the bound interface silently loses all telemetry — the gap is invisible until production debugging. Fix: introduce a `@track`-decorated private method for the HTTP call and route both the public service method and the bound factory delegate through it, so a bound `queue.insertItem()` call reports under the same telemetry event as the service-level `queues.insertItemByName()` call.
- **Service methods that bypass `ApiClient.request()` and use raw `fetch()` must manually add distributed-tracing headers** — `ApiClient` normally injects `traceparent` and `x-uipath-traceparent-id` on every request; raw `fetch()` callers are invisible to the platform's tracing infrastructure without them. Pattern: generate trace IDs with `crypto.randomUUID()` and set both `TRACEPARENT` and `UIPATH_TRACEPARENT_ID` headers (constants already exported from `src/utils/constants/headers.ts`). **Exception: do NOT add tracing headers to `fetch()` calls targeting third-party services** (e.g., Azure Blob Storage via SAS URLs) — third-party services never forward these headers to UiPath's tracing infrastructure, and doing so leaks internal correlation IDs to an external party. The same exception applies to UiPath-owned services whose CORS policies explicitly reject custom request headers (e.g., the Apps service) — adding tracing headers there causes CORS failures in browser environments. This convention applies only to UiPath service endpoints that accept arbitrary headers.
- Use named imports/exports (avoid default exports). Use barrel exports (`index.ts`) for public API. Never export internal types from barrel exports. **This extends to functions and helpers tagged `@internal`**: exporting them from a public subpath entry (listed in `package.json` `exports`) makes them part of the public API regardless of the tag — they appear in `dist/` and are importable by consumers. Move such helpers to `src/utils/` and import them directly from there.
- **Barrel files must use `export * from`**, not `export type * from`. Using `export type *` silently drops runtime values (classes, enums), causing `undefined` errors for SDK consumers. Note: individual `export type { Name }` for specific type-only re-exports is fine — the prohibition is on the wildcard form.
- When a service method makes multiple independent API calls (e.g., chunk-based key resolution), parallelize them with `Promise.all` — sequential calls compound latency unnecessarily. **Use `Promise.allSettled` instead of `Promise.all` when calls are best-effort and partial success is acceptable** — `Promise.all` rejects if any call fails, which is too strict when one result can be returned in a degraded state while the other still provides value (e.g., returning variables without BPMN enrichment when the BPMN fetch fails).
- **Time-range parameters in service method options types must be `Date` objects, not strings.** The SDK is responsible for converting to the API's expected format (epoch ms, ISO string, etc.) internally. Accepting raw strings forces callers to know the API's format and breaks when the API format changes. Pattern: `startTime: Date`, `endTime?: Date`. See `getTopRunCount()` (Maestro) for reference.
- **When a public method signature changes, update the corresponding interface declaration** — if `IUiPath`, `{Entity}ServiceModel`, or any other interface declares the method with its old signature, callers holding an interface reference will get a TypeScript error when they try to pass the new parameter or overload. The interface and implementation must be kept in sync on every signature change, including new overloads.

## Type naming

- **Response types**: `{Entity}GetResponse` for reads, `{Entity}GetAllResponse` for list-specific responses, `{Entity}Get{Operation}Response` for specialized queries with a different response shape (e.g., `ProcessGetTopRunCountResponse` for `getTopRunCount()`). Mutation responses: `{Entity}InsertResponse`, `{Entity}UpdateResponse`, `{Entity}DeleteResponse`, or generic `{Entity}OperationResponse`. Never create a named wrapper type that contains only `items: T[]` — when a method returns a plain collection with no pagination metadata or additional fields, return `T[]` directly.
- **Raw types**: `Raw{Entity}GetResponse` for the internal shape before method attachment — these live in `*.types.ts`.
- **Final response type**: `type {Entity}GetResponse = Raw{Entity}GetResponse & {Entity}Methods` — defined in `*.models.ts`, combining raw data with bound methods.
- **When removing a field from a publicly exported options type, mark it `@deprecated` rather than deleting it** — deletion is a breaking change for any caller that passes that field. Keep the field in the type, mark it `/** @deprecated */`, and silently ignore it in the implementation. Plan the actual removal for the next major version bump.
- **When an already-released data-response type later gains bound methods, do NOT rename it to `Raw*`** — that turns the released name into an intersection and breaks consumers who construct it as a literal (`const q: QueueGetResponse = { ... }`). Keep the released interface intact and introduce `{ReleasedName minus Response}WithMethodsResponse = {ReleasedName} & {Entity}Methods` as the new return type — a narrowed return is non-breaking for callers. Precedent: `CaseGetAllWithMethodsResponse`, `QueueGetWithMethodsResponse`. The `Raw*` + composed pattern above applies only to types that have never shipped.
- **Options types**: `{Entity}GetAllOptions`, `{Entity}GetByIdOptions`, `{Entity}{Operation}Options` (e.g., `TaskAssignmentOptions`, `ProcessInstanceOperationOptions`). Compose with `RequestOptions & PaginationOptions & { ... }` for list methods.
- **Common base types**: `BaseOptions` (expand, select), `RequestOptions` (extends BaseOptions with filter, orderby), `OperationResponse<TData>` (success + data) — all from `src/models/common/types.ts`.
- **Parameter type naming — two parallel suffixes:**
  - `{Entity}{Operation}Options` — bag of **optional** fields. Always the last parameter. Always marked `?`. Contains only optional fields.
  - `{Entity}{Operation}Request` — bag of **required** fields. Pairs naturally with the existing `{Entity}{Operation}Response`. Convention param name is `request`. Use this **only** when a method has **4+ required values that semantically cluster** (e.g., a process scope + time range). Below that threshold, keep required params positional.
  - Never use `Request` as the suffix for an optional-fields bag — that slot is `Options`. The two suffixes are not interchangeable.
  - Never use a union type (`TypeA | TypeB`) as an options parameter — union types break callers who assign the options object to a typed variable before the call (TypeScript requires the literal to satisfy exactly one union member), and consumers cannot extend union members. Flatten all variants into a single interface with optional fields instead.
- **Required parameters: positional by default, `Request` object only at 4+.**
  - 1–3 required params → positional. E.g., `getOutput(jobKey: string)` not `getOutput(options: { jobKey: string })`; `close(instanceId, folderKey, options?)` not `close(options: { instanceId, folderKey })`.
  - 4+ required params that cluster semantically → single `{Entity}{Operation}Request` object. E.g., `getElementStats(request: ProcessStatsRequest)` where `ProcessStatsRequest` bundles `processKey`, `packageId`, `packageVersion`, `startTime`, `endTime`.
  - **Shared `Request` type across methods is allowed** when the exact same shape is used by 2+ methods with no natural method-specific anchor — name it after the concept it represents (e.g., `ProcessStatsRequest` is shared by `getElementStats` and `getInstanceStats`). Same rule that already applies to shared response types.
  - **The same ≤3 / 4+ rule applies to bound entity methods independently.** Bound methods often have fewer required params than their service-level counterparts because the entity auto-fills some fields (e.g., `processKey`, `packageId`). Count what's left after the entity-supplied fields. E.g., service-level `getElementStats` has 5 required → uses `ProcessStatsRequest`. Bound `process.getElementStats(packageVersion, startTime, endTime)` has 3 required → stays positional. The factory delegate constructs the `Request` from the positional args plus the entity's fields before calling the service.
- Never duplicate fields across option types — extend existing ones. If `CaseInstanceOperationOptions` already has `comment`, extend it instead of re-declaring. When the shape is identical, use `extends` (e.g., `export interface EntityUpdateRecordByIdOptions extends EntityGetRecordByIdOptions {}`).
- **Use `Omit` only when a field must not appear in a type at all.** When a field has a server-side default and is simply not required by callers, mark it `?` optional instead. Using `Omit` implies the field would cause an error if included — it misleads callers into thinking they cannot pass the field. Example: if `assignmentCriteria` defaults to `SingleUser` on the server, the options type should declare it as `assignmentCriteria?: TaskAssignmentCriteria`, not `Omit<BaseOptions, 'assignmentCriteria'>`.
- **Always use `type` for response types** (intersections, unions, composed types). The `interface extends` form is required in two cases that break TypeDoc: (a) single-type aliases (`type X = Y`), and (b) `Omit<>` derived types — `type X = Omit<Y, 'field'>` renders as an unexpanded alias in TypeDoc with no property table, while `interface X extends Omit<Y, 'field'> {}` renders the full property table. Use `interface extends Omit<>` for any public response type derived by excluding fields. Example: `export interface AttachmentCreateResponse extends Omit<AttachmentResponse, 'blobFileAccess'> {}`. **Exception — `interface extends` fails (TS2312) when the base contains a union member** (e.g., `PaginationOptions = { pageSize?: number } & PaginationMethodUnion`). TypeScript requires all bases of an interface to have statically known members; a type containing a union does not satisfy this. In that case, use `type X = BaseUnionType` even though it renders as an unexpanded alias in TypeDoc.

**ID parameter types**: New methods must use `string` (GUID) for entity identifiers, not `string | number`. Legacy methods may still accept `string | number` for backward compatibility, but all new `getById`, `getOutput`, etc. should type their ID parameter as `string`. **Parameter naming: GUID string identifiers use `*Key` suffix** (e.g., `formTriggerKey`, `processKey`, `jobKey`); numeric integer IDs use `*Id` (e.g., `folderId`). The suffix signals the type at the call site and keeps naming consistent across the SDK.

Method names: **singular** for single-item ops (`insertRecordById`), **plural** for batch (`insertRecordsById`). Never use `batch` prefix — the SDK convention is singular/plural to distinguish cardinality. **Aggregation/summary methods use `getTop{Noun}`** (e.g., `getTopRunCount`, `getTopConsumption`, `getTopErrorCount`) — not `getTop{VerbingNoun}` (not `getTopConsumingAgents`, `getTopErroredAgents`). The noun names the metric being ranked, not the entity type.

**Singular vs batch patterns:**

| Aspect | Singular (e.g., `updateRecordById`) | Batch (e.g., `updateRecordsById`) |
|--------|--------------------------------------|-----------------------------------|
| Body type | `Record<string, any>` — ID is in the URL, not the body | `EntityRecord[]` — each item needs its own `Id` |
| `failOnFirst` | Not applicable — single item, nothing to fail-first on | Available as an option |
| URL pattern | `.../update/${recordId}` (ID in path) | `.../update-batch` (IDs in body) |

## Service model + method attachment pattern

Each service has 3 files in `src/models/{domain}/`:

1. **`{domain}.types.ts`** — raw interfaces (`Raw{Entity}GetResponse`), options types, enums
2. **`{domain}.constants.ts`** — field mapping (`{Entity}Map`), status mapping (`{Entity}StatusMap`), expand defaults
3. **`{domain}.models.ts`** — in this order: (a) composed response type (`type {Entity}GetResponse = Raw{Entity}GetResponse & {Entity}Methods`), (b) `{Entity}ServiceModel` interface, (c) `{Entity}Methods` interface (placed after ServiceModel, before factory functions), (d) `create{Entity}Methods()` private factory, (e) `create{Entity}WithMethods()` public factory

The method attachment pattern:
- `create{Entity}Methods(rawData, service)` — returns an object of bound async methods that delegate to the service
- `create{Entity}WithMethods(rawData, service)` — merges raw data + methods via `Object.assign({}, rawData, methods)`
- Methods validate required fields (`if (!data.id) throw new Error(...)`) before delegating
- **Use direct `return` in bound method delegates, not `await`** — `return service.deleteRecord(id)` not `return await service.deleteRecord(id)`. Adding `await` in a factory delegate creates an unnecessary microtask suspension with no benefit; the returned promise is already awaitable by the caller.

**Include output/attachment indicator fields in response types:** When an entity response can reference a file or attachment (e.g., `outputFile` on a Job indicating a blob attachment key), include that field in `Raw{Entity}GetResponse` even if the primary retrieval method does not fetch the file. This lets callers check for output availability without an extra API call.

## Method attachment (when to bind methods to response objects)

- **Not every service method gets bound.** Only bind methods that operate ON a specific entity after retrieval — state-changing operations (assign, cancel, complete, insert, update, delete) and contextual reads that need the entity's ID.
- Never bind `getAll()`, `getById()`, `create()`, or cross-entity queries — these are service-level entry points. Binding them creates circular nonsense (an entity that retrieves itself).
- **Read-only services don't bind at all** — Assets, Buckets, Processes, ChoiceSets, Cases, and ProcessIncidents have no `{Entity}Methods` interface.

## Response transformation pipeline

Transform functions live in `src/utils/transform.ts`. Not every service uses every step — inspect the actual API response to decide which are needed. Each step must be justified by what the API actually sends. Never return raw API responses — apply all applicable pipeline steps.

**Available steps (apply in this order, skip any that don't apply):**

1. **`pascalToCamelCaseKeys(response.data)`** — recursively converts PascalCase keys to camelCase. **Use only if the API returns PascalCase keys.**
2. **`transformData(data, {Entity}Map)`** — renames specific fields using a mapping constant. For **semantic renames only** (e.g., `creationTime` → `createdTime`, `organizationUnitId` → `folderId`). **Never use for case conversion.**
3. **`applyDataTransforms(data, { field, valueMap })`** — maps raw enum values to typed enums (e.g., numeric `1` → `TaskStatus.Pending`). **Use only if the API returns raw codes.**
4. **`create{Entity}WithMethods(data, this)`** — attaches bound methods. **Use only if the service has an `{Entity}Methods` interface.**

**How to decide which steps you need:**
- Check the raw API response: PascalCase keys? → step 1
- API field names differ from desired SDK names? → create `{Entity}Map`, step 2
- Numeric codes or raw strings for status/type? → create `{Entity}StatusMap`, step 3
- Entity operations users should call on a response? → step 4

**Standard field renames** (reuse in `{Entity}Map`):
- Time: `creationTime`/`createdAt` → `createdTime`, `createTime` → `createdTime`, `lastModificationTime` → `lastModifiedTime`, `updateTime` → `updatedTime`, `startedTimeUtc` → `startedTime`, `completedTimeUtc` → `completedTime`, `expiryTimeUtc` → `expiredTime`
- Folder: `organizationUnitId` → `folderId`, `organizationUnitFullyQualifiedName` → `folderName`

**Timestamp field naming**: All timestamp fields exposed in SDK response types must use the `*Time` suffix (e.g., `endedTime`, `createdTime`). Never introduce `*At` suffixes (e.g., `endedAt`) — this breaks consistency with every other timestamp across the SDK and makes the API surface feel unpolished.

**`transformData` handles arrays natively** — `transformData(data, EntityMap)` accepts `T | T[]` and maps element-wise automatically. Never create a custom helper that wraps it with `.map()` — pass the array directly to `transformData`.

**Write input types must use SDK field names, not wire field names** — when the SDK transforms a response field (e.g., `IsUserOptin` → `isUserOptin`), the corresponding write/update input type must expose the SDK name (`isUserOptin`), not the raw wire name. The service maps the SDK name back to the wire name internally (same pattern as `transformRequest`). This ensures callers can round-trip values without observing casing discrepancies between reads and writes.

**Outbound requests** (SDK → API): use `transformRequest(data, {Entity}Map)` (auto-reverses field map) and `camelToPascalCaseKeys()`.

**Multi-domain responses:** When a `getById` response includes fields from multiple entity domains (e.g., an attachment response that also contains bucket fields), merge multiple field maps in step 2: `transformData(data, { ...PrimaryEntityMap, ...SecondaryEntityMap })`. Using only the primary entity's map silently skips rename entries from the secondary domain.

**Field maps vs case conversion:** `{Entity}Map` is for semantic renames only. Case conversion is handled by `pascalToCamelCaseKeys()`. Never add case-only entries to a field map — mixing them causes double-conversion bugs.

**Data Fabric exception:** Do NOT apply `pascalToCamelCaseKeys()` or any field-rename transforms to Data Fabric entity record data (`EntityRecord`, record fields returned by `getRecordById`, `getAllRecords`, etc.). DF entity field names are user-defined schema columns and must be returned exactly as the API sends them — casing is part of the schema contract. Only system-generated DF fields (e.g., `Id`, `CreatedBy`) use PascalCase, and those are also left untransformed to keep behavior consistent.

**OData `@odata.context` must be destructured out** — OData `getById` responses include an `@odata.context` metadata key (and sometimes other `@odata.*` keys) that must never be forwarded to callers. Destructure and discard it after case conversion — `@odata.context` starts with `@` and is not affected by `pascalToCamelCaseKeys`, so the order is safe:
```typescript
const camelCased = pascalToCamelCaseKeys(response.data) as EntityGetResponse & { '@odata.context'?: string };
const { '@odata.context': _ctx, ...data } = camelCased;
return data;
```
Reference implementation: `src/services/orchestrator/folders/folders.ts`.

**User-defined nested payloads:** If a response field is typed as an open map (`Record<string, unknown>` / `unknown`) or the contract calls it custom/schema data, split it out and pass it verbatim — `pascalToCamelCaseKeys()` recurses and would rewrite its keys. Transform only the named envelope fields (same principle as the Data Fabric exception above):
```typescript
const { data: userPayload, ...envelope } = response.data;
return { ...pascalToCamelCaseKeys(envelope), data: userPayload };
```

## Endpoint constants

Defined in `src/utils/constants/endpoints/<domain>/`, one folder per domain named after its `src/services/` folder (e.g., `data-fabric/data-fabric.ts`, `maestro/maestro.ts`, `orchestrator/orchestrator.ts`). Pull-request CI uses the folder name to pick the integration suite, so a domain's constants must live in its own folder even when another product serves the API (Action Center tasks are served by Orchestrator but live in `action-center/tasks.ts`). Only the shared `base.ts` sits loose beside the folders. Unit tests check that every endpoint folder matches a `src/services/` folder, that a folder's exports are used only by that domain's code (or by `src/core/`, whose own changes run everything), and that no loose file is used from service or model code. Re-export every new file from `endpoints/index.ts`.

- Static endpoints: string constants — `GET_ALL: '${BASE}/api/v1/processes/summary'`
- Parameterized endpoints: arrow functions — `GET_BY_ID: (id: string) => '${BASE}/api/v1/instances/${id}'`
- Operation endpoints: `CANCEL: (id: string) => '${BASE}/api/v1/instances/${id}/cancel'`
- All objects use `as const`
- **Group nested endpoints logically** (e.g., `ENTITY.ATTACHMENT.DOWNLOAD` not flat). Use short names — under a `CASE` group, use `REOPEN` not `REOPEN_CASE` since the group context already provides the prefix.
- **Use consistent param names** across endpoints in the same group — if one endpoint uses `instanceId`, all should.
- Never copy-paste JSDoc comments between endpoint groups — each constant needs its own comment. A "Asset Service Endpoints" comment on `JOB_ENDPOINTS` is a review rejection.
- Avoid creating a duplicate endpoint constant whose URL pattern is identical to an existing one. HTTP method differences (`GET` vs `PUT`) are resolved at the call site (`this.get()` vs `this.put()`), not in the constant. Either reuse the existing constant directly, or — if a distinct name genuinely aids readability — add an explicit comment explaining the intentional duplication.

## Pagination

**When to add:** Always check whether the API supports paginated responses. If so, use `PaginationHelpers.getAll()` from `src/utils/pagination/helpers.ts`.

**Internal auto-looping policy** — `getAll()` methods expose pagination controls (`pageSize`, `nextCursor`) to the caller and return the first page at the service default. Never auto-loop all pages internally unless the endpoint's default page size is inherently too small to be useful on its own (e.g., Identity users at 10 per page). All other services follow the standard pattern — callers walk pages with `pageSize` + `nextCursor`, matching every other paginated `getAll` in the SDK (e.g., `businessApps.getAll()`, `caseInstances.getAll()`).

**Two pagination types:**

- **`PaginationType.OFFSET`** — Offset-based. Commonly OData-style (items in `value`, count in `@odata.count`, params: `$top`, `$skip`, `$count`) but can also use non-OData params like `limit` and `start`. Supports `jumpToPage`. Use `ODATA_PAGINATION` and `ODATA_OFFSET_PARAMS` for OData APIs, or define service-specific constants for non-OData offset APIs.
- **`PaginationType.TOKEN`** — Continuation-token. Items in named array, next page via token. Does **not** support `jumpToPage`. Use service-specific constants.

**Return type is conditional**: `NonPaginatedResponse<T>` without pagination options, `PaginatedResponse<T>` with. Uses `HasPaginationOptions<T>` from `src/utils/pagination/types.ts`.

**Critical constraint**: `cursor` and `jumpToPage` are mutually exclusive.

**Defining pagination constants** — add to `src/utils/constants/common.ts`:

1. **Response shape**: `{ ITEMS_FIELD, TOTAL_COUNT_FIELD }` (OFFSET) or `{ ITEMS_FIELD, CONTINUATION_TOKEN_FIELD }` (TOKEN)
2. **Request params**: `{ PAGE_SIZE_PARAM, OFFSET_PARAM, COUNT_PARAM }` (OFFSET) or `{ PAGE_SIZE_PARAM, TOKEN_PARAM }` (TOKEN)

Naming: `{SERVICE}_PAGINATION` for response shape, `{SERVICE}_OFFSET_PARAMS` or `{SERVICE}_TOKEN_PARAMS` for request params.

**`COUNT_PARAM` must be `undefined`, not `''`**: When a non-OData endpoint doesn't use a count param, set `COUNT_PARAM: undefined` — not `COUNT_PARAM: ''`. An empty string is falsy and causes `base.ts` to fall back to `ODATA_OFFSET_PARAMS.COUNT_PARAM` (`'$count'`) via the `||` operator, silently injecting `{ "$count": true }` into every request body the API never expects.

**`excludeFromPrefix`** — pass to prevent specific keys from getting `$` prefix. Use when keys are service-specific (not OData) query params.

**Header-only options must be destructured before calling `PaginationHelpers.getAll()`** — when an options type includes fields that should only go into HTTP headers (e.g., `folderKey`), destructure those fields out of `options` before passing the remainder to `PaginationHelpers.getAll()`. If you don't, `PaginationHelpers.getAll()` will treat the field as a query/body param, leaking it into the request. Pattern:
```typescript
const { folderKey, ...pagedOptions } = options ?? {};
return PaginationHelpers.getAll({ ..., headers: createHeaders({ [FOLDER_KEY]: folderKey }) }, pagedOptions as T);
```

**How to add pagination to a new service method:**
1. Define pagination constants in `src/utils/constants/common.ts`
2. Call `PaginationHelpers.getAll()` with `serviceAccess`, `getEndpoint`, `transformFn`, `pagination` config, and `excludeFromPrefix`
3. Type with conditional return: `Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<R> : NonPaginatedResponse<R>>`
4. Update `docs/pagination.md` quick reference table

## Export naming

- Never use internal product/team names in service file paths or class names — use the user-facing domain name instead. E.g., name the file `feedback.ts` under `conversational-agent/feedback/`, not `llmops.ts` under `llmops/`. Internal product names change and leak internal team organization into the public API.
- Internal class: `{Entity}Service` (e.g., `EntityService`, `TaskService`)
- Public alias in `index.ts`: plural noun (e.g., `EntityService as Entities`, `TaskService as Tasks`)
- Legacy services export both names for backward compatibility
- **New services must be modularized only** — export only via subpath (`@uipath/uipath-typescript/{domain}`), no top-level barrel export needed. Tests for new services must also follow the modular approach (import from subpath, not top-level barrel).

## Internal types (`*.internal-types.ts`)

Types in `{domain}.types.ts` are public (re-exported through barrel). Types in `{domain}.internal-types.ts` are private (imported only by service implementations).

**Put in `internal-types.ts`:** Raw API response shapes before transformation, intermediate parsing types, service-internal operation types, internal enums, return type interfaces for private service methods (e.g., `RawJobOutputFields` for `fetchJobByKey`).

**Put in `types.ts`:** All types in public method signatures, `Raw{Entity}GetResponse` types that users compose with `{Entity}Methods`.

Never re-export `internal-types.ts` through `index.ts` — re-exporting pollutes the public API and creates breaking-change risk when internal formats change.

Never derive a `Raw*` internal type from a public response type (e.g., `type RawSpanResponse = Omit<SpanResponse, 'someField'>`). If the public type changes, the raw type breaks silently and the compiler won't catch the mismatch. Define raw types independently from first principles — they describe the API wire format, which is a separate concern from the SDK's public shape.

**Avoid cross-domain type imports** — when a response type is used by multiple service domains (e.g., returned by both `cases` and `processes` methods), place it in the domain-level shared types file that fits semantically (e.g., `insights.types.ts` for insights-related types shared across Maestro services). Never import a type from a different service domain's types file (e.g., `cases.models` importing from `processes.types`) — such imports create hidden coupling that breaks when type ownership shifts.

## OData prefix pattern

OData APIs require `$` prefix on query params. The SDK accepts clean camelCase keys and adds the prefix via `addPrefixToKeys()` from `src/utils/transform.ts`.

**Applied automatically by:** `PaginationHelpers.getAll()`.

**Apply manually in:** `getById()` methods accepting `BaseOptions` — `const apiOptions = addPrefixToKeys(options, ODATA_PREFIX, Object.keys(options))`.

### Case for OData query values

OData is case-insensitive, so the server accepts either case. Convention: `filter`, `select`, `expand`, `orderby` values use the field case shown in the SDK response (camelCase for services that transform, else as-is) — not the raw API. Applies within JSDoc examples, tests, and internal calls.

```ts
filter: "state eq 'Running'"            // not "State eq ..."
select: "outputArguments,outputFile"    // not "OutputArguments,..."
```

## Headers utility

`createHeaders()` from `src/utils/http/headers.ts` builds headers from key-value pairs, filtering undefined.

- **Orchestrator**: `createHeaders({ [FOLDER_ID]: folderId })` — numeric folder IDs
- **Maestro**: `createHeaders({ [FOLDER_KEY]: folderKey })` — string folder keys

**Header constant naming**: Do **not** add a `_HEADER` suffix to constants in `src/utils/constants/headers.ts` — every constant in that file is already a header. Use `EXTERNAL_USER_ID` not `EXTERNAL_USER_ID_HEADER`. This mirrors the endpoint-group rule: context provides the prefix, names stay short.

Never inject service-specific headers globally via `ApiClient` or `BaseService` — headers added there are sent with every request across all services and all backends. Non-Orchestrator backends (Data Fabric, Maestro, Action Center) may reject unknown custom headers during CORS preflight, silently breaking browser callers. Scope custom headers to the specific service method that needs them using `createHeaders()`.

## Constructor JSDoc

Service constructors that take dependency parameters (beyond the `UiPath` instance) must have JSDoc comments. Pattern (from `case-instances.ts`):

```typescript
/**
 * Creates an instance of the {Entity} service.
 *
 * @param instance - UiPath SDK instance providing authentication and configuration
 */
constructor(instance: IUiPath) {
  super(instance);
  this.dependencyService = new DependencyService(instance);
}
```

If the constructor only calls `super()` with no additional setup, omit it entirely.

## Error types

- **`ValidationError`** — for **user input validation only**: missing required params, invalid option values, malformed user-provided data. Example: `if (!jobKey) throw new ValidationError(...)`. Never use for server-side issues like failed JSON parsing — use `ServerError` instead. Misusing it misrepresents the error source. **When validating optional string parameters, distinguish "omitted" from "explicitly empty"** — `if (options?.param)` silently drops empty strings, which are then forwarded to the API as if the param were absent, producing a confusing 403. Use `if (options?.param !== undefined && !options.param) throw new ValidationError(...)` so empty strings are rejected at the call site while a truly absent option (`undefined`) is allowed.
- **`ServerError`** — for server-side issues: failed JSON parsing of API responses, unexpected response formats, API returning unparseable data. Example: `catch { throw new ServerError({ message: 'Failed to parse output as JSON' }) }`. When constructing a `ServerError` for an unexpected HTTP response (e.g., non-JSON body), always pass `statusCode: response.status` — without it, `error.statusCode` defaults to `500` even when the server returned `200`, misleading callers who inspect the status code programmatically.
- **`PayloadTooLargeError`** — for size-exceeded operations (e.g., a download that exceeds a configured size limit). Never throw `ServerError` with statusCode 200 for a size limit — callers cannot distinguish it from a server-side failure using `isPayloadTooLargeError()`.
- **`ErrorFactory.createFromHttpStatus()`** — for HTTP error responses from external calls (blob downloads, etc.). Maps status codes to typed errors automatically.
- Never add unnecessary type casts on already-typed values — if `blobAccess.headers` is already `Record<string, string>`, use a simple spread `{ ...blobAccess.headers }` instead of `arrayDictionaryToRecord()` with `as unknown as` casts.

## BaseService

**`BaseService`** (`src/services/base.ts`): Authenticated HTTP methods, `createPaginationServiceAccess()`. All services extend this. Never add domain-specific helpers to `BaseService` — especially helpers that make external network calls. Adding such methods to `BaseService` silently gives every service access to functionality (and external API calls) it doesn't need. Domain-specific resolution logic (e.g., looking up an organization ID via Identity) belongs in a dedicated resolver class or the specific service that needs it.

**Never add domain-specific headers inside `ApiClient.request()`** — `ApiClient` is used by every service (Orchestrator, Maestro, Data Fabric, Action Center, etc.). A header injected there propagates to all backends regardless of whether those backends allow it, which can fail CORS preflight on services whose allowed-headers list doesn't include it. Scope custom headers to the specific service method that needs them (e.g., set `X-UIPATH-JobKey` inside `Processes.start`, not inside `ApiClient`).

## Folder-scoped services

Some Orchestrator services (Assets, Queues, Buckets, Jobs) require a `folderId` for operations. These services handle it inline:

- **`getById(id, folderId, ...)`** — sets the `X-UIPATH-OrganizationUnitId` header via `createHeaders({ [FOLDER_ID]: folderId })`
- **`getAll(options?)`** — passes `getByFolderEndpoint` to `PaginationHelpers.getAll()`, which switches endpoints based on whether `folderId` is in options

Always pass `folderId` directly to `createHeaders` — the utility filters `undefined` values, so no conditional is needed.

**Folder-aware options** — extend `FolderScopedOptions` (`src/models/common/types.ts`) instead of declaring custom folder fields; it extends `BaseOptions` and bundles `folderId`/`folderKey`/`folderPath`. Used across Orchestrator, Maestro, and Action Center. **Do NOT extend `FolderScopedOptions` for services whose endpoints do not accept OData query params** — because `FolderScopedOptions` inherits `expand` and `select` from `BaseOptions`, extending it for a non-OData service (e.g., Integration Service) causes those fields to leak into query parameters and request bodies the API never expects. Create a service-specific scoping type (e.g., `{ folderId?: string; folderPath?: string }`) for such services.

**Ref resolution must carry the resolved folder through to mutations** — applies to folder-scoped services that implement name- or key-based ref resolution via `resolveRefToId` (`src/utils/validation/resolve-ref.ts`) and the `getByNameLookup` / `getByKeyLookup` helpers on `FolderScopedService` (`src/services/folder-scoped.ts`). When the lookup resolves, it returns an `effectiveFolder` alongside the resolved ID. Use `effectiveFolder` as the **left (primary) side** of `??` when constructing the mutation's folder headers — `effectiveFolder.folderId ?? options?.folderId` — so the resolved folder wins over the caller's original options when non-empty. For ID-based refs (where no lookup ran), `effectiveFolder` is empty and `??` falls through to the caller's options as intended. Never invert the order (`options?.folderId ?? effectiveFolder.folderId`) — that would ignore a folder redirect and target the wrong folder. See `src/services/orchestrator/assets/assets.ts` for the reference implementation.

## OperationResponse pattern

```typescript
interface OperationResponse<TData> { success: boolean; data: TData; }
```

**Use for:** Lifecycle operations (cancel, pause, resume), bulk operations with error checking via `processODataArrayResponse()`.

**DO NOT use for:** `getAll()`, `getById()`, `create()`, methods returning entity data directly.

## Write request body hygiene

**Destructure `expand`, `select`, and folder fields out of write bodies** — same principle as the header-destructuring rule for reads, applied to the write path: options extending `BaseOptions`/`FolderScopedOptions` carry query/header-only fields that leak into a create/update payload when spread with `...options`. Pull them out first:
```typescript
const { expand, select, folderId, folderKey, folderPath, ...writeBody } = options ?? {};
await this.post(endpoint, writeBody, { headers: createHeaders({ [FOLDER_KEY]: folderKey }) });
```

## Read-modify-write for replace-style updates

When a backend update does a full replace (not PATCH), read current state, merge the caller's options over it, then send the merged object — otherwise any field the caller omits is wiped. Add a **merge-preservation test** asserting omitted fields keep their prior values.
```typescript
const current = await this.fetchById(id);
const { expand, select, folderId, folderKey, folderPath, ...writeOptions } = options ?? {};
await this.put(ENDPOINTS.UPDATE(id), { ...current, ...writeOptions }, { headers });
```
Watch for read-only sentinel enum values a write endpoint rejects (e.g. a `None` returned only on reads); remap them (typically → `null`) before sending.

## Code hygiene

- Never leave unused code — unused imports, variables, redundant constructors that only call `super()`. Linter (oxlint) catches these.
- **Use `isBrowser` from `src/utils/platform.ts` for browser environment detection** — write `if (isBrowser)` rather than `if (typeof document !== 'undefined')` or `if (typeof window !== 'undefined')`. The utility is already used across `src/utils/encoding/base64.ts`, `src/utils/storage/session-store.ts`, and others; raw `typeof` checks create an inconsistent pattern and can silently drift if the check ever needs to become more precise.
- Never commit sensitive files — `.env`, `credentials.json`, `*.key`, `*.pem`, hardcoded API keys/tokens.
- Never define static lookup tables or inline regex literals inside method bodies — move them to module-level constants. A static mapping or regex that doesn't change between calls (e.g., `TaskTypeEndpoints`, `GUID_REGEX`) rebuilt on every invocation wastes memory and hides structure. Additionally, when the same regex is needed across two or more service files, extract it to a shared constant in `src/utils/` rather than duplicating it — duplicated patterns silently diverge when one copy is updated.
- **Silent catches must emit a `console.warn`** — when a `try/catch` swallows an error without re-throwing (e.g., best-effort reads from an ambient channel or optional DOM lookup), always call `console.warn(error)` so issues remain observable in the runtime console (browser, Node.js, and Workers). A completely silent catch makes failures invisible during development and debugging.
- **When trimming a string parameter for empty-check validation, use the trimmed value throughout** — a common bug is `if (!param.trim()) throw new ValidationError(...)` followed by passing the original un-trimmed `param` to an endpoint URL or request body. Trim once, store the result, and use the stored value everywhere: `const trimmedId = param?.trim(); if (!trimmedId) throw new ValidationError(...); const response = await this.get(ENDPOINT(trimmedId));`
- **Run input validation guards before any async operations** — guards that validate required positional parameters (e.g., `robotKey`) must fire before async calls like `resolveNameLookup` or folder lookups. A guard placed after an async call that depends on folder context gives callers a confusing "no folder context" error instead of the real problem.
- **Validate before mutating shared state** — always run all guard checks (throw `ValidationError` on invalid input) before mutating any object. Mutating first means that when validation fails and throws, the mutation has already applied to any shared reference, corrupting objects reused by callers or test fixtures. Additionally, `{ ...obj }` creates a shallow copy that shares nested object references — when a nested object needs to be mutated, create an explicit shallow copy of that nested object: `const updated = { ...nested, newField: value }; return { ...obj, nested: updated }` rather than assigning directly into `nested`. For array elements, validate first (e.g., with `.some()`) and then produce the modified array with shallow-copied items: `items.map(item => item.id === targetId ? { ...item, flag: true } : item)`. Never mutate array elements in-place before the not-found check.
- **When dispatching to a listener/callback array, iterate over a `.slice()` copy** — a callback may remove itself (or other listeners) from the array mid-iteration, causing `forEach` to skip the next entry in the original array. Take a snapshot before the loop: `this.listeners.slice().forEach(cb => cb(data))`. Applies to any event emitter, subscription, or observer array where callbacks could unsubscribe during dispatch.
