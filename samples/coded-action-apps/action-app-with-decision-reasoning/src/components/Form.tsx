import { useState, useEffect, useMemo, useRef } from 'react';
import './Form.css';
import codedActionApps from '../uipath';
import { Theme, MessageSeverity } from '@uipath/coded-action-app';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import letterPdf from '../assets/pa-determination-letter.pdf';
import documentIcon from '../assets/documentIcon.png';
import themeToggler from '../assets/themeToggler.png';
import { Document, Page, pdfjs } from 'react-pdf';
import {
  CHANGE_TAGS,
  DECISION_FIELD,
  PROPOSED_BY,
  backedReasons,
  compact,
  type Criticality,
  type Reason,
  type Reasoning,
} from '../reasoning';

// The worker ships with the app, so the task's data never depends on a CDN script.
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

// The task fields shown read-only, in the order of action-schema.json.
const DETAILS: { name: string; label: string }[] = [
  { name: 'PatientName', label: 'Patient' },
  { name: 'DateOfBirth', label: 'Date of birth' },
  { name: 'MemberId', label: 'Member ID' },
  { name: 'PayerName', label: 'Payer' },
  { name: 'Prescriber', label: 'Prescriber' },
  { name: 'Medication', label: 'Medication' },
  { name: 'Strength', label: 'Strength' },
  { name: 'AuthorizationNumber', label: 'Authorization number' },
  { name: 'DocumentType', label: 'Document type' },
  { name: 'LetterDate', label: 'Letter date' },
];

const CRITICALITIES: Criticality[] = ['high', 'medium', 'low'];
const OUTCOME = 'Submit';

type TaskData = Record<string, string | undefined>;

interface FormProps {
  onInitTheme: (isDark: boolean) => void;
  darkTheme: boolean;
  onToggleTheme: () => void;
}

const isDarkTheme = (theme: Theme): boolean =>
  theme === Theme.Dark || theme === Theme.DarkHighContrast;

const Form = ({ onInitTheme, darkTheme, onToggleTheme }: FormProps) => {
  const [taskData, setTaskData] = useState<TaskData>({});
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // The decision: one pre-filled, editable field.
  const [proposed, setProposed] = useState('');
  const [determination, setDetermination] = useState('');

  // Why it changed. All optional.
  const [tags, setTags] = useState<string[]>([]);
  const [rationale, setRationale] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [whatWouldChange, setWhatWouldChange] = useState('');

  // The proposer's reasons, with the criticality the person gives each, plus their own.
  const [criticality, setCriticality] = useState<Record<string, Criticality>>({});
  const [ownReasons, setOwnReasons] = useState<Reason[]>([]);
  const [ownReasonText, setOwnReasonText] = useState('');

  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1.0);

  useEffect(() => {
    const init = async () => {
      try {
        const task = await codedActionApps.getTask();
        // A saved task carries the reasoning so far: the original proposal comes from there.
        const { reasoning: saved, ...fields } = (task.data ?? {}) as Record<string, unknown>;
        const data = fields as TaskData;
        const prior = saved as Reasoning | undefined;
        setTaskData(data);
        setProposed(prior?.decision.proposed ?? data[DECISION_FIELD] ?? '');
        setDetermination(data[DECISION_FIELD] ?? '');
        setTags(prior?.decision.tags ?? []);
        setRationale(prior?.decision.rationale ?? '');
        setNextTime(prior?.decision.guidance?.nextTime ?? '');
        setWhatWouldChange(prior?.decision.guidance?.whatWouldChangeTheDecision ?? '');
        setCriticality(
          Object.fromEntries((prior?.reasons ?? []).flatMap((r) => (r.id && r.criticality ? [[r.id, r.criticality]] : []))),
        );
        setOwnReasons((prior?.reasons ?? []).filter((r) => r.custom));
        setIsLoaded(true);
        setIsReadOnly(task.isReadOnly);
        onInitTheme(isDarkTheme(task.theme));
      } catch (err: unknown) {
        console.error(err);
        codedActionApps.showMessage(
          'Failed to load the task.',
          MessageSeverity.Error,
        );
      }
    };

    init();
  }, [onInitTheme]);

  const reasons = useMemo(() => backedReasons(taskData), [taskData]);
  const changed = determination.trim() !== proposed.trim();
  const locked = isReadOnly || isSubmitting || isDone;

  const changeDetermination = (value: string) => setDetermination(value);

  const toggleTag = (tag: string) =>
    setTags((current) => (current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]));

  const addOwnReason = () => {
    const text = ownReasonText.trim();
    if (!text) return;
    setOwnReasons((current) => [...current, { text, criticality: 'high', custom: true }]);
    setOwnReasonText('');
  };

  const buildReasoning = (): Reasoning =>
    compact({
      decision: {
        field: DECISION_FIELD,
        proposed,
        final: determination,
        proposedBy: PROPOSED_BY,
        ...(changed
          ? { rationale, tags, guidance: { nextTime, whatWouldChangeTheDecision: whatWouldChange } }
          : {}),
      },
      reasons: [
        ...reasons.map((r) => ({ ...r, criticality: criticality[r.id] ?? r.criticality })),
        ...ownReasons,
      ],
    });

  // Save keeps the reasoning with the task, so a reopened task still knows the original proposal.
  const draft = JSON.stringify(buildReasoning());
  const loadedDraft = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoaded || isReadOnly) return;
    // The first draft is what the task opened with: nothing to save yet.
    if (loadedDraft.current === null) {
      loadedDraft.current = draft;
      return;
    }
    codedActionApps.setTaskData({ ...taskData, [DECISION_FIELD]: determination, reasoning: JSON.parse(draft) });
  }, [draft, determination, taskData, isLoaded, isReadOnly]);

  // Submit never waits on the why: every reasoning prompt is optional.
  const handleSubmit = async () => {
    try {
      setIsSubmitting(true);
      const result = await codedActionApps.completeTask(OUTCOME, {
        ...taskData,
        [DECISION_FIELD]: determination,
        reasoning: buildReasoning(),
      });
      if (result.success) {
        setIsDone(true);
        codedActionApps.showMessage('Task completed.', MessageSeverity.Success);
      } else {
        codedActionApps.showMessage(result.errorMessage ?? 'Failed to complete task.', MessageSeverity.Error);
      }
    } catch (err: unknown) {
      console.error(err);
      codedActionApps.showMessage(
        'Failed to complete task.',
        MessageSeverity.Error,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const zoomIn = () => setScale((s) => Math.min(2.5, parseFloat((s + 0.2).toFixed(1))));
  const zoomOut = () => setScale((s) => Math.max(0.4, parseFloat((s - 0.2).toFixed(1))));
  const resetZoom = () => setScale(1.0);

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setPageNumber(1);
  };

  const goToPrevPage = () => setPageNumber((p) => Math.max(1, p - 1));
  const goToNextPage = () => setPageNumber((p) => Math.min(numPages, p + 1));

  return (
    <div className="review-app">
      <div className="pdf-shell">
        <div className="pdf-toolbar">
          <div className="pdf-toolbar__group">
            <button type="button" className="pdf-btn" onClick={goToPrevPage} disabled={pageNumber <= 1} title="Previous page">‹</button>
            <span className="pdf-page-info">
              <span className="pdf-page-info__current">{pageNumber}</span>
              <span className="pdf-page-info__sep">/</span>
              <span className="pdf-page-info__total">{numPages || '–'}</span>
            </span>
            <button type="button" className="pdf-btn" onClick={goToNextPage} disabled={pageNumber >= numPages} title="Next page">›</button>
          </div>
          <div className="pdf-toolbar__group">
            <button type="button" className="pdf-btn" onClick={zoomOut} disabled={scale <= 0.4} title="Zoom out">−</button>
            <button type="button" className="pdf-btn pdf-btn--zoom-label" onClick={resetZoom} title="Reset zoom">
              {Math.round(scale * 100)}%
            </button>
            <button type="button" className="pdf-btn" onClick={zoomIn} disabled={scale >= 2.5} title="Zoom in">+</button>
          </div>
        </div>
        <div className="pdf-viewport">
          <Document
            file={letterPdf}
            onLoadSuccess={onDocumentLoadSuccess}
            loading={<div className="pdf-loading"><div className="pdf-spinner" />Loading PDF…</div>}
            error={<div className="pdf-page-error">Failed to load PDF.</div>}
          >
            <Page
              pageNumber={pageNumber}
              scale={scale}
              renderTextLayer={true}
              renderAnnotationLayer={true}
              loading={<div className="pdf-page-loading">Rendering page…</div>}
              className="pdf-page"
            />
          </Document>
        </div>
      </div>

      <div className="review-form">
        <header className="review-header">
          <div className="review-header__icon" aria-hidden="true">
            <img src={documentIcon} alt="" width={28} height={28} style={{ borderRadius: 8 }} />
          </div>
          <div className="review-header__titles">
            <h1 className="review-header__title">Prior Authorization Review</h1>
            <p className="review-header__subtitle">Check the payer letter, then confirm or correct the determination.</p>
          </div>
          <div className="review-header__actions">
            {isReadOnly && <span className="review-badge">Read only</span>}
            <button
              type="button"
              className="theme-toggle"
              onClick={onToggleTheme}
              aria-label={darkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <img src={themeToggler} alt="" width={20} height={20} />
            </button>
          </div>
        </header>

        <section className="form-section">
          <h2 className="form-title">Letter details</h2>
          <div className="form-grid">
            {DETAILS.map(({ name, label }) => (
              <div className="form-group" key={name}>
                <label htmlFor={name}>{label}</label>
                <input id={name} name={name} value={taskData[name] ?? ''} placeholder="—" readOnly />
              </div>
            ))}
          </div>
        </section>

        <section className="form-section">
          <h2 className="form-title">Determination</h2>
          <div className="form-group">
            <label htmlFor={DECISION_FIELD}>{DECISION_FIELD}</label>
            <input
              id={DECISION_FIELD}
              name={DECISION_FIELD}
              className="determination"
              value={determination}
              onChange={(e) => changeDetermination(e.target.value)}
              readOnly={locked}
            />
            <p className="field-hint">
              Proposed by {PROPOSED_BY}: <strong>{proposed || '—'}</strong>
            </p>
          </div>

          {changed && (
            <div className="change-why">
              <p className="change-why__question">
                Why change it from {proposed} to {determination}? <span className="optional">Optional</span>
              </p>
              <div className="chips" role="group" aria-label="Why it changed">
                {CHANGE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`chip ${tags.includes(tag) ? 'chip--on' : ''}`}
                    aria-pressed={tags.includes(tag)}
                    onClick={() => toggleTag(tag)}
                    disabled={locked}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <div className="form-group form-group--tight">
                <label htmlFor="rationale">In your words <span className="optional">Optional</span></label>
                <textarea id="rationale" rows={2} value={rationale} onChange={(e) => setRationale(e.target.value)} readOnly={locked} placeholder="What did you see that the proposal missed?" />
              </div>
              <div className="form-grid form-grid--two">
                <div className="form-group form-group--tight">
                  <label htmlFor="nextTime">Next time <span className="optional">Optional</span></label>
                  <input id="nextTime" value={nextTime} onChange={(e) => setNextTime(e.target.value)} readOnly={locked} placeholder="What to check first" />
                </div>
                <div className="form-group form-group--tight">
                  <label htmlFor="whatWouldChange">What would change it <span className="optional">Optional</span></label>
                  <input id="whatWouldChange" value={whatWouldChange} onChange={(e) => setWhatWouldChange(e.target.value)} readOnly={locked} placeholder="Evidence that would flip the decision" />
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="form-section">
          <h2 className="form-title">Reasons</h2>
          <ul className="reason-list">
            {reasons.map((r) => (
              <li key={r.id} className="reason">
                <div className="reason__text">
                  {r.text}
                  <span className="reason__meta">
                    Argues for {r.supports} · {r.evidence.map((f) => `${f}: ${taskData[f] ?? '—'}`).join(' · ')}
                  </span>
                </div>
                <CriticalityPicker
                  value={criticality[r.id] ?? r.criticality}
                  onChange={(c) => setCriticality((current) => ({ ...current, [r.id]: c }))}
                  disabled={locked}
                />
              </li>
            ))}
            {ownReasons.map((r, i) => (
              <li key={`own-${i}`} className="reason reason--own">
                <div className="reason__text">
                  {r.text}
                  <span className="reason__meta">Added by you</span>
                </div>
                <CriticalityPicker
                  value={r.criticality ?? 'high'}
                  onChange={(c) => setOwnReasons((current) => current.map((o, j) => (j === i ? { ...o, criticality: c } : o)))}
                  disabled={locked}
                />
              </li>
            ))}
          </ul>
          <div className="reason-add">
            <input
              aria-label="Add your own reason"
              value={ownReasonText}
              onChange={(e) => setOwnReasonText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addOwnReason()}
              placeholder="Add your own reason"
              readOnly={locked}
            />
            <button type="button" className="outcome-btn outcome-btn--secondary" onClick={addOwnReason} disabled={locked || !ownReasonText.trim()}>
              Add
            </button>
          </div>
        </section>

        <div className="form-buttons">
          {isDone && <span className="done-note">Task completed.</span>}
          <button type="button" className="outcome-btn outcome-btn--primary" onClick={handleSubmit} disabled={locked || !determination.trim()}>
            {OUTCOME}
          </button>
        </div>
      </div>
    </div>
  );
};

const CriticalityPicker = ({
  value,
  onChange,
  disabled,
}: {
  value: Criticality;
  onChange: (c: Criticality) => void;
  disabled: boolean;
}) => (
  <div className="criticality" role="group" aria-label="Criticality">
    {CRITICALITIES.map((c) => (
      <button
        key={c}
        type="button"
        className={`criticality__option ${value === c ? 'criticality__option--on' : ''}`}
        aria-pressed={value === c}
        onClick={() => onChange(c)}
        disabled={disabled}
      >
        {c[0]?.toUpperCase() + c.slice(1)}
      </button>
    ))}
  </div>
);

export default Form;
