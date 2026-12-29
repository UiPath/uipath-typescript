import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ValidationStation,
  ValidationStationLanguage,
  fetchDuDocumentArtifacts,
  saveValidatedDataAsDraft,
  submitValidatedData,
  type DuDocumentArtifacts,
  type IValidationStationOptions,
  type IVsSaveExceptionReportRequest,
  type IVsSaveValidatedDataAsDraftRequest,
  type IVsSaveValidatedDataRequest,
  type SaveValidatedDataResult,
} from '@uipath/ui-widgets-validation-station';
import type { DuFramework } from '@uipath/uipath-typescript/document-understanding';
import { MessageSeverity, Theme } from '@uipath/coded-action-app';
import { codedActionApp, sdk, usePreview } from '../uipath';
import { compact, correctedFields, type Reasoning } from '../reasoning';
import './Validation.css';

/** Themes the widget accepts - the Theme enum minus AutoTheme, which the app resolves. */
type WidgetTheme = 'light' | 'dark' | 'light-hc' | 'dark-hc';

interface ActionInputs {
  contentValidationData?: DuFramework.ContentValidationData | null;
}

type Artifacts = DuDocumentArtifacts & { documentId?: string };

const VALIDATION_STATION_OPTIONS: IValidationStationOptions = {
  // Emits the in-memory extraction result as the reviewer edits: the current values come from here.
  emitDtoStateChanges: true,
  documentViewerOptions: {
    floatingButtonsOptions: { showDownloadButton: true },
  },
};

// The outcomes declared in action-schema.json. The decision is which one the reviewer took.
const SUBMIT_OUTCOME = 'Submit';
const EXCEPTION_OUTCOME = 'ReportException';

const resolveTheme = (theme: Theme): WidgetTheme => {
  switch (theme) {
    case Theme.Dark:
      return 'dark';
    case Theme.LightHighContrast:
      return 'light-hc';
    case Theme.DarkHighContrast:
      return 'dark-hc';
    case Theme.Light:
      return 'light';
    default:
      // AutoTheme - Action Center is deferring to the operating system.
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
};

const isDarkTheme = (theme: WidgetTheme): boolean => theme === 'dark' || theme === 'dark-hc';

// The reviewer sees a plain message; the raw error goes to the console.
const errorMessage = (err: unknown, fallback: string): string => {
  console.error(err);
  return fallback;
};

const showError = (err: unknown, fallback: string) =>
  codedActionApp.showMessage(errorMessage(err, fallback), MessageSeverity.Error);

// Whether a bucket write succeeded. Its error text is logged, not shown.
const persist = async (write: Promise<SaveValidatedDataResult>): Promise<boolean> => {
  try {
    const result = await write;
    if (!result.success) console.error(result.error);
    return result.success;
  } catch (err: unknown) {
    console.error(err);
    return false;
  }
};

// An OptionSelection note holds the picked option.
const notesToTags = (notes: string): string[] => (notes.trim() ? [notes.trim()] : []);

interface ValidationProps {
  onInitTheme: (isDark: boolean) => void;
}

const Validation = ({ onInitTheme }: ValidationProps) => {
  // The whole input bag goes back on completion: completeTask replaces the task's data.
  const [taskData, setTaskData] = useState<ActionInputs | null>(null);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [artifacts, setArtifacts] = useState<Artifacts | null>(null);
  const [isReadonly, setIsReadonly] = useState(false);
  const [theme, setTheme] = useState<WidgetTheme>('light');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);

  // The latest extraction result the widget reported. onFieldValueChanged carries the old value.
  const current = useRef<DuFramework.ExtractionResult | null>(null);

  // The widget scopes its bucket calls to the folder named on the payload.
  const data = useMemo(() => {
    const payload = taskData?.contentValidationData;
    if (!payload) return null;
    if (payload.FolderId != null || payload.FolderKey != null) return payload;
    return folderId == null ? payload : { ...payload, FolderId: folderId };
  }, [taskData, folderId]);

  useEffect(() => {
    codedActionApp
      .getTask()
      .then((task) => {
        setTaskData((task.data as ActionInputs | null) ?? null);
        setFolderId(task.folderId);
        setIsReadonly(task.isReadOnly);

        const resolved = resolveTheme(task.theme);
        setTheme(resolved);
        onInitTheme(isDarkTheme(resolved));
      })
      .catch((err: unknown) => {
        setLoadError(errorMessage(err, 'Failed to load the action.'));
      });
  }, [onInitTheme]);

  // The app fetches the artifacts itself so it holds the model's prediction to compare against.
  useEffect(() => {
    if (!taskData) return;
    const load: Promise<Artifacts> = data
      ? fetchDuDocumentArtifacts(sdk, data)
      : import.meta.env.DEV && usePreview
        ? import('../dev/sample-artifacts.json').then((m) => m.default as unknown as Artifacts)
        : Promise.reject(new Error('This action arrived without its contentValidationData input.'));
    load
      .then((loaded) => {
        current.current = loaded.extractionResult;
        setArtifacts(loaded);
      })
      .catch((err: unknown) => setLoadError(errorMessage(err, 'Failed to load the document.')));
  }, [taskData, data]);

  // The widget doesn't wait for its handlers, so one save-and-complete runs at a time behind the overlay.
  const busy = useRef(false);
  const exclusive = useCallback(async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setIsCompleting(true);
    try {
      await work();
    } finally {
      busy.current = false;
      setIsCompleting(false);
    }
  }, []);

  const complete = useCallback(
    async (outcome: string, reasoning: Reasoning) => {
      try {
        const completed = await codedActionApp.completeTask(outcome, { ...taskData, reasoning });
        if (completed.success) {
          setIsReadonly(true);
        } else {
          codedActionApp.showMessage(
            completed.errorMessage ?? 'Failed to complete the action.',
            MessageSeverity.Error,
          );
        }
      } catch (err: unknown) {
        showError(err, 'Failed to complete the action.');
      }
    },
    [taskData],
  );

  const handleExtractionResultChanged = useCallback((result: unknown) => {
    current.current = result as DuFramework.ExtractionResult;
  }, []);

  // Values come from the latest reported result, notes from the validated result.
  const handleSubmit = useCallback(
    (request: IVsSaveValidatedDataRequest) =>
      exclusive(async () => {
        const saved = data ? await persist(submitValidatedData(sdk, data, request)) : true;
        if (!saved) {
          codedActionApp.showMessage('Failed to submit the document.', MessageSeverity.Error);
          return;
        }
        const validated = request.validatedData as DuFramework.ExtractionResult;
        await complete(
          SUBMIT_OUTCOME,
          compact({
            decision: { field: 'outcome', final: SUBMIT_OUTCOME },
            fields: correctedFields(artifacts?.predictedExtractionResult, current.current ?? validated, validated, notesToTags),
          }),
        );
      }),
    [data, artifacts, complete, exclusive],
  );

  // The widget's own exception dialog supplies the reason, picked from ExceptionReasonOptions.
  const handleReportException = useCallback(
    (request: IVsSaveExceptionReportRequest) =>
      exclusive(async () => {
        // A listed ExceptionReasonOption is a tag; the free text typed under "Other" is the rationale.
        const { Reason = '' } = (request.exceptionReport ?? {}) as { Reason?: string };
        const options = artifacts?.taxonomy.ReportAsExceptionSettings?.ExceptionReasonOptions ?? [];
        const listed = options.some((o) => o.ExceptionReason === Reason);
        await complete(
          EXCEPTION_OUTCOME,
          compact({
            decision: {
              field: 'outcome',
              final: EXCEPTION_OUTCOME,
              ...(listed ? { tags: [Reason] } : { rationale: Reason }),
            },
            fields: correctedFields(artifacts?.predictedExtractionResult, current.current, current.current, notesToTags),
          }),
        );
      }),
    [artifacts, complete, exclusive],
  );

  // A draft leaves the action open, so there is nothing to complete.
  const handleSaveAsDraft = useCallback(
    async (request: IVsSaveValidatedDataAsDraftRequest) => {
      const saved = data ? await persist(saveValidatedDataAsDraft(sdk, data, request)) : true;
      codedActionApp.showMessage(
        saved ? 'Draft saved.' : 'Failed to save the draft.',
        saved ? MessageSeverity.Success : MessageSeverity.Error,
      );
    },
    [data],
  );

  if (loadError) {
    return (
      <p className="validation-status validation-status--error" role="alert">
        {loadError}
      </p>
    );
  }

  if (!artifacts) {
    return <p className="validation-status">Loading the action…</p>;
  }

  // No toolbar of our own: the widget ships its own action bar.
  return (
    <div className="validation-host">
      <ValidationStation
        artifacts={artifacts}
        documentId={artifacts.documentId ?? data?.DocumentId}
        theme={theme}
        language={ValidationStationLanguage.English}
        isReadonly={isReadonly}
        options={VALIDATION_STATION_OPTIONS}
        onExtractionResultChanged={handleExtractionResultChanged}
        onSubmit={handleSubmit}
        onSaveAsDraft={handleSaveAsDraft}
        onReportException={handleReportException}
      />
      {isCompleting && (
        <div className="validation-busy" role="status" aria-live="polite">
          <span className="validation-busy__spinner" aria-hidden="true" />
          Completing the action…
        </div>
      )}
    </div>
  );
};

export default Validation;
