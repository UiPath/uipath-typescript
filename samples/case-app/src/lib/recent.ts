// Recently-viewed cases — tracks the cases THIS user actually opened
// (localStorage), so the app never has to enumerate every case to show "recent".
// The list is stored per tenant, because a case from one tenant cannot be opened
// in another, and each entry records its case so callers can show only
// the entries for the selected case.
const KEY_PREFIX = 'uipath_recent_cases';
const MAX_STORED = 30;
const MAX_SHOWN = 8;

export interface RecentCase {
  instanceId: string;
  folderKey: string;
  processKey: string;
  label: string;
  at: number;
}

const storageKey = (tenant: string) => `${KEY_PREFIX}:${tenant}`;

function readAll(tenant: string): RecentCase[] {
  try {
    const raw = localStorage.getItem(storageKey(tenant));
    return raw ? (JSON.parse(raw) as RecentCase[]) : [];
  } catch (e: unknown) {
    console.warn('getRecentCases failed:', e);
    return [];
  }
}

/** The most recent cases opened in this tenant for the given case (processKey). */
export function getRecentCases(tenant: string, processKey: string): RecentCase[] {
  return readAll(tenant)
    .filter((x) => x.processKey === processKey)
    .slice(0, MAX_SHOWN);
}

export function addRecentCase(tenant: string, c: Omit<RecentCase, 'at'>): void {
  try {
    const list = readAll(tenant).filter((x) => x.instanceId !== c.instanceId);
    list.unshift({ ...c, at: Date.now() });
    localStorage.setItem(storageKey(tenant), JSON.stringify(list.slice(0, MAX_STORED)));
    window.dispatchEvent(new Event('recent-cases-changed'));
  } catch (e: unknown) {
    console.warn('addRecentCase failed:', e);
  }
}
