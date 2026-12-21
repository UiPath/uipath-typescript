import { FolderScopedService } from '../../folder-scoped';
import { type FieldShape, type ProcessResource, type ShapeInput, type TypedProcessResource, isProcessResource } from '@/resources';
import { unpackFolderScopedHandle } from '@/utils/overrides/handles';
import { CollectionResponse, RequestOptions } from '../../../models/common/types';
import {
  ProcessGetResponse,
  ProcessGetAllOptions,
  ProcessRef,
  ProcessStartRefOptions,
  ProcessStartRequest,
  ProcessStartResponse,
  ProcessGetByIdOptions,
  ProcessGetByNameOptions,
  ProcessStartOptions,
  ProcessStartTypedArgs,
  ProcessStartTypedOptions,
} from '@/models/orchestrator/processes.types';
import { ProcessServiceModel } from '../../../models/orchestrator/processes.models';
import { addPrefixToKeys, pascalToCamelCaseKeys, transformData, transformRequest, transformOptions } from '../../../utils/transform';
import { createHeaders } from '../../../utils/http/headers';
import { ProcessMap } from '../../../models/orchestrator/processes.constants';
import { FOLDER_ID, JOB_KEY } from '../../../utils/constants/headers';
import { PROCESS_ENDPOINTS } from '../../../utils/constants/endpoints';
import { ODATA_PREFIX, ODATA_PAGINATION, ODATA_OFFSET_PARAMS } from '../../../utils/constants/common';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../../utils/pagination';
import { PaginationHelpers } from '../../../utils/pagination/helpers';
import { PaginationType } from '../../../utils/pagination/internal-types';
import { track } from '../../../core/telemetry';
import { resolveFolderHeaders } from '../../../utils/folder/folder-headers';
import { resolveOverride } from '../../../utils/overrides/resolve-override';
import { ValidationError } from '../../../core/errors';
import type { IUiPath } from '../../../core/types';
import { SDKInternalsRegistry } from '../../../core/internals';
import type { SessionLicense } from '../../../core/licensing/session-license';
import { DEBUG_CONTEXT_KEY, ExecutionContext } from '../../../core/context/execution';
import type { DebugContext } from '../../../models/common/types';
import { PUBLIC_APP_ENDPOINTS, publicBindingKey } from '../../../core/http/public-app-client';
import { currentTraceContext, type TraceContext } from '@/core/context/trace';
import { sessionTracerOf } from '@/core/tracing/types';

/**
 * Service for interacting with UiPath Orchestrator Processes API
 */
export class ProcessService extends FolderScopedService implements ProcessServiceModel {
  private readonly sessionLicense?: SessionLicense;
  private readonly executionContext: ExecutionContext;

  constructor(instance: IUiPath) {
    super(instance);
    const { sessionLicense, context } = SDKInternalsRegistry.get(instance);
    this.sessionLicense = sessionLicense;
    this.executionContext = context;
  }

  @track('Processes.GetAll')
  async getAll<T extends ProcessGetAllOptions = ProcessGetAllOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<ProcessGetResponse>
      : NonPaginatedResponse<ProcessGetResponse>
  > {
    // Transformation function for processes
    const transformProcessResponse = (process: any) =>
      transformData(pascalToCamelCaseKeys(process) as ProcessGetResponse, ProcessMap);

    // Rewrite renamed SDK field names → API names inside OData strings
    // before delegating, mirroring the transformRequest pattern used for
    // request bodies.
    const apiOptions = options ? transformOptions(options, ProcessMap) : options;

    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint: () => PROCESS_ENDPOINTS.GET_ALL,
      getByFolderEndpoint: PROCESS_ENDPOINTS.GET_ALL, // Processes use same endpoint for both
      transformFn: transformProcessResponse,
      pagination: {
        paginationType: PaginationType.OFFSET,
        itemsField: ODATA_PAGINATION.ITEMS_FIELD,
        totalCountField: ODATA_PAGINATION.TOTAL_COUNT_FIELD,
        paginationParams: {
          pageSizeParam: ODATA_OFFSET_PARAMS.PAGE_SIZE_PARAM,      
          offsetParam: ODATA_OFFSET_PARAMS.OFFSET_PARAM,           
          countParam: ODATA_OFFSET_PARAMS.COUNT_PARAM              
        }
      }
    }, apiOptions) as any;
  }

  start(processRef: ProcessRef & { arguments?: never }, options?: ProcessStartRefOptions): Promise<ProcessStartResponse[]>;
  start(request: ProcessStartRequest, options?: ProcessStartOptions): Promise<ProcessStartResponse[]>;
  start(request: ProcessStartRequest, folderId: number, options?: RequestOptions): Promise<ProcessStartResponse[]>;
  start<I extends FieldShape, O extends FieldShape>(
    process: TypedProcessResource<I, O>,
    ...options: ProcessStartTypedArgs<ShapeInput<I>>
  ): Promise<ProcessStartResponse[]>;
  @track('Processes.Start')
  async start(
    firstArg: ProcessRef | ProcessStartRequest,
    optionsOrFolderId?: ProcessStartRefOptions | ProcessStartTypedOptions<unknown> | ProcessStartOptions | number,
    legacyOptions?: RequestOptions,
  ): Promise<ProcessStartResponse[]> {
    // A ProcessRef declares exactly one of `name`/`key` and NEVER carries
    // `processKey`/`processName`. That combination cleanly separates the ref
    // form from the legacy `ProcessStartRequest` form at runtime.
    const looksLikeRef = isProcessRef(firstArg);
    const looksLikeLegacy = isLegacyStartRequest(firstArg);
    if (!looksLikeRef && !looksLikeLegacy) {
      throw new ValidationError({
        message: 'Processes.start: first argument must be a ProcessRef (`{ name }` or `{ key }`) or a ProcessStartRequest (`{ processKey }` or `{ processName }`).',
      });
    }

    let folderId: number | undefined;
    let folderKey: string | undefined;
    let folderPath: string | undefined;
    // A handle's override is published under the folder it was declared in, whatever folder the call names.
    let overrideFolderPath: string | undefined;
    let queryOptions: RequestOptions = {};
    let startInfoExtras: Record<string, unknown> = {};

    if (typeof optionsOrFolderId === 'number') {
      // Legacy positional form: start(request, folderId, options?)
      folderId = optionsOrFolderId;
      queryOptions = legacyOptions ?? {};
    } else if (looksLikeRef) {
      // Ref form: start(processRef, options?) — options combines folder scoping + startInfo fields
      const refOptions = (optionsOrFolderId ?? {}) as ProcessStartRefOptions;
      const scoped = isProcessResource(firstArg) ? unpackFolderScopedHandle(firstArg, refOptions) : undefined;
      const { folderId: fid, folderKey: fkey, folderPath: fpath, expand, select, filter, orderby, inputArguments, ...restStartInfo } =
        scoped?.options ?? refOptions;
      folderId = fid;
      folderKey = fkey;
      folderPath = fpath;
      overrideFolderPath = scoped ? scoped.overrideScope?.folderPath : fpath;
      // Only carry OData keys the caller actually supplied — mirrors the two legacy branches'
      // rest-spread shape and stops `addPrefixToKeys` from producing `$expand: undefined` etc.
      // downstream `toSearchParams` filters undefined, so this is defence-in-depth against a
      // future serializer that doesn't.
      queryOptions = {
        ...(expand !== undefined && { expand }),
        ...(select !== undefined && { select }),
        ...(filter !== undefined && { filter }),
        ...(orderby !== undefined && { orderby }),
      };
      startInfoExtras = {
        ...restStartInfo,
        ...(inputArguments !== undefined && { inputArguments: serializeInputArguments(inputArguments) }),
      };
    } else {
      // Legacy form: start(request, options?)
      const { folderId: fid, folderKey: fkey, folderPath: fpath, ...rest } =
        (optionsOrFolderId ?? {}) as ProcessStartOptions;
      folderId = fid;
      folderKey = fkey;
      folderPath = fpath;
      queryOptions = rest;
    }

    const toStartResponses = (data?: CollectionResponse<ProcessStartResponse>) =>
      (data?.value ?? []).map(process => transformData(pascalToCamelCaseKeys(process) as ProcessStartResponse, ProcessMap));

    if (this.publicApp) {
      const name = looksLikeRef ? (firstArg as ProcessRef).name : (firstArg as ProcessStartRequest).processName;
      if (!name) {
        throw new ValidationError({
          message: 'Processes.start: a public app starts a process by its binding name (`{ name }`), not by key.',
        });
      }
      const inputArguments = looksLikeRef ? startInfoExtras.inputArguments : (firstArg as ProcessStartRequest).inputArguments;
      const bindingKey = publicBindingKey(name, (firstArg as { folderPath?: string }).folderPath ?? folderPath);
      const response = await this.post<CollectionResponse<ProcessStartResponse>>(PUBLIC_APP_ENDPOINTS.START_JOB(bindingKey), { inputArguments });
      return toStartResponses(response.data);
    }

    // Resolve the effective identity + folderPath. Overrides apply to name/key on both the
    // new ref form and the legacy processName/processKey path — matching Assets and Queues.
    const identity = looksLikeRef
      ? resolveProcessRefIdentity(firstArg as ProcessRef, overrideFolderPath)
      : resolveLegacyIdentity(firstArg as ProcessStartRequest, folderPath);

    const headers = resolveFolderHeaders({
      folderId,
      folderKey,
      folderPath: identity.folderPath ?? folderPath,
      resourceType: 'Processes.start',
      fallbackFolderKey: this.config.folderKey,
    });

    // Orchestrator reads the parent job key on StartJobs alone, and not every backend's CORS allows
    // the header, so it travels only on this request (JIT debug sub-jobs of the parent run).
    // Action Center delivers the key with a token, so an app's first call must fetch one before the read.
    await this.getValidAuthToken();
    const debugContext = this.executionContext.get<DebugContext>(DEBUG_CONTEXT_KEY);
    if (debugContext?.jobKey) {
      headers[JOB_KEY] = debugContext.jobKey;
    }

    // Build the startInfo shape. For the ref form we synthesize a ProcessStartRequest with just
    // the resolved identity + the extra startInfo fields the caller passed via options.
    const startInfoSdk: Record<string, unknown> = looksLikeRef
      ? { ...startInfoExtras, ...identity.identity }
      : { ...(firstArg as ProcessStartRequest), ...identity.identity };

    // When a key→name override redirected the legacy `processKey` path, drop the caller's
    // `processKey` from the wire body — otherwise the API receives both `ReleaseName` (from
    // the override) AND an unrelated `ReleaseKey`, and its precedence rules pick one silently.
    if (!looksLikeRef && (identity as { dropProcessKey?: boolean }).dropProcessKey) {
      delete startInfoSdk.processKey;
    }

    const trace = currentTraceContext(this.executionContext);
    if (trace) {
      addTraceContext(startInfoSdk, trace);
    }

    const apiRequest = transformRequest(startInfoSdk, ProcessMap);
    const requestBody = { startInfo: apiRequest };

    // Rewrite renamed SDK field names → API names inside OData strings,
    // then prefix all query parameter keys with '$' for OData.
    const apiFieldOptions = transformOptions(queryOptions, ProcessMap);
    const apiOptions = addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions));

    // Started before the first wait below, so the record sits under the click that asked for the job.
    const jobStart = sessionTracerOf(this.executionContext)?.startJobStart({
      processName: typeof startInfoSdk.processName === 'string' ? startInfoSdk.processName : undefined,
      folderKey: folderKey ?? this.config.folderKey,
    });
    try {
      await this.sessionLicense?.ensure();
      const response = await this.post<CollectionResponse<ProcessStartResponse>>(
        PROCESS_ENDPOINTS.START_PROCESS,
        requestBody,
        {
          params: apiOptions,
          headers
        }
      );

      const started = toStartResponses(response.data);
      jobStart?.end({ jobKey: started[0]?.key });
      return started;
    } catch (error) {
      jobStart?.end({ error });
      throw error;
    }
  }

  @track('Processes.GetById')
  async getById(id: number, folderId: number, options: ProcessGetByIdOptions = {}): Promise<ProcessGetResponse> {
    const headers = createHeaders({ [FOLDER_ID]: folderId });

    const apiFieldOptions = transformOptions(options, ProcessMap);
    const apiOptions = addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions));

    const response = await this.get<ProcessGetResponse>(
      PROCESS_ENDPOINTS.GET_BY_ID(id),
      {
        headers,
        params: apiOptions
      }
    );

    return transformData(pascalToCamelCaseKeys(response.data) as ProcessGetResponse, ProcessMap);
  }

  getByName(name: string, options?: ProcessGetByNameOptions): Promise<ProcessGetResponse>;
  getByName(process: ProcessResource, options?: ProcessGetByNameOptions): Promise<ProcessGetResponse>;
  @track('Processes.GetByName')
  async getByName(nameOrHandle: string | ProcessResource, options: ProcessGetByNameOptions = {}): Promise<ProcessGetResponse> {
    const { name, options: effectiveOptions, overrideScope } = unpackFolderScopedHandle(nameOrHandle, options);
    const { result } = await this.getByNameLookup<ProcessGetResponse, ProcessGetResponse>(
      'Process',
      PROCESS_ENDPOINTS.GET_ALL,
      name,
      effectiveOptions,
      (raw) => transformData(pascalToCamelCaseKeys(raw), ProcessMap),
      ProcessMap,
      undefined,
      overrideScope,
    );
    return result;
  }
}

/**
 * Links the started job to the session trace. App Insights correlation and the jobs-by-session
 * filter read `parentOperationId`, a typed start field, so it is always set and keeps the caller's
 * value. Robots, agents and Trace View read `traceId` and `parentSpanId`, which are written only
 * while a span is active: without one the session has no record for the job to sit under, and the
 * job keeps its own trace. When they are written both come from the session, so the job never
 * names a parent span from another trace.
 */
function addTraceContext(startInfo: Record<string, unknown>, trace: TraceContext): void {
  startInfo.parentOperationId ??= trace.traceId;
  if (!trace.spanId) return;
  startInfo.traceId = trace.traceId;
  startInfo.parentSpanId = trace.spanId;
}

/** Typed handles take `inputArguments` as an object; StartJobs takes it as a JSON string. */
function serializeInputArguments(inputArguments: unknown): unknown {
  if (inputArguments === null || typeof inputArguments !== 'object') return inputArguments;
  try {
    return JSON.stringify(inputArguments);
  } catch (error) {
    throw new ValidationError({
      message: `Processes.start: inputArguments cannot be sent as JSON (${error instanceof Error ? error.message : String(error)}).`,
    });
  }
}

/**
 * Discriminates a {@link ProcessRef} argument from a legacy `ProcessStartRequest`. Only refs
 * carry `name` / `key`; only requests carry `processKey` / `processName`. Presence of either
 * request field on the argument rules out the ref form.
 */
function isProcessRef(arg: unknown): boolean {
  if (arg == null || typeof arg !== 'object') return false;
  const obj = arg as Record<string, unknown>;
  if ('processKey' in obj || 'processName' in obj) return false;
  return 'name' in obj || 'key' in obj;
}

/**
 * Resolves a {@link ProcessRef} into the wire identity the StartJobs body accepts. Both
 * branches route through {@link resolveOverride} so a runtime redirect steers the wire
 * identity AND the follow-up folderPath header. Returns the identity fragment plus the
 * effective folderPath (populated only when an override applied a redirect).
 */
function resolveProcessRefIdentity(
  processRef: ProcessRef,
  folderPath: string | undefined,
): { identity: Record<string, string>; folderPath?: string } {
  // Value-based dispatch (not key presence) — `{ key: 'K', name: undefined }` is a common
  // shape from callers doing `{...maybeName, key: 'K'}`, and it should route to the key
  // branch cleanly instead of throwing about an empty name. Mirrors `resolve-ref.ts`.
  const name = 'name' in processRef ? processRef.name : undefined;
  const key = 'key' in processRef ? processRef.key : undefined;

  if (name) {
    const override = resolveOverride('Process', name, folderPath);
    return {
      identity: { processName: override?.name ?? name },
      folderPath: override?.folderPath,
    };
  }
  if (key) {
    // Keys are stable GUIDs; overrides are keyed by design-time names (PLT-92768), so
    // no lookup applies. Pass the caller's key through verbatim.
    return { identity: { processKey: key } };
  }
  throw new ValidationError({
    message: 'Processes.start: processRef must supply a non-empty `name` or `key`.',
  });
}

/** True when the argument carries a legacy `ProcessStartRequest` identity field. */
function isLegacyStartRequest(arg: unknown): boolean {
  if (arg == null || typeof arg !== 'object') return false;
  const obj = arg as Record<string, unknown>;
  return 'processKey' in obj || 'processName' in obj;
}

/**
 * Applies the runtime resource-overrides table to the legacy `ProcessStartRequest.processName`
 * (or `.processKey`) fields, mirroring the behaviour on the new ref form. Returns the identity
 * fragment to spread over the request + the redirect's folderPath when present.
 *
 * `dropProcessKey` signals the caller must strip `processKey` from the base request body — set
 * only when a `{ processKey }` request is redirected to a name; without the strip the wire body
 * would carry both `ReleaseName` (from the override) AND an unrelated `ReleaseKey`.
 */
function resolveLegacyIdentity(
  request: ProcessStartRequest,
  folderPath: string | undefined,
): { identity: Record<string, string>; folderPath?: string; dropProcessKey?: boolean } {
  if ((request as { processName?: string }).processName) {
    const name = (request as { processName: string }).processName;
    const override = resolveOverride('Process', name, folderPath);
    if (override?.name) {
      // A name→name override redirect must also strip any caller-supplied processKey — the
      // stale key still points at the ORIGINAL process, so keeping it alongside the redirected
      // ReleaseName sends an ambiguous body the server resolves against the caller's intent.
      return {
        identity: { processName: override.name },
        folderPath: override?.folderPath,
        dropProcessKey: true,
      };
    }
    return { identity: {}, folderPath: override?.folderPath };
  }
  if ((request as { processKey?: string }).processKey) {
    const key = (request as { processKey: string }).processKey;
    const override = resolveOverride('Process', key, folderPath);
    if (override?.name) {
      // Key→name redirect: return the name and signal caller to drop the original processKey.
      return {
        identity: { processName: override.name },
        folderPath: override?.folderPath,
        dropProcessKey: true,
      };
    }
    return { identity: {}, folderPath: override?.folderPath };
  }
  return { identity: {} };
}
