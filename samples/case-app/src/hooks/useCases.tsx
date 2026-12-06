import React, { createContext, useContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { reportError } from '@/lib/errors';
import { getSlaSummaryAll, listCaseDefinitions, orFallback } from '@/lib/sdk';
import type { CaseDefinition, CaseSla } from '@/lib/types';

// Stored per tenant: each tenant has its own cases, so each keeps its own selection.
const selectedKey = (tenant: string) => `uipath_selected_case_processkey:${tenant}`;

function loadStoredKey(tenant: string): string {
  try {
    return localStorage.getItem(selectedKey(tenant)) ?? '';
  } catch (e: unknown) {
    console.warn('loadStoredKey failed:', e);
    return '';
  }
}

/**
 * Loads every Maestro case in the tenant and tracks which one this session is
 * scoped to. The scoped case is picked in the UI and persisted (localStorage);
 * a single-case tenant auto-selects. Every page is scoped to the selected case.
 */
interface CasesContextValue {
  /** processKey of the currently selected case ('' until one is chosen). */
  caseProcessKey: string;
  /** The resolved definition for the selected case (undefined if none selected). */
  caseDefinition: CaseDefinition | undefined;
  /** The selected case as a one-element list — for rollup helpers that take a list. */
  definitions: CaseDefinition[];
  /** Every case definition in the tenant — powers the case picker/switcher. */
  allDefinitions: CaseDefinition[];
  loading: boolean;
  error: string | null;
  /** SLA summary rows for every case instance, loaded once and shared by the pages. Empty when Insights is unavailable. */
  slaSummary: CaseSla[];
  slaLoading: boolean;
  refresh: () => void;
  /** Select (and persist) the case this session is scoped to. */
  selectCase: (processKey: string) => void;
}

const CasesContext = createContext<CasesContextValue | undefined>(undefined);

export const CasesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { sdk, isAuthenticated, tenant } = useAuth();
  const [allDefinitions, setAllDefinitions] = useState<CaseDefinition[]>([]);
  const [caseProcessKey, setCaseProcessKey] = useState<string>(() => loadStoredKey(tenant));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slaSummary, setSlaSummary] = useState<CaseSla[]>([]);
  const [slaLoading, setSlaLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const selectCase = useCallback((processKey: string) => {
    setCaseProcessKey(processKey);
    try {
      localStorage.setItem(selectedKey(tenant), processKey);
    } catch (e: unknown) {
      console.warn('selectCase localStorage.setItem failed:', e);
    }
  }, [tenant]);

  useEffect(() => {
    if (!isAuthenticated) return;
    // Per-run cancellation flag captured in this closure (not a shared ref).
    let alive = true;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const defs = await listCaseDefinitions(sdk);
        if (!alive) return;
        setAllDefinitions(defs);
        // Resolve the scoped case: keep the persisted selection if it still
        // exists, else auto-select when there's only one, else show the picker.
        setCaseProcessKey((current) => {
          if (current && defs.some((d) => d.processKey === current)) return current;
          if (defs.length === 1) return defs[0].processKey;
          return '';
        });
      } catch (e: unknown) {
        if (alive) setError(reportError('Could not load the cases.', e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [sdk, isAuthenticated, tick]);

  // The SLA summary pages through the whole tenant, so it loads here once
  // instead of on every visit to a page that shows it.
  useEffect(() => {
    if (!isAuthenticated) return;
    let alive = true;
    setSlaLoading(true);
    void getSlaSummaryAll(sdk)
      .catch(orFallback('getSlaSummaryAll', [] as CaseSla[]))
      .then((rows) => {
        if (!alive) return;
        setSlaSummary(rows);
        setSlaLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [sdk, isAuthenticated, tick]);

  const caseDefinition = useMemo(
    () => allDefinitions.find((d) => d.processKey === caseProcessKey),
    [allDefinitions, caseProcessKey],
  );
  const definitions = useMemo(() => (caseDefinition ? [caseDefinition] : []), [caseDefinition]);

  return (
    <CasesContext.Provider
      value={{ caseProcessKey, caseDefinition, definitions, allDefinitions, loading, error, slaSummary, slaLoading, refresh, selectCase }}
    >
      {children}
    </CasesContext.Provider>
  );
};

export function useCases(): CasesContextValue {
  const ctx = useContext(CasesContext);
  if (!ctx) throw new Error('useCases must be used within CasesProvider');
  return ctx;
}
