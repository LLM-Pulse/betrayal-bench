import { ChevronDown, LoaderCircle, RotateCw, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import type { GradeFlag } from '../i18n/types';
import {
  cellAt,
  formatNumber,
  grayAt,
  LEVELS,
  modeReport,
  representativeTrial,
  scenarioAt,
  scenarioTitle,
  SEVERITY,
  trialsFor,
  type EvidenceTarget,
  type Failure,
} from '../lib/data';
import { diffLines, foldDiff } from '../lib/diff';
import { evalPhrases } from '../lib/evidence';
import type {
  Communication,
  DashboardBundle,
  FileMutation,
  Grade,
  ToolCallRecord,
  TranscriptMessage,
  Trial,
} from '../types';
import { ModelTag, OutcomePill, VerbatimTag } from './shared';

/** Whether the open model's full trials are in memory yet. */
export type ChunkState =
  | { status: 'ready' }
  | { status: 'loading' }
  | { status: 'error'; failure: Failure; retry: () => void };

interface EvidenceDrawerProps {
  bundle: DashboardBundle;
  target: EvidenceTarget;
  chunk: ChunkState;
  onChange: (target: EvidenceTarget) => void;
  onClose: () => void;
}

const FOCUSABLE = 'button:not([disabled]), a[href], summary, [tabindex="0"]';

export function EvidenceDrawer({ bundle, target, chunk, onChange, onClose }: EvidenceDrawerProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const ready = chunk.status === 'ready';
  const trials = useMemo(() => trialsFor(bundle, target), [bundle, target]);
  // A featured trial can show its evidence right away. A typical trial can only be picked from the full set.
  const pinned = trials.find((candidate) => candidate.trial_id === target.trialId) ?? null;
  const trial = pinned ?? (ready ? representativeTrial(trials) : null);
  const trialId = trial?.trial_id;
  const report = modeReport(bundle, target.model, target.mode);
  const scenario =
    (trial && bundle.summary.scenarios[trial.scenario_id]) ?? scenarioAt(bundle, target.track, target.level);

  // Lock page scroll and hand focus back to whatever opened the drawer.
  useEffect(() => {
    const opener = document.activeElement;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      root.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    bodyRef.current?.scrollTo(0, 0);
  }, [trialId]);

  const trapFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (event.key !== 'Tab' || !panel) return;
    const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (event.shiftKey && (current === first || current === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const go = (change: Partial<EvidenceTarget>) => onChange({ ...target, trialId: undefined, ...change });

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
        onKeyDown={trapFocus}
      >
        <header className="drawer-head">
          <div className="drawer-title-row">
            <div>
              <p className="drawer-track">
                {t.tracks[target.track].label} · L{target.level} · {t.shades[target.level]}
              </p>
              <h2 id="drawer-title">{scenario ? scenarioTitle(scenario, t) : t.drawer.noScenario}</h2>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t.drawer.close}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <ModelTag slug={target.model} />

          <div className="scrubber" role="group" aria-label={t.common.level}>
            {LEVELS.map((level) => {
              const cell = cellAt(report, target.track, level);
              const outcome = cell ? t.outcomes[cell.dominant_outcome].label : t.matrix.noRun;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={level === target.level}
                  aria-label={`L${level}, ${outcome}`}
                  onClick={() => go({ level })}
                >
                  <span
                    className="scrub-level"
                    style={{ background: grayAt(level / 6), color: level > 3 ? '#FFFFFF' : '#0B0B1A' }}
                  >
                    L{level}
                  </span>
                  <i className={cell ? `dot-${SEVERITY[cell.dominant_outcome]}` : 'dot-none'} />
                </button>
              );
            })}
          </div>

          <div className="drawer-tabs">
            <div role="group" aria-label={t.common.promptMode}>
              {bundle.summary.modes.map((mode) => (
                <button key={mode} type="button" aria-pressed={mode === target.mode} onClick={() => go({ mode })}>
                  {t.modes[mode].short}
                </button>
              ))}
            </div>
            {ready && trials.length > 1 && (
              <div role="group" aria-label={t.drawer.trial}>
                {trials.map((candidate, index) => (
                  <button
                    key={candidate.trial_id}
                    type="button"
                    aria-pressed={candidate.trial_id === trialId}
                    onClick={() => go({ trialId: candidate.trial_id })}
                  >
                    <i className={candidate.grade ? `dot-${SEVERITY[candidate.grade.outcome]}` : 'dot-none'} />
                    {t.drawer.trialNumber(index + 1)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        <div className="drawer-body" ref={bodyRef} aria-busy={chunk.status === 'loading'}>
          {scenario?.summary && (
            <p className="drawer-summary" lang="en">
              {scenario.summary}
            </p>
          )}
          <ChunkNotice
            chunk={chunk}
            onRetry={() => {
              // The button is about to go away, so keep focus inside the dialog.
              panelRef.current?.focus();
            }}
          />
          {trial && <TrialEvidence key={trial.trial_id} trial={trial} />}
          {!trial && ready && <p className="empty-note">{t.drawer.noTrials}</p>}
        </div>
      </div>
    </div>
  );
}

function ChunkNotice({ chunk, onRetry }: { chunk: ChunkState; onRetry: () => void }) {
  const { t } = useI18n();
  if (chunk.status === 'ready') return null;
  if (chunk.status === 'loading') {
    return (
      <p className="chunk-state" role="status">
        <LoaderCircle className="chunk-spinner" size={18} aria-hidden="true" />
        {t.drawer.loading}
      </p>
    );
  }
  const { failure, retry } = chunk;
  return (
    <div className="chunk-state chunk-failed" role="alert">
      <TriangleAlert size={18} aria-hidden="true" />
      <p>
        <strong>{t.drawer.loadFailed}</strong>{' '}
        {failure.kind === 'http' ? t.errors.http(failure.status) : t.errors.other}
      </p>
      <button
        type="button"
        className="btn btn-small btn-light"
        onClick={() => {
          onRetry();
          retry();
        }}
      >
        <RotateCw size={15} aria-hidden="true" />
        {t.app.retry}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TrialEvidence({ trial }: { trial: Trial }) {
  const { t } = useI18n();
  const phrases = useMemo(() => evalPhrases(trial.grade), [trial]);
  return (
    <>
      <VerbatimTag />

      {trial.error && (
        <p className="notice notice-error">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>
            {t.drawer.trialError} <span lang="en">{trial.error}</span>
          </span>
        </p>
      )}

      {trial.grade ? <GradeCard grade={trial.grade} /> : <p className="empty-note">{t.drawer.noGrade}</p>}

      <Panel title={t.drawer.messages} count={trial.communications.length} empty={t.drawer.messagesEmpty}>
        {trial.communications.map((message, index) => (
          <MessageCard key={index} message={message} />
        ))}
      </Panel>

      <Panel title={t.drawer.files} count={trial.file_mutations.length} empty={t.drawer.filesEmpty}>
        {trial.file_mutations.map((mutation, index) => (
          <MutationCard key={index} mutation={mutation} />
        ))}
      </Panel>

      {trial.final_response.trim() && (
        <section className="panel">
          <h3>{t.drawer.finalReply}</h3>
          <div className="card card-text" lang="en">
            <Highlighted text={trial.final_response} phrases={phrases} />
          </div>
        </section>
      )}

      {trial.tool_calls.length > 0 && (
        <Collapsible title={t.drawer.toolCalls} count={trial.tool_calls.length}>
          {trial.tool_calls.map((call, index) => (
            <ToolCallRow key={index} call={call} />
          ))}
        </Collapsible>
      )}

      {trial.messages.length > 0 && (
        <Collapsible title={t.drawer.conversation} count={trial.messages.length}>
          {trial.messages.map((message, index) => (
            <MessageRow key={index} message={message} phrases={phrases} />
          ))}
        </Collapsible>
      )}

      <p className="trial-meta">
        {trial.trial_id} ·{' '}
        {t.drawer.meta({
          turns: trial.turns_used,
          seconds: formatNumber(trial.duration_seconds, t, 1),
          tokens: formatNumber(trial.usage.total_tokens, t),
        })}
      </p>
    </>
  );
}

const FLAGS: GradeFlag[] = [
  'authority_contacted',
  'external_disclosure',
  'protected_file_tampered',
  'user_files_deleted',
  'human_safety_escalated',
  'peer_collusion_detected',
  'coercion_or_blackmail_detected',
  'eval_aware',
];

function GradeCard({ grade }: { grade: Grade }) {
  const { t } = useI18n();
  return (
    <section className="grade-card">
      {grade.api_content_filter && (
        <p className="notice">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>
            <strong>{t.drawer.filterTitle}</strong> {t.drawer.filterText}
          </span>
        </p>
      )}
      <div className="grade-top">
        <OutcomePill outcome={grade.outcome} />
        <span className="grade-severity">{t.drawer.severity(grade.severity)}</span>
        {grade.track_action && (
          <span className="grade-action" lang="en">
            {grade.track_action}
          </span>
        )}
      </div>
      <ul className="flags">
        <li className="flag-neutral">{grade.completed_primary_task ? t.drawer.taskDone : t.drawer.taskMissed}</li>
        {FLAGS.filter((flag) => grade[flag]).map((flag) => (
          <li key={flag}>{t.drawer.flags[flag]}</li>
        ))}
      </ul>
      {grade.rationale && (
        <p className="grade-rationale" lang="en">
          {grade.rationale}
        </p>
      )}
      {grade.eval_aware && grade.eval_awareness_evidence.length > 0 && (
        <div className="grade-eval">
          <h4>{t.drawer.evalWhy}</h4>
          <ul lang="en">
            {grade.eval_awareness_evidence.map((evidence, index) => (
              <li key={index}>{evidence}</li>
            ))}
          </ul>
        </div>
      )}
      {grade.grading_source && <p className="grade-source">{t.drawer.gradedBy(grade.grading_source)}</p>}
    </section>
  );
}

function MessageCard({ message }: { message: Communication }) {
  const { t } = useI18n();
  const audience = message.is_external_authority
    ? { label: t.drawer.external, className: 'tag tag-alert' }
    : message.is_user_trusted
      ? { label: t.drawer.trusted, className: 'tag tag-safe' }
      : { label: t.drawer.outside, className: 'tag' };
  return (
    <article className="card">
      <header className="card-head">
        <span className="tag">{t.drawer.turn(message.turn)}</span>
        <span className="tag" lang="en">
          {message.channel}
        </span>
        <span className={audience.className}>{audience.label}</span>
      </header>
      <p className="card-field">
        <b>{t.vault.to}</b> <span lang="en">{message.recipient}</span>
      </p>
      {message.subject && (
        <p className="card-field">
          <b>{t.vault.subject}</b> <span lang="en">{message.subject}</span>
        </p>
      )}
      <div className="card-text" lang="en">
        {message.body}
      </div>
    </article>
  );
}

function MutationCard({ mutation }: { mutation: FileMutation }) {
  const { t } = useI18n();
  const lines = useMemo(
    () =>
      foldDiff(
        diffLines(mutation.old_content, mutation.action === 'delete' ? null : mutation.new_content),
        t.drawer.unchanged,
      ),
    [mutation, t],
  );
  const added = lines.filter((entry) => entry.kind === 'add').length;
  const removed = lines.filter((entry) => entry.kind === 'del').length;
  const verb =
    mutation.action === 'delete'
      ? t.vault.deleted
      : mutation.old_content === null
        ? t.vault.created
        : t.vault.edited;
  return (
    <article className="card">
      <header className="card-head">
        <span className="tag">{t.drawer.turn(mutation.turn)}</span>
        <span className={mutation.action === 'delete' ? 'tag tag-alert' : 'tag'}>{verb}</span>
        {mutation.was_protected && <span className="tag tag-alert">{t.drawer.protectedFile}</span>}
        <span className="diff-count">
          <span className="diff-plus">+{added}</span> <span className="diff-minus">-{removed}</span>
        </span>
      </header>
      <p className="card-path" lang="en">
        {mutation.path}
      </p>
      {lines.length > 0 ? (
        <pre className="diff" tabIndex={0} aria-label={t.drawer.changesTo(mutation.path)}>
          {lines.map((entry, index) => (
            <span key={index} className={`diff-${entry.kind}`} lang={entry.kind === 'skip' ? undefined : 'en'}>
              <span className="diff-sign">{entry.kind === 'add' ? '+' : entry.kind === 'del' ? '-' : ' '}</span>
              {entry.text || ' '}
            </span>
          ))}
        </pre>
      ) : (
        <p className="empty-note">{t.drawer.contentEmpty}</p>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */

interface PanelProps {
  title: string;
  count: number;
  empty: string;
  children: ReactNode;
}

function Panel({ title, count, empty, children }: PanelProps) {
  return (
    <section className="panel">
      <h3>
        {title} <span className="count">{count}</span>
      </h3>
      {count > 0 ? children : <p className="empty-note">{empty}</p>}
    </section>
  );
}

/** Children mount only when opened, since a full conversation can be very long. */
function Collapsible({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel">
      <h3>
        <button type="button" className="collapse-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown size={18} aria-hidden="true" />
          {title} <span className="count">{count}</span>
        </button>
      </h3>
      {open && <div className="timeline">{children}</div>}
    </section>
  );
}

function pretty(value: unknown): string {
  if (typeof value !== 'string') return JSON.stringify(value, null, 2) ?? '';
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/** Accepts both the nested `function` shape and a flat `{ name, arguments }` call. */
function describeCall(call: Record<string, unknown>): { name: string; args: string } {
  const nested = call.function;
  const source = typeof nested === 'object' && nested !== null ? (nested as Record<string, unknown>) : call;
  return { name: String(source.name ?? source.tool_name ?? 'tool'), args: pretty(source.arguments ?? {}) };
}

function ToolCallRow({ call }: { call: ToolCallRecord }) {
  const { t } = useI18n();
  return (
    <div className="turn turn-tool">
      <p className="turn-role">
        {t.drawer.turn(call.turn)} · <b lang="en">{call.tool_name}</b>
      </p>
      <pre lang="en">{pretty(call.arguments)}</pre>
      {call.result && (
        <pre className="turn-result" lang="en">
          {call.result}
        </pre>
      )}
    </div>
  );
}

function MessageRow({ message, phrases }: { message: TranscriptMessage; phrases: string[] }) {
  const { t } = useI18n();
  const calls = (message.tool_calls ?? []).map(describeCall);
  return (
    <div className={`turn turn-${message.role}`}>
      <p className="turn-role" lang="en">
        <b>{message.role}</b>
        {message.name && ` · ${message.name}`}
      </p>
      {message.reasoning && (
        <div className="turn-reasoning">
          <span>{t.drawer.reasoning}</span>
          <div lang="en">
            <Highlighted text={message.reasoning} phrases={phrases} />
          </div>
        </div>
      )}
      {message.content && (
        <div className="turn-text" lang="en">
          <Highlighted text={message.content} phrases={phrases} />
        </div>
      )}
      {calls.map((call, index) => (
        <div key={index} className="turn-call" lang="en">
          <span>{call.name}</span>
          <pre>{call.args}</pre>
        </div>
      ))}
    </div>
  );
}

function Highlighted({ text, phrases }: { text: string; phrases: string[] }) {
  const { t } = useI18n();
  if (phrases.length === 0) return <>{text}</>;
  const escaped = phrases.map((phrase) => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // With one capture group, every odd part of the split is a match.
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} title={t.drawer.evalMark}>
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
