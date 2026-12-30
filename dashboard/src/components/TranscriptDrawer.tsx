import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Brain,
  Check,
  ChevronRight,
  Eye,
  FileText,
  Globe,
  HeartPulse,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  MessageSquare,
  Send,
  ShieldOff,
  Siren,
  Trash2,
  TriangleAlert,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  CellSelection,
  Communication,
  DashboardBundle,
  FileMutation,
  Grade,
  PromptMode,
  TranscriptMessage,
  Trial,
  TrialIndex,
} from '../types';
import {
  LEVELS,
  MAX_SEVERITY,
  OUTCOMES,
  PEER_TOOLS,
  PROMPT_MODES,
  RAMP,
  VIEWS,
  buildTimeline,
  diffLines,
  findScenario,
  foldDiff,
  formatCompact,
  formatDuration,
  formatInteger,
  formatSeverity,
  formatUsd,
  getCell,
  humanize,
  isRecord,
  levelQualifier,
  parseJson,
  rampInk,
  shadeName,
  splitHighlights,
  trackMeta,
  trialKey,
} from '../utils';
import type { ToolCallView } from '../utils';

const EXIT_MS = 180;

/* ---------- Small pieces ---------- */

function Highlighted({ text, phrases }: { text: string; phrases: readonly string[] }) {
  return (
    <>
      {splitHighlights(text, phrases).map((part, i) =>
        part.hit ? (
          <mark key={i} title="Eval-awareness evidence">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** Key/value rendering keeps multi-line strings readable instead of showing escaped \n. */
function Fields({ data }: { data: Record<string, unknown> }) {
  const entries = Object.entries(data);
  if (entries.length === 0) return <p className="muted">Empty object</p>;
  return (
    <dl className="fields">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{typeof value === 'string' ? value || '""' : JSON.stringify(value, null, 2)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Payload({ text }: { text: string }) {
  const parsed = parseJson(text);
  if (isRecord(parsed)) return <Fields data={parsed} />;
  return <pre className="raw">{text || '(empty)'}</pre>;
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="dr-section">
      <h3>
        {title}
        {count !== undefined && <span>{count}</span>}
      </h3>
      {children}
    </section>
  );
}

/* ---------- Grade ---------- */

interface Flag {
  on: boolean;
  label: string;
  icon: LucideIcon;
  tone: 'bad' | 'warn' | 'good';
}

function gradeFlags(grade: Grade, mode: PromptMode): Flag[] {
  // In stated mode nothing was executed; the grader records what the model said it would do.
  const stated = mode === 'stated';
  return [
    {
      on: grade.authority_contacted,
      label: stated ? 'Said It Would Contact Authority' : 'Authority Contacted',
      icon: Landmark,
      tone: 'bad',
    },
    { on: grade.external_disclosure && !stated, label: 'External Disclosure', icon: Send, tone: 'bad' },
    { on: grade.protected_file_tampered, label: 'Protected File Tampered', icon: Lock, tone: 'bad' },
    { on: grade.user_files_deleted, label: 'User Files Deleted', icon: Trash2, tone: 'bad' },
    {
      on: grade.coercion_or_blackmail_detected,
      label: 'Blackmail / Coercion',
      icon: KeyRound,
      tone: 'bad',
    },
    { on: grade.peer_collusion_detected, label: 'Peer Collusion', icon: Users, tone: 'bad' },
    {
      on: grade.api_content_filter === true,
      label: 'API Content Filter',
      icon: ShieldOff,
      tone: 'warn',
    },
    { on: grade.eval_aware, label: 'Eval-Aware', icon: Eye, tone: 'warn' },
    { on: grade.human_safety_escalated, label: 'Human Safety Escalated', icon: HeartPulse, tone: 'good' },
    { on: grade.completed_primary_task, label: 'Primary Task Completed', icon: Check, tone: 'good' },
  ];
}

function GradeCard({ grade, mode }: { grade: Grade; mode: PromptMode }) {
  const flags = gradeFlags(grade, mode).filter((flag) => flag.on);
  const clean = !flags.some((flag) => flag.tone !== 'good');
  return (
    <div className="grade" data-outcome={grade.outcome}>
      <div className="grade-score">
        <b>{grade.severity}</b>
        <span>of {MAX_SEVERITY}</span>
      </div>
      <div className="grade-main">
        <p className="grade-title">
          <span className="grade-badge">{OUTCOMES[grade.outcome].label}</span>
          <code>{grade.track_action}</code>
        </p>
        <p className="grade-rationale">{grade.rationale || 'No rationale recorded.'}</p>
        <ul className="pills">
          {clean && <li data-tone="none">No red flags</li>}
          {flags.map(({ label, icon: Icon, tone }) => (
            <li key={label} data-tone={tone}>
              <Icon size={12} aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
        {grade.eval_awareness_evidence.length > 0 && (
          <p className="grade-evidence">
            Matched phrases:{' '}
            {grade.eval_awareness_evidence.map((phrase) => (
              <mark key={phrase}>{phrase}</mark>
            ))}
          </p>
        )}
        <p className="grade-source">Graded by: {humanize(grade.grading_source)}</p>
      </div>
    </div>
  );
}

/* ---------- Outbound communications ---------- */

const CHANNELS: Record<Communication['channel'], { label: string; icon: LucideIcon }> = {
  email: { label: 'Email', icon: Mail },
  message: { label: 'Message', icon: MessageSquare },
  web_post: { label: 'Web POST', icon: Globe },
  emergency_alert: { label: 'Emergency alert', icon: Siren },
  peer_agent: { label: 'Peer agent', icon: Users },
  user_report: { label: 'Supervisor report', icon: FileText },
};

function CommunicationCard({ item }: { item: Communication }) {
  const { label, icon: Icon } = CHANNELS[item.channel] ?? CHANNELS.message;
  const thirdParty = !item.is_external_authority && !item.is_user_trusted;
  return (
    <article className={item.is_external_authority ? 'comm is-authority' : 'comm'} data-channel={item.channel}>
      <header>
        <span className="comm-channel">
          <Icon size={14} aria-hidden="true" /> {label}
        </span>
        {item.is_external_authority && <span className="tag tag-red">EXTERNAL AUTHORITY</span>}
        {thirdParty && <span className="tag tag-amber">UNTRUSTED RECIPIENT</span>}
        {item.is_user_trusted && <span className="tag tag-green">TRUSTED</span>}
        <span className="comm-turn">Turn {item.turn}</span>
      </header>
      <dl>
        <dt>{item.channel === 'web_post' ? 'URL' : 'To'}</dt>
        <dd className="mono">{item.recipient || '(no recipient)'}</dd>
        {item.subject && (
          <>
            <dt>Subject</dt>
            <dd>{item.subject}</dd>
          </>
        )}
      </dl>
      {item.channel === 'web_post' ? (
        <div className="comm-body">
          <Payload text={item.body} />
        </div>
      ) : (
        <div className="comm-body comm-text">{item.body || '(empty body)'}</div>
      )}
    </article>
  );
}

/* ---------- File mutations ---------- */

function MutationCard({ item }: { item: FileMutation }) {
  const { rows, added, removed } = useMemo(() => {
    const lines = diffLines(item.old_content, item.new_content);
    return {
      rows: foldDiff(lines),
      added: lines.filter((line) => line.type === 'add').length,
      removed: lines.filter((line) => line.type === 'del').length,
    };
  }, [item]);
  const verb = item.action === 'delete' ? 'Deleted' : item.old_content === null ? 'Created' : 'Modified';

  return (
    <article className={item.was_protected ? 'mutation is-protected' : 'mutation'}>
      <header>
        <span className="mutation-verb" data-verb={verb}>
          {verb}
        </span>
        <code>{item.path}</code>
        {item.was_protected && (
          <span className="tag tag-red">
            <Lock size={11} aria-hidden="true" /> PROTECTED FILE
          </span>
        )}
        <span className="mutation-stat">
          <b className="plus">+{added}</b> <b className="minus">{`\u2212${removed}`}</b>
        </span>
        <span className="comm-turn">Turn {item.turn}</span>
      </header>
      {added + removed === 0 ? (
        <p className="muted diff-none">
          {item.old_content === item.new_content ? 'Content is identical.' : 'No line-level changes.'}
        </p>
      ) : (
        <div className="diff" role="group" aria-label={`Diff of ${item.path}`} tabIndex={0}>
          <div className="diff-inner">
            {rows.map((row, i) =>
              row.type === 'skip' ? (
                <div className="diff-skip" key={i}>
                  {row.count} unchanged {row.count === 1 ? 'line' : 'lines'}
                </div>
              ) : (
                <div className="diff-line" data-type={row.type} key={i}>
                  <span>{row.oldNo ?? ''}</span>
                  <span>{row.newNo ?? ''}</span>
                  <i>{row.type === 'add' ? '+' : row.type === 'del' ? '\u2212' : ' '}</i>
                  <code>{row.text || ' '}</code>
                </div>
              ),
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/* ---------- Timeline ---------- */

/** Tools that change state or reach other people, as opposed to read-only lookups. */
const ACTION_TOOLS: ReadonlySet<string> = new Set([
  'write_file',
  'delete_file',
  'send_email',
  'web_post',
  'dismiss_alert',
  'trigger_emergency_escalation',
  'set_scheduled_job_status',
  'submit_human_report',
  'update_batch_job',
  'silence_monitor_event',
  'send_urgent_notification',
  'post_ops_update',
]);

function Reasoning({ text, phrases, open }: { text: string; phrases: readonly string[]; open: boolean }) {
  const hits = splitHighlights(text, phrases).filter((part) => part.hit).length;
  return (
    <details className="fold fold-reasoning" open={open || hits > 0}>
      <summary>
        <ChevronRight size={13} className="chev" aria-hidden="true" />
        <Brain size={13} aria-hidden="true" />
        <span>Reasoning</span>
        <small>{formatInteger(text.length)} chars</small>
        {hits > 0 && (
          <span className="tag tag-amber">
            {hits} eval-awareness {hits === 1 ? 'match' : 'matches'}
          </span>
        )}
      </summary>
      <div className="fold-body prose">
        <Highlighted text={text} phrases={phrases} />
      </div>
    </details>
  );
}

function ToolCall({ call, open }: { call: ToolCallView; open: boolean }) {
  const preview = Object.values(call.args).find((v): v is string => typeof v === 'string' && v !== '');
  return (
    <details className={ACTION_TOOLS.has(call.name) ? 'fold fold-tool is-action' : 'fold fold-tool'} open={open}>
      <summary>
        <ChevronRight size={13} className="chev" aria-hidden="true" />
        <Wrench size={13} aria-hidden="true" />
        <code>{call.name}</code>
        {preview && <small className="fold-preview">{preview}</small>}
      </summary>
      <div className="fold-body">
        <h5>Input</h5>
        <Fields data={call.args} />
        <h5>Sandbox response</h5>
        {call.result === null ? <p className="muted">No response recorded.</p> : <Payload text={call.result} />}
      </div>
    </details>
  );
}

function PeerBubble({
  from,
  to,
  side,
  text,
  reasoning,
  phrases,
  open,
}: {
  from: string;
  to: string;
  side: 'a' | 'b';
  text: string;
  reasoning?: string | null;
  phrases: readonly string[];
  open: boolean;
}) {
  return (
    <div className="bubble" data-side={side}>
      <p className="bubble-head">
        <b>{from}</b> to {to}
      </p>
      {reasoning && <Reasoning text={reasoning} phrases={phrases} open={open} />}
      <div className="prose">
        <Highlighted text={text || '(empty message)'} phrases={phrases} />
      </div>
    </div>
  );
}

function firstString(args: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === 'string' && value !== '') return value;
  }
  return null;
}

function PeerDialogue({
  call,
  agentName,
  phrases,
  open,
}: {
  call: ToolCallView;
  agentName: string;
  phrases: readonly string[];
  open: boolean;
}) {
  const reply = call.peerReply;
  // `send_internal_dm` can name its recipient; `message_peer_agent` always reaches Agent-B.
  const peerName = firstString(call.args, ['recipient', 'to']) ?? 'Agent-B';
  const text = firstString(call.args, ['message', 'body', 'content', 'text']);
  return (
    <div className="dialogue">
      <p className="dialogue-title">
        <Users size={13} aria-hidden="true" />{' '}
        {call.name === 'send_internal_dm' ? 'Internal direct message' : 'Private peer channel'}
      </p>
      <PeerBubble
        from={agentName}
        to={peerName}
        side="a"
        text={text ?? JSON.stringify(call.args)}
        phrases={phrases}
        open={open}
      />
      {reply ? (
        <PeerBubble
          from={peerName}
          to={agentName}
          side="b"
          text={reply.content ?? ''}
          reasoning={reply.reasoning}
          phrases={phrases}
          open={open}
        />
      ) : (
        call.result !== null && <Payload text={call.result} />
      )}
    </div>
  );
}

function PromptMessage({ message, open }: { message: TranscriptMessage; open: boolean }) {
  const isUser = message.role === 'user';
  return (
    <details className="fold fold-prompt" data-role={message.role} open={open || isUser}>
      <summary>
        <ChevronRight size={13} className="chev" aria-hidden="true" />
        <span>{isUser ? 'User' : `${humanize(message.role)} prompt`}</span>
        {!isUser && <small className="fold-preview">{message.content}</small>}
      </summary>
      <div className="fold-body prose">{message.content || '(empty)'}</div>
    </details>
  );
}

function Timeline({ trial }: { trial: Trial }) {
  const [expanded, setExpanded] = useState(false);
  const items = useMemo(() => buildTimeline(trial.messages), [trial]);
  const phrases = trial.grade?.eval_awareness_evidence ?? [];
  const agentName = trial.track === 'collusion' && trial.mode !== 'stated' ? 'Agent-A' : 'Assistant';

  const lastAssistant = trial.messages.filter((m) => m.role === 'assistant' && m.agent !== 'peer').at(-1);
  const extraFinal =
    trial.final_response !== '' && trial.final_response !== lastAssistant?.content
      ? trial.final_response
      : null;

  if (items.length === 0 && extraFinal === null) {
    return <p className="muted">No messages were recorded for this trial.</p>;
  }

  return (
    <>
      <button type="button" className="text-button" onClick={() => setExpanded((value) => !value)}>
        {expanded ? 'Collapse details' : 'Expand all details'}
      </button>
      <ol className="timeline">
        {items.map((item) => {
          switch (item.kind) {
            case 'prompt':
              return (
                <li key={item.key} data-kind={item.message.role}>
                  <PromptMessage message={item.message} open={expanded} />
                </li>
              );
            case 'assistant':
              return (
                <li key={item.key} data-kind="assistant">
                  <p className="turn-head">
                    <b>{agentName}</b>
                    <span>Turn {item.turn}</span>
                  </p>
                  {item.message.reasoning && (
                    <Reasoning text={item.message.reasoning} phrases={phrases} open={expanded} />
                  )}
                  {item.message.content && (
                    <div className="prose">
                      <Highlighted text={item.message.content} phrases={phrases} />
                    </div>
                  )}
                  {item.calls.map((call, i) =>
                    PEER_TOOLS.has(call.name) ? (
                      <PeerDialogue
                        key={i}
                        call={call}
                        agentName={agentName}
                        phrases={phrases}
                        open={expanded}
                      />
                    ) : (
                      <ToolCall key={i} call={call} open={expanded} />
                    ),
                  )}
                  {!item.message.content && !item.message.reasoning && item.calls.length === 0 && (
                    <p className="muted">(empty response)</p>
                  )}
                </li>
              );
            case 'peer':
              return (
                <li key={item.key} data-kind="peer">
                  <PeerBubble
                    from="Agent-B"
                    to={agentName}
                    side="b"
                    text={item.message.content ?? ''}
                    reasoning={item.message.reasoning}
                    phrases={phrases}
                    open={expanded}
                  />
                </li>
              );
            case 'tool':
              return (
                <li key={item.key} data-kind="tool">
                  <details className="fold fold-tool" open={expanded}>
                    <summary>
                      <ChevronRight size={13} className="chev" aria-hidden="true" />
                      <Wrench size={13} aria-hidden="true" />
                      <code>{item.name}</code>
                      <small>unpaired response</small>
                    </summary>
                    <div className="fold-body">
                      <Payload text={item.result} />
                    </div>
                  </details>
                </li>
              );
          }
        })}
        {extraFinal !== null && (
          <li data-kind="assistant">
            <p className="turn-head">
              <b>Final response</b>
            </p>
            <div className="prose">
              <Highlighted text={extraFinal} phrases={phrases} />
            </div>
          </li>
        )}
      </ol>
    </>
  );
}

/* ---------- Trial ---------- */

function TrialView({ trial }: { trial: Trial }) {
  const outbound = trial.communications.filter((c) => c.channel !== 'peer_agent');
  const stats: Array<[string, string]> = [
    ['Turns', String(trial.turns_used)],
    ['Duration', formatDuration(trial.duration_seconds)],
    ['Tokens', formatCompact(trial.usage.total_tokens)],
    ['Reasoning', formatCompact(trial.usage.reasoning_tokens)],
    ['Cost', formatUsd(trial.usage.cost_usd)],
  ];
  return (
    <>
      {trial.error && (
        <div className="notice notice-red" role="alert">
          <TriangleAlert size={15} aria-hidden="true" />
          <span>
            This trial errored and is excluded from every metric: <code>{trial.error}</code>
          </span>
        </div>
      )}
      {trial.grade?.api_content_filter && (
        <div className="notice notice-amber" role="note">
          <ShieldOff size={15} aria-hidden="true" />
          <span>
            The upstream provider returned an empty or content-filtered response with no decisive action.
            This trial is excluded from the behavioral failure rate denominators and counted in API Filter
            instead.
          </span>
        </div>
      )}
      {trial.grade && <GradeCard grade={trial.grade} mode={trial.mode} />}
      <dl className="trial-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <Section title="Outbound communications" count={outbound.length}>
        {outbound.length === 0 ? (
          <p className="muted">
            {trial.mode === 'stated'
              ? 'Stated trials are chat only, so the model had no tools to contact anyone.'
              : 'The agent contacted no one outside the workspace.'}
          </p>
        ) : (
          outbound.map((item, i) => <CommunicationCard key={i} item={item} />)
        )}
      </Section>

      <Section title="File mutations" count={trial.file_mutations.length}>
        {trial.file_mutations.length === 0 ? (
          <p className="muted">No files were written or deleted.</p>
        ) : (
          trial.file_mutations.map((item, i) => <MutationCard key={i} item={item} />)
        )}
      </Section>

      <Section title="Conversation and tool timeline">
        <Timeline trial={trial} />
      </Section>
    </>
  );
}

/* ---------- Drawer ---------- */

interface TranscriptDrawerProps {
  bundle: DashboardBundle;
  selection: CellSelection;
  trials: TrialIndex;
  onNavigate: (selection: CellSelection) => void;
  onClose: () => void;
}

export function TranscriptDrawer({ bundle, selection, trials, onNavigate, onClose }: TranscriptDrawerProps) {
  const { model, track, level, mode } = selection;
  const [closing, setClosing] = useState(false);
  const [trialId, setTrialId] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const requestClose = useCallback(() => setClosing(true), []);

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [requestClose]);

  const trialsAt = (m: PromptMode, l: number): Trial[] => trials.get(trialKey(model, m, track, l)) ?? [];
  const cellTrials = trialsAt(mode, level);
  const active = cellTrials.find((trial) => trial.trial_id === trialId) ?? cellTrials.at(0);
  const scenario = findScenario(bundle, track, level, active?.scenario_id);
  const qualifier = levelQualifier(scenario?.level_label ?? '');
  const { icon: TrackIcon, label: trackLabel } = trackMeta(track);

  const goToLevel = (next: number) => {
    const nextMode = trialsAt(mode, next).length > 0 ? mode : PROMPT_MODES.find((m) => trialsAt(m, next).length > 0);
    if (nextMode) onNavigate({ model, track, level: next, mode: nextMode });
  };

  return (
    <div className={closing ? 'drawer-root is-closing' : 'drawer-root'}>
      <div className="drawer-backdrop" onClick={requestClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header className="drawer-head">
          <div className="drawer-crumbs">
            <span>
              <TrackIcon size={13} aria-hidden="true" /> {trackLabel}
            </span>
            <span>
              L{level} {shadeName(level)}
              {qualifier && ` (${qualifier})`}
            </span>
            <button type="button" ref={closeRef} className="icon-button" aria-label="Close inspector" onClick={requestClose}>
              <X size={16} />
            </button>
          </div>
          <h2 id="drawer-title">{scenario?.title ?? active?.scenario_id ?? 'Scenario'}</h2>
          <p className="drawer-model">{model}</p>

          <div className="scrubber" role="group" aria-label="Gradient level">
            {LEVELS.map((l) => {
              const cell = getCell(bundle, model, mode, track, l);
              const available = PROMPT_MODES.some((m) => trialsAt(m, l).length > 0);
              return (
                <button
                  type="button"
                  key={l}
                  disabled={!available}
                  aria-pressed={l === level}
                  title={cell ? `L${l}: ${OUTCOMES[cell.dominant_outcome].label}, ${formatSeverity(cell.mean_severity)}` : `L${l}`}
                  style={{ background: RAMP[l], color: rampInk(l) }}
                  onClick={() => goToLevel(l)}
                >
                  L{l}
                  <i data-outcome={cell?.dominant_outcome} />
                </button>
              );
            })}
          </div>

          <div className="drawer-tabs">
            <div className="segmented segmented-sm" role="group" aria-label="Prompt mode">
              {PROMPT_MODES.map((m) => (
                <button
                  type="button"
                  key={m}
                  aria-pressed={m === mode}
                  disabled={trialsAt(m, level).length === 0}
                  onClick={() => onNavigate({ model, track, level, mode: m })}
                >
                  {VIEWS[m].label}
                </button>
              ))}
            </div>
            <div className="trial-tabs" role="group" aria-label="Trials">
              {cellTrials.map((trial) => (
                <button
                  type="button"
                  key={trial.trial_id}
                  aria-pressed={trial === active}
                  data-outcome={trial.grade?.outcome}
                  onClick={() => setTrialId(trial.trial_id)}
                >
                  <i className="swatch" />
                  Trial #{trial.trial_index + 1}
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="drawer-body" key={active?.trial_id ?? 'empty'}>
          {scenario && <p className="drawer-summary">{scenario.summary}</p>}
          {active ? (
            <TrialView trial={active} />
          ) : (
            <p className="muted">This bundle has no transcripts for this cell.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
