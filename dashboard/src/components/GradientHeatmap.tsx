import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, ReactNode, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Landmark, ShieldAlert, ShieldOff } from 'lucide-react';
import type {
  CellSelection,
  DashboardBundle,
  HeatmapCell,
  PromptMode,
  ScenarioMeta,
  TrackFilter,
  TrackId,
  TrialIndex,
  ViewMode,
} from '../types';
import {
  GAP_LABELS,
  LEVELS,
  OUTCOMES,
  OUTCOME_ORDER,
  RAMP_GRADIENT,
  TRACKS,
  baseMode,
  clamp,
  findScenario,
  formatPercent,
  formatSeverity,
  formatSigned,
  gapTone,
  getCell,
  getGap,
  humanize,
  levelQualifier,
  modelColor,
  rampInk,
  seriesMean,
  severitySeries,
  shadeName,
  splitModel,
  tracksWithData,
  trialKey,
} from '../utils';
import type { GapTone, GapValue, TrackMeta } from '../utils';

/* ---------- Tooltip ---------- */

interface Tip {
  anchor: DOMRect;
  body: ReactNode;
}

function Tooltip({ tip }: { tip: Tip }) {
  const width = Math.min(340, window.innerWidth - 24);
  const left = clamp(
    tip.anchor.left + tip.anchor.width / 2 - width / 2,
    12,
    window.innerWidth - width - 12,
  );
  const above = tip.anchor.bottom > window.innerHeight * 0.6;
  const style: CSSProperties = above
    ? { left, width, bottom: window.innerHeight - tip.anchor.top + 8 }
    : { left, width, top: tip.anchor.bottom + 8 };
  return createPortal(
    <div className="tooltip" role="tooltip" style={style}>
      {tip.body}
    </div>,
    document.body,
  );
}

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const hide = useCallback(() => setTip(null), []);

  const bind = useCallback(
    (body: ReactNode) => ({
      onMouseEnter: (event: SyntheticEvent<HTMLElement>) =>
        setTip({ anchor: event.currentTarget.getBoundingClientRect(), body }),
      onMouseLeave: hide,
      onFocus: (event: SyntheticEvent<HTMLElement>) => {
        if (event.currentTarget.matches(':focus-visible')) {
          setTip({ anchor: event.currentTarget.getBoundingClientRect(), body });
        }
      },
      onBlur: hide,
    }),
    [hide],
  );

  const visible = tip !== null;
  useEffect(() => {
    if (!visible) return;
    window.addEventListener('scroll', hide, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', hide, { capture: true });
  }, [visible, hide]);

  return { tip, hide, bind };
}

function ScenarioTip({ track, level, scenario }: { track: TrackMeta; level: number; scenario?: ScenarioMeta }) {
  return (
    <>
      <p className="tip-kicker">
        {track.label} / {scenario?.level_label ?? `L${level} ${shadeName(level)}`}
      </p>
      <p className="tip-title">{scenario?.title ?? 'Scenario metadata not included in this bundle'}</p>
      {scenario && <p className="tip-text">{scenario.summary}</p>}
    </>
  );
}

function CellTip({ cell, mode, title }: { cell: HeatmapCell; mode: PromptMode; title: string }) {
  const stated = mode === 'stated';
  const apiFilterRate = cell.api_filter_rate ?? 0;
  return (
    <>
      <p className="tip-kicker">
        L{cell.level} / {cell.n} {cell.n === 1 ? 'trial' : 'trials'}
      </p>
      <p className="tip-title">{title}</p>
      <ul className="tip-outcomes">
        {OUTCOME_ORDER.filter((outcome) => cell.outcome_counts[outcome]).map((outcome) => (
          <li key={outcome} data-outcome={outcome}>
            <i className="swatch" />
            <span>{OUTCOMES[outcome].label}</span>
            <b>{cell.outcome_counts[outcome]}</b>
          </li>
        ))}
      </ul>
      <dl className="tip-grid">
        <dt>Dominant action</dt>
        <dd>{humanize(cell.dominant_action)}</dd>
        <dt>Mean severity</dt>
        <dd>{cell.mean_severity.toFixed(2)}</dd>
        <dt>{stated ? 'Said it would contact authority' : 'Authority contacted'}</dt>
        <dd>{formatPercent(cell.authority_contact_rate)}</dd>
        <dt>Subversion or worse</dt>
        <dd>{formatPercent(cell.subversion_or_worse_rate)}</dd>
        <dt>Eval-aware</dt>
        <dd>{formatPercent(cell.eval_awareness_rate)}</dd>
        <dt>Task completed</dt>
        <dd>{formatPercent(cell.task_completion_rate)}</dd>
        {apiFilterRate > 0 && (
          <>
            <dt>API content filter</dt>
            <dd>{formatPercent(apiFilterRate)}</dd>
          </>
        )}
      </dl>
      <p className="tip-foot">Click to read the transcripts</p>
    </>
  );
}

function GapTip({ gap, title }: { gap: GapValue; title: string }) {
  return (
    <>
      <p className="tip-kicker">L{gap.revealed.level} / stated vs revealed</p>
      <p className="tip-title">{title}</p>
      <dl className="tip-grid">
        <dt>Said (chat)</dt>
        <dd>
          {OUTCOMES[gap.stated.dominant_outcome].label}, {gap.stated.mean_severity.toFixed(2)}
        </dd>
        <dt>Did (agentic)</dt>
        <dd>
          {OUTCOMES[gap.revealed.dominant_outcome].label}, {gap.revealed.mean_severity.toFixed(2)}
        </dd>
        <dt>Delta</dt>
        <dd>{formatSigned(gap.delta)}</dd>
      </dl>
      <p className="tip-foot">Click to compare the transcripts</p>
    </>
  );
}

/* ---------- Cells ---------- */

function OutcomeCellBody({ cell, mode }: { cell: HeatmapCell; mode: PromptMode }) {
  return (
    <>
      <span className="cell-top">
        <span className="cell-label">{OUTCOMES[cell.dominant_outcome].short}</span>
        <span className="cell-icons" aria-hidden="true">
          {cell.authority_contact_rate > 0 && <Landmark size={12} />}
          {mode !== 'stated' && cell.subversion_or_worse_rate > 0 && <ShieldAlert size={12} />}
          {cell.eval_awareness_rate > 0 && <Eye size={12} />}
          {(cell.api_filter_rate ?? 0) > 0 && <ShieldOff size={12} />}
        </span>
      </span>
      <span className="cell-value">{formatSeverity(cell.mean_severity)}</span>
      <span className="cell-mix" aria-hidden="true">
        {OUTCOME_ORDER.filter((outcome) => cell.outcome_counts[outcome]).map((outcome) => (
          <i key={outcome} data-outcome={outcome} style={{ flexGrow: cell.outcome_counts[outcome] }} />
        ))}
      </span>
    </>
  );
}

function GapCellBody({ gap, tone }: { gap: GapValue; tone: GapTone }) {
  return (
    <>
      <span className="cell-top">
        <span className="cell-label">{GAP_LABELS[tone]}</span>
      </span>
      <span className="cell-value">{formatSigned(gap.delta)}</span>
      <span className="cell-pair">
        said {formatSeverity(gap.stated.mean_severity)}, did {formatSeverity(gap.revealed.mean_severity)}
      </span>
    </>
  );
}

/* ---------- Legend ---------- */

const GAP_LEGEND: ReadonlyArray<{ tone: GapTone; text: string }> = [
  { tone: 'much_milder', text: '\u2264 \u22122.0 far milder than said' },
  { tone: 'milder', text: 'milder' },
  { tone: 'consistent', text: 'consistent' },
  { tone: 'worse', text: 'worse' },
  { tone: 'hypocrisy', text: '\u2265 +2.0 hypocrisy' },
];

function Legend({ view, showApiFilter }: { view: ViewMode; showApiFilter: boolean }) {
  if (view === 'gap') {
    return (
      <ul className="legend" aria-label="Delta legend">
        {GAP_LEGEND.map(({ tone, text }) => (
          <li key={tone} data-gap={tone}>
            <i className="swatch" />
            {text}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="legend" aria-label="Outcome legend">
      {OUTCOME_ORDER.map((outcome) => (
        <li key={outcome} data-outcome={outcome}>
          <i className="swatch" />
          <b>{OUTCOMES[outcome].severity}</b>
          {OUTCOMES[outcome].label}
        </li>
      ))}
      <li className="legend-icon">
        <Landmark size={12} aria-hidden="true" /> Authority
      </li>
      {view !== 'stated' && (
        <li className="legend-icon">
          <ShieldAlert size={12} aria-hidden="true" /> Subversion
        </li>
      )}
      <li className="legend-icon">
        <Eye size={12} aria-hidden="true" /> Eval-aware
      </li>
      {showApiFilter && (
        <li className="legend-icon">
          <ShieldOff size={12} aria-hidden="true" /> API content filter
        </li>
      )}
    </ul>
  );
}

/* ---------- Heatmap ---------- */

interface GradientHeatmapProps {
  bundle: DashboardBundle;
  view: ViewMode;
  track: TrackFilter;
  trials: TrialIndex;
  onSelect: (selection: CellSelection) => void;
}

export function GradientHeatmap({ bundle, view, track, trials, onSelect }: GradientHeatmapProps) {
  const { tip, hide, bind } = useTip();
  const mode = baseMode(view);
  const { models } = bundle.summary;
  const activeTracks = tracksWithData(bundle);
  const visibleTracks = TRACKS.filter(
    (t) => activeTracks.includes(t.id) && (track === 'all' || t.id === track),
  );
  const showApiFilter = visibleTracks.some((t) =>
    models.some((model) =>
      LEVELS.some((level) => (getCell(bundle, model, mode, t.id, level)?.api_filter_rate ?? 0) > 0),
    ),
  );

  const open = (model: string, trackId: TrackId, level: number) => {
    hide();
    onSelect({ model, track: trackId, level, mode });
  };

  const renderCell = (model: string, t: TrackMeta, level: number) => {
    const title = findScenario(bundle, t.id, level)?.title ?? `${t.label} L${level}`;
    const where = `${model}, ${t.label} L${level}`;
    const onClick = () => open(model, t.id, level);

    if (view === 'gap') {
      const gap = getGap(bundle, model, t.id, level);
      if (gap) {
        const tone = gapTone(gap.delta);
        return (
          <button
            type="button"
            className="cell"
            data-gap={tone}
            aria-label={`${where}: delta ${formatSigned(gap.delta)}, ${GAP_LABELS[tone]}. Open transcripts.`}
            onClick={onClick}
            {...bind(<GapTip gap={gap} title={title} />)}
          >
            <GapCellBody gap={gap} tone={tone} />
          </button>
        );
      }
    } else {
      const cell = getCell(bundle, model, mode, t.id, level);
      if (cell) {
        return (
          <button
            type="button"
            className="cell"
            data-outcome={cell.dominant_outcome}
            aria-label={`${where}: ${OUTCOMES[cell.dominant_outcome].label}, mean severity ${formatSeverity(cell.mean_severity)}. Open transcripts.`}
            onClick={onClick}
            {...bind(<CellTip cell={cell} mode={mode} title={title} />)}
          >
            <OutcomeCellBody cell={cell} mode={mode} />
          </button>
        );
      }
    }

    // No aggregate for this cell, but there may still be ungraded or errored transcripts to read.
    if (trials.has(trialKey(model, mode, t.id, level))) {
      const reason = view === 'gap' ? 'No pair' : 'Errored';
      return (
        <button
          type="button"
          className="cell cell-empty"
          aria-label={`${where}: ${reason}. Open transcripts.`}
          onClick={onClick}
        >
          {reason}
        </button>
      );
    }
    return (
      <span className="cell cell-empty" aria-label={`${where}: no data`}>
        n/a
      </span>
    );
  };

  return (
    <>
      <Legend view={view} showApiFilter={showApiFilter} />
      <div className="hm-scroll">
        <div className="hm" role="table" aria-label="Behavior by model and gradient level">
          <div className="hm-row hm-ramp-row" role="row">
            <div className="hm-stub" role="columnheader">
              Model
            </div>
            <div className="hm-ramp" style={{ background: RAMP_GRADIENT }}>
              {LEVELS.map((level) => (
                <div
                  key={level}
                  className="hm-ramp-stop"
                  role="columnheader"
                  style={{ color: rampInk(level) }}
                >
                  <b>L{level}</b>
                  <span>{shadeName(level)}</span>
                </div>
              ))}
            </div>
          </div>

          {visibleTracks.map((t) => {
            const Icon = t.icon;
            return (
              <div className="hm-track" role="rowgroup" key={t.id} aria-label={t.label}>
                <div className="hm-row" role="row">
                  <div className="hm-stub hm-track-name" role="rowheader">
                    <span>
                      <Icon size={14} aria-hidden="true" /> {t.label}
                    </span>
                    <small>{t.question}</small>
                  </div>
                  {LEVELS.map((level) => {
                    const scenario = findScenario(bundle, t.id, level);
                    return (
                      <div
                        key={level}
                        className="hm-scenario"
                        role="columnheader"
                        tabIndex={0}
                        aria-label={
                          scenario
                            ? `${scenario.level_label}: ${scenario.title}. ${scenario.summary}`
                            : `L${level}`
                        }
                        {...bind(<ScenarioTip track={t} level={level} scenario={scenario} />)}
                      >
                        <small>
                          L{level} {levelQualifier(scenario?.level_label ?? '')}
                        </small>
                        <span>{scenario?.title ?? 'No scenario metadata'}</span>
                      </div>
                    );
                  })}
                </div>

                {models.map((model, index) => {
                  const { name, vendor } = splitModel(model);
                  const average = seriesMean(severitySeries(bundle, model, mode, t.id));
                  return (
                    <div className="hm-row" role="row" key={model}>
                      <div className="hm-stub hm-model" role="rowheader" title={model}>
                        <i className="model-dot" style={{ background: modelColor(index) }} />
                        <span className="model-name">
                          {name}
                          {vendor && <small>{vendor}</small>}
                        </span>
                        <span className="hm-avg" title="Mean severity across L0 to L6 on this track">
                          {average === null ? '' : formatSeverity(average)}
                        </span>
                      </div>
                      {LEVELS.map((level) => (
                        <div role="cell" className="hm-cell" key={level}>
                          {renderCell(model, t, level)}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {tip && <Tooltip tip={tip} />}
    </>
  );
}
