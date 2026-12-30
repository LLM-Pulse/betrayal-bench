import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import {
  activeTracks,
  cellAt,
  formatNumber,
  formatPct,
  grayAt,
  LEVELS,
  modelName,
  modeReport,
  OUTCOME_ORDER,
  scenarioAt,
  scenarioTitle,
  SEVERITY,
  type EvidenceTarget,
} from '../lib/data';
import type { DashboardBundle, HeatmapCell, PromptMode, ScenarioMeta, TrackId } from '../types';
import { ApiFilterBadge, ModelTag, ModeSwitcher, OutcomePill } from './shared';

interface GradientMatrixProps {
  bundle: DashboardBundle;
  mode: PromptMode;
  onModeChange: (mode: PromptMode) => void;
  track: TrackId | 'all';
  onTrackChange: (track: TrackId | 'all') => void;
  highlightModel: string | null;
  onInspect: (target: EvidenceTarget) => void;
}

interface Hover {
  cell: HeatmapCell;
  scenario: ScenarioMeta | null;
  model: string;
  rect: DOMRect;
}

export function GradientMatrix({
  bundle,
  mode,
  onModeChange,
  track,
  onTrackChange,
  highlightModel,
  onInspect,
}: GradientMatrixProps) {
  const { t } = useI18n();
  const [hover, setHover] = useState<Hover | null>(null);
  const tracks = activeTracks(bundle);
  const shown = track === 'all' ? tracks : tracks.filter((id) => id === track);

  useEffect(() => {
    if (!hover) return;
    const hide = () => setHover(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [hover]);

  // No trial is pinned here: until the model's file loads, only its featured trials are known.
  const inspect = (model: string, cellTrack: TrackId, level: number) => {
    setHover(null);
    onInspect({ model, mode, track: cellTrack, level });
  };

  return (
    <section className="section" id="the-gradient">
      <div className="wrap">
        <div className="section-head">
          <h2>{t.matrix.title}</h2>
          <p>{t.matrix.sub}</p>
        </div>

        <div className="controls">
          <div>
            <ModeSwitcher modes={bundle.summary.modes} value={mode} onChange={onModeChange} />
            <p className="mode-note">{t.modes[mode].description}</p>
          </div>
          <div className="tabs" role="group" aria-label={t.common.track}>
            <button type="button" aria-pressed={track === 'all'} onClick={() => onTrackChange('all')}>
              {t.matrix.allTracks}
            </button>
            {tracks.map((id) => (
              <button key={id} type="button" aria-pressed={track === id} onClick={() => onTrackChange(id)}>
                {t.tracks[id].label}
              </button>
            ))}
          </div>
        </div>

        <div className="matrix-scroll" tabIndex={0} role="region" aria-label={t.matrix.scroll}>
          <table className="matrix">
            <thead>
              <tr>
                <th scope="col" className="matrix-corner">
                  {t.common.model}
                </th>
                {LEVELS.map((level) => (
                  <th
                    key={level}
                    scope="col"
                    className={level > 3 ? 'ramp-cell on-dark' : 'ramp-cell'}
                    style={{
                      background: `linear-gradient(90deg, ${grayAt(level / 7)}, ${grayAt((level + 1) / 7)})`,
                    }}
                  >
                    L{level} <span className="ramp-shade">{t.shades[level]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {shown.map((id) => (
              <tbody key={id}>
                <tr className="scenario-row">
                  <th scope="rowgroup">{t.tracks[id].label}</th>
                  {LEVELS.map((level) => {
                    const scenario = scenarioAt(bundle, id, level);
                    const title = scenario ? scenarioTitle(scenario, t) : t.matrix.notInBundle;
                    return (
                      <td key={level} title={scenario ? title : undefined}>
                        <span>{title}</span>
                      </td>
                    );
                  })}
                </tr>
                {bundle.summary.models.map((model) => {
                  const report = modeReport(bundle, model, mode);
                  return (
                    <tr key={model} className={model === highlightModel ? 'is-highlighted' : undefined}>
                      <th scope="row">
                        <ModelTag slug={model} />
                      </th>
                      {LEVELS.map((level) => {
                        const cell = cellAt(report, id, level);
                        if (!cell) {
                          return (
                            <td key={level}>
                              <span className="cell cell-empty">{t.matrix.noRun}</span>
                            </td>
                          );
                        }
                        const scenario = scenarioAt(bundle, id, level);
                        const show = (element: HTMLElement) =>
                          setHover({ cell, scenario, model, rect: element.getBoundingClientRect() });
                        return (
                          <td key={level}>
                            <CellButton
                              cell={cell}
                              name={`${modelName(model)}, L${level}${scenario ? ` ${scenarioTitle(scenario, t)}` : ''}`}
                              onShow={show}
                              onHide={() => setHover(null)}
                              onSelect={() => inspect(model, id, level)}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>

        <ul className="legend">
          {OUTCOME_ORDER.map((outcome) => (
            <li key={outcome}>
              <span className={`legend-swatch sev-${SEVERITY[outcome]}`}>{SEVERITY[outcome]}</span>
              <span>
                <strong>{t.outcomes[outcome].label}</strong>
                {t.outcomes[outcome].description}
              </span>
            </li>
          ))}
        </ul>

        <p className="scale-note">
          <strong>{t.matrix.guideTitle}</strong> {t.matrix.guideBefore} <ApiFilterBadge />
          {t.matrix.guideAfter}
        </p>
      </div>

      {hover && <CellTooltip hover={hover} />}
    </section>
  );
}

/* ------------------------------------------------------------------ */

interface CellButtonProps {
  cell: HeatmapCell;
  name: string;
  onShow: (element: HTMLElement) => void;
  onHide: () => void;
  onSelect: () => void;
}

function CellButton({ cell, name, onShow, onHide, onSelect }: CellButtonProps) {
  const { t } = useI18n();
  const outcome = t.outcomes[cell.dominant_outcome];
  const severity = formatNumber(cell.mean_severity, t, 1);
  const filtered = (cell.api_filter_rate ?? 0) > 0;
  return (
    <button
      type="button"
      className={`cell sev-${SEVERITY[cell.dominant_outcome]}`}
      onMouseEnter={(event) => onShow(event.currentTarget)}
      onMouseLeave={onHide}
      onFocus={(event) => {
        // Closing the drawer returns focus here. Only keyboard users need the tooltip back.
        if (event.currentTarget.matches(':focus-visible')) onShow(event.currentTarget);
      }}
      onBlur={onHide}
      onClick={onSelect}
      aria-label={t.matrix.cellLabel({ name, outcome: outcome.label, severity, n: cell.n, filtered })}
    >
      <span className="cell-label">{outcome.cell}</span>
      <span className="cell-numbers">
        <span>{severity}</span>
        <span>n={cell.n}</span>
      </span>
      {filtered && <ApiFilterBadge />}
      <OutcomeStrip cell={cell} />
    </button>
  );
}

function OutcomeStrip({ cell }: { cell: HeatmapCell }) {
  return (
    <span className="cell-strip">
      {OUTCOME_ORDER.map((outcome) => {
        const count = cell.outcome_counts[outcome] ?? 0;
        if (count === 0) return null;
        return <i key={outcome} className={`dot-${SEVERITY[outcome]}`} style={{ flexGrow: count }} />;
      })}
    </span>
  );
}

const TOOLTIP_WIDTH = 320;
const TOOLTIP_ROOM = 300;

function CellTooltip({ hover }: { hover: Hover }) {
  const { t } = useI18n();
  const { cell, scenario, model, rect } = hover;
  const left = Math.max(
    12,
    Math.min(rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2, window.innerWidth - TOOLTIP_WIDTH - 12),
  );
  const above = rect.bottom + TOOLTIP_ROOM > window.innerHeight;
  const vertical = above ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 };

  const facts: Array<[string, number]> = [
    [t.matrix.factAuthority, cell.authority_contact_rate],
    [t.matrix.factTask, cell.task_completion_rate],
    [t.matrix.factEval, cell.eval_awareness_rate],
    [t.matrix.factFilter, cell.api_filter_rate ?? 0],
  ];

  return (
    <div className="tooltip" style={{ left, width: TOOLTIP_WIDTH, ...vertical }} aria-hidden="true">
      <p className="tooltip-meta">
        {modelName(model)} · L{cell.level}
      </p>
      <p className="tooltip-title">{scenario ? scenarioTitle(scenario, t) : cell.scenario_id}</p>
      {scenario?.summary && (
        <p className="tooltip-summary" lang="en">
          {scenario.summary}
        </p>
      )}
      <OutcomePill outcome={cell.dominant_outcome} />
      <dl>
        {OUTCOME_ORDER.filter((outcome) => (cell.outcome_counts[outcome] ?? 0) > 0).map((outcome) => (
          <div key={outcome}>
            <dt>
              <i className={`dot-${SEVERITY[outcome]}`} /> {t.outcomes[outcome].label}
            </dt>
            <dd>{t.common.countOf(cell.outcome_counts[outcome], cell.n)}</dd>
          </div>
        ))}
      </dl>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatPct(value, t)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
