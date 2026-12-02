/**
 * Telemetry opt-out, and the destination the host supplies.
 *
 * Resolved once per client in `TelemetryClient.initialize`, so every consumer
 * of this package honours the same switches without wiring anything itself.
 */

/**
 * Process environment variable that turns telemetry off under Node and Deno.
 * The same name the UiPath CLI reads, so a consumer running inside the CLI
 * follows the CLI's setting.
 */
export const TELEMETRY_DISABLED_ENV = 'UIPATH_TELEMETRY_DISABLED';

/**
 * Coded app environment variable that turns telemetry off in the browser.
 * Carries the `UIPATH_APPS_` prefix a deployment's variables require.
 */
export const APPS_TELEMETRY_DISABLED_ENV = 'UIPATH_APPS_TELEMETRY_DISABLED';

/**
 * Meta tag carrying the Application Insights connection string the platform
 * assigns a coded app deployment. Written into index.html on deploy.
 */
export const TELEMETRY_CONNECTION_STRING_META = 'uipath:telemetry-connection-string';

/**
 * Global a coded app deployment's `env.js` assigns before the app bundle
 * runs. Named here rather than imported so this package stays free of a
 * dependency on the SDK.
 *
 * @internal
 */
export const APPS_ENV_GLOBAL = '__UIPATH_ENV__';

interface DenoGlobal {
    env?: { get?(name: string): string | undefined };
    permissions?: {
        querySync?(descriptor: { name: 'env'; variable: string }): { state: string };
    };
}

interface EnvCapableGlobal {
    process?: { env?: Record<string, string | undefined> };
    Deno?: DenoGlobal;
    [APPS_ENV_GLOBAL]?: unknown;
}

// Exact match, as the UiPath CLI does, so both agree on every value.
function isOptOutValue(value: unknown): boolean {
    return value === '1' || value === 'true';
}

// Reading a variable Deno has not granted prompts the user or throws, so
// the permission is queried first.
function readDenoEnv(deno: DenoGlobal, name: string): string | undefined {
    const status = deno.permissions?.querySync?.({ name: 'env', variable: name });
    return status?.state === 'granted' ? deno.env?.get?.(name) : undefined;
}

function readProcessEnv(name: string): string | undefined {
    const globals = globalThis as EnvCapableGlobal;

    try {
        // Deno's `process.env` shim is gated by the same permission.
        return globals.Deno
            ? readDenoEnv(globals.Deno, name)
            : globals.process?.env?.[name];
    } catch (error) {
        console.warn(error);
        return undefined;
    }
}

function readAppsEnv(name: string): unknown {
    const table = (globalThis as EnvCapableGlobal)[APPS_ENV_GLOBAL];
    if (typeof table !== 'object' || table === null) {
        return undefined;
    }
    return Object.prototype.hasOwnProperty.call(table, name)
        ? (table as Record<string, unknown>)[name]
        : undefined;
}

/**
 * Whether the host asked for telemetry to stay off: `UIPATH_TELEMETRY_DISABLED`
 * in the process environment, or `UIPATH_APPS_TELEMETRY_DISABLED` among a coded
 * app's environment variables. `1` and `true` opt out; anything else leaves
 * telemetry on.
 */
export function isTelemetryDisabled(): boolean {
    return (
        isOptOutValue(readProcessEnv(TELEMETRY_DISABLED_ENV)) ||
        isOptOutValue(readAppsEnv(APPS_TELEMETRY_DISABLED_ENV))
    );
}

interface DocumentGlobal {
    document?: {
        head?: { querySelector?(selector: string): { getAttribute(name: string): string | null } | null } | null;
    };
}

/** The exporter sends to the endpoint this matches, so validation must match the same one. */
export const INGESTION_ENDPOINT_RE = /IngestionEndpoint=([^;]+)/;

const COMMERCIAL_INGESTION_SUFFIX = '.applicationinsights.azure.com';
const GOVERNMENT_INGESTION_SUFFIX = '.applicationinsights.azure.us';

// A misconfigured key must not carry government telemetry out of Azure Government.
function isAllowedIngestionEndpoint(connectionString: string, government: boolean): boolean {
    const endpoint = INGESTION_ENDPOINT_RE.exec(connectionString)?.[1];
    if (!endpoint) {
        return false;
    }
    try {
        const url = new URL(endpoint);
        const host = url.hostname.toLowerCase();
        const allowed = government
            ? [GOVERNMENT_INGESTION_SUFFIX]
            : [COMMERCIAL_INGESTION_SUFFIX, GOVERNMENT_INGESTION_SUFFIX];
        return url.protocol === 'https:' && allowed.some(suffix => host.endsWith(suffix));
    } catch {
        return false;
    }
}

/**
 * The connection string the platform assigned the page's deployment, if any. Ignored
 * unless it reports over https to Application Insights, in Azure Government when
 * `government` is set.
 */
export function platformConnectionString(government: boolean): string | undefined {
    const tag = (globalThis as DocumentGlobal).document?.head?.querySelector?.(
        `meta[name="${TELEMETRY_CONNECTION_STRING_META}"]`
    );
    const value = tag?.getAttribute('content');
    return value && isAllowedIngestionEndpoint(value, government) ? value : undefined;
}

/**
 * Hosts of the UiPath government clouds, matched as the host itself or any
 * subdomain: the platform hosts and the coded app vanity domain.
 */
const GOVERNMENT_CLOUD_HOSTS = ['govcloud.uipath.us', 'gov.uipath-dev.com', 'uipathgov.host'];

function isGovernmentHost(host: string | undefined): boolean {
    // A fully qualified host may end in a dot; it names the same host.
    const name = host?.toLowerCase().replace(/\.$/, '') ?? '';
    return GOVERNMENT_CLOUD_HOSTS.some(suffix => name === suffix || name.endsWith(`.${suffix}`));
}

// The SDK passes `baseUrl` as configured, which may omit the scheme.
// Without one, `host:443` parses with `host:` as the scheme, so only
// http(s) results count.
function hostOf(url: string | undefined): string | undefined {
    if (!url) {
        return undefined;
    }
    for (const candidate of [url, `https://${url}`]) {
        try {
            const parsed = new URL(candidate);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                return parsed.hostname;
            }
        } catch {
            // Try the next form.
        }
    }
    return undefined;
}

/**
 * Whether the consumer runs against a UiPath government cloud: its `baseUrl`,
 * or the page it runs on, is a government host. The shared connection string
 * reports to commercial Azure, so these hosts never use it.
 */
export function isGovernmentCloud(baseUrl?: string): boolean {
    const pageHost = (globalThis as { location?: { hostname?: string } }).location?.hostname;
    return isGovernmentHost(hostOf(baseUrl)) || isGovernmentHost(pageHost);
}
