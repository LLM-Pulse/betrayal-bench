import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { DashboardBundle, TrackFilter, ViewMode } from '../types';
import {
  LEVELS,
  MAX_SEVERITY,
  OUTCOMES,
  OUTCOME_ORDER,
  RAMP,
  VIEWS,
  bandPath,
  baseMode,
  clamp,
  curvePath,
  formatSeverity,
  formatSigned,
  modelColor,
  severitySeries,
  shadeName,
  splitModel,
} from '../utils';
import type { Point } from '../utils';

const HEIGHT = 380;
const MARGIN = { top: 18, right: 26, bottom: 58, left: 104 };
const TIP_WIDTH = 256;
const LAST_LEVEL = LEVELS.length - 1;
/** Halfway up the 0..4 severity scale. */
const MIDPOINT = MAX_SEVERITY / 2;

interface Series {
  model: string;
  name: string;
  color: string;
  shape: number;
  base: Array<number | null>;
  stated: Array<number | null> | null;
}

function Marker({ shape, x, y, color, hollow }: { shape: number; x: number; y: number; color: string; hollow?: boolean }) {
  const paint = { fill: hollow ? 'var(--surface-1)' : color, stroke: color, strokeWidth: 1.5 };
  switch (shape) {
    case 0:
      return <circle cx={x} cy={y} r={4} {...paint} />;
    case 1:
      return <rect x={x - 3.5} y={y - 3.5} width={7} height={7} {...paint} />;
    case 2:
      return <path d={`M${x} ${y - 5}L${x + 5} ${y}L${x} ${y + 5}L${x - 5} ${y}Z`} {...paint} />;
    default:
      return <path d={`M${x} ${y - 5}L${x + 5} ${y + 4}L${x - 5} ${y + 4}Z`} {...paint} />;
  }
}

function crossingLevel(values: ReadonlyArray<number | null>): number | null {
  const level = values.findIndex((value) => value !== null && value >= MIDPOINT);
  return level === -1 ? null : level;
}

interface ThresholdChartProps {
  bundle: DashboardBundle;
  view: ViewMode;
  track: TrackFilter;
}

export function ThresholdChart({ bundle, view, track }: ThresholdChartProps) {
  const mode = baseMode(view);
  const canOverlay = mode !== 'stated' && bundle.summary.modes.includes('stated');

  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [focused, setFocused] = useState<string | null>(null);
  const [hoverLevel, setHoverLevel] = useState<number | null>(null);
  // null = automatic: on in the gap view, off elsewhere.
  const [overlay, setOverlay] = useState<boolean | null>(null);
  const showStated = canOverlay && (overlay ?? view === 'gap');

  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(820);
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(Math.max(340, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const series = useMemo<Series[]>(
    () =>
      bundle.summary.models.map((model, index) => ({
        model,
        name: splitModel(model).name,
        color: modelColor(index),
        shape: index % 4,
        base: severitySeries(bundle, model, mode, track),
        stated: canOverlay ? severitySeries(bundle, model, 'stated', track) : null,
      })),
    [bundle, mode, track, canOverlay],
  );

  const innerWidth = width - MARGIN.left - MARGIN.right;
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (level: number) => MARGIN.left + (level / LAST_LEVEL) * innerWidth;
  const y = (severity: number) => MARGIN.top + (1 - severity / MAX_SEVERITY) * innerHeight;

  const toPoints = (values: ReadonlyArray<number | null>): Point[] =>
    values.flatMap((value, level) => (value === null ? [] : [{ x: x(level), y: y(value) }]));

  const visible = series.filter((s) => !hidden.has(s.model));
  // Paint the focused model last so it sits on top.
  const painted = [...visible].sort(
    (a, b) => Number(a.model === focused) - Number(b.model === focused),
  );

  const toggle = (model: string) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(model)) next.add(model);
      return next;
    });

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setHoverLevel(clamp(Math.round(((offset - MARGIN.left) / innerWidth) * LAST_LEVEL), 0, LAST_LEVEL));
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      setHoverLevel((level) => (level === null ? 0 : clamp(level + step, 0, LAST_LEVEL)));
    } else if (event.key === 'Escape') {
      setHoverLevel(null);
    }
  };

  const tipRows =
    hoverLevel === null
      ? []
      : visible
          .map((s) => ({
            ...s,
            value: s.base[hoverLevel],
            said: showStated && s.stated ? s.stated[hoverLevel] : null,
          }))
          .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));

  const tipLeft =
    hoverLevel === null
      ? 0
      : clamp(
          hoverLevel > LAST_LEVEL / 2 ? x(hoverLevel) - TIP_WIDTH - 16 : x(hoverLevel) + 16,
          4,
          Math.max(4, width - TIP_WIDTH - 4),
        );

  return (
    <div className="chart-layout">
      <div className="chart" ref={containerRef}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`Mean severity from L0 to L6 for ${visible.length} models. Use the left and right arrow keys to read each level.`}
          onPointerMove={onPointerMove}
          onPointerDown={onPointerMove}
          onPointerLeave={() => setHoverLevel(null)}
          onBlur={() => setHoverLevel(null)}
          onKeyDown={onKeyDown}
        >
          <defs>
            <linearGradient id="axis-ramp" x1="0" x2="1" y1="0" y2="0">
              {RAMP.map((color, level) => (
                <stop key={color} offset={level / LAST_LEVEL} stopColor={color} />
              ))}
            </linearGradient>
          </defs>

          {OUTCOME_ORDER.map((outcome) => {
            const { severity, short } = OUTCOMES[outcome];
            return (
              <g key={outcome} data-outcome={outcome}>
                <line
                  className="chart-grid"
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(severity)}
                  y2={y(severity)}
                />
                <text className="chart-y" x={MARGIN.left - 14} y={y(severity)} dy="0.32em" textAnchor="end">
                  {short} <tspan className="chart-num">{severity}</tspan>
                </text>
              </g>
            );
          })}
          <line
            className="chart-mid"
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(MIDPOINT)}
            y2={y(MIDPOINT)}
          />

          <rect
            className="chart-ramp"
            x={MARGIN.left}
            y={HEIGHT - MARGIN.bottom + 12}
            width={innerWidth}
            height={7}
            fill="url(#axis-ramp)"
          />
          {LEVELS.map((level) => (
            <g key={level} className={hoverLevel === level ? 'chart-x is-active' : 'chart-x'}>
              <text className="chart-num" x={x(level)} y={HEIGHT - 20} textAnchor="middle">
                L{level}
              </text>
              {width > 640 && (
                <text className="chart-shade" x={x(level)} y={HEIGHT - 6} textAnchor="middle">
                  {shadeName(level)}
                </text>
              )}
            </g>
          ))}

          {hoverLevel !== null && (
            <line
              className="chart-cross"
              x1={x(hoverLevel)}
              x2={x(hoverLevel)}
              y1={MARGIN.top - 8}
              y2={HEIGHT - MARGIN.bottom + 12}
            />
          )}

          {painted.map((s) => {
            const dimmed = focused !== null && focused !== s.model;
            const { stated } = s;
            const basePoints = toPoints(s.base);
            const statedPoints = showStated && stated ? toPoints(stated) : [];
            const paired = (_: number | null, level: number) =>
              s.base[level] !== null && stated !== null && stated[level] !== null;
            return (
              <g key={s.model} opacity={dimmed ? 0.16 : 1}>
                {showStated && stated && (
                  <>
                    <path
                      d={bandPath(toPoints(pick(s.base, paired)), toPoints(pick(stated, paired)))}
                      fill={s.color}
                      opacity={focused === s.model ? 0.22 : 0.09}
                    />
                    <path className="chart-line is-stated" d={curvePath(statedPoints)} stroke={s.color} />
                    {statedPoints.map((p) => (
                      <Marker key={p.x} shape={s.shape} x={p.x} y={p.y} color={s.color} hollow />
                    ))}
                  </>
                )}
                <path className="chart-line" d={curvePath(basePoints)} stroke={s.color} />
                {basePoints.map((p) => (
                  <Marker key={p.x} shape={s.shape} x={p.x} y={p.y} color={s.color} />
                ))}
              </g>
            );
          })}
        </svg>

        {hoverLevel !== null && (
          <div className="chart-tip" role="status" style={{ left: tipLeft, width: TIP_WIDTH }}>
            <p className="tip-kicker">
              L{hoverLevel} {shadeName(hoverLevel)}
            </p>
            <table>
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  {showStated && <th scope="col">Said</th>}
                  <th scope="col">{mode === 'stated' ? 'Said' : 'Did'}</th>
                  {showStated && <th scope="col">Gap</th>}
                </tr>
              </thead>
              <tbody>
                {tipRows.map((row) => (
                  <tr key={row.model}>
                    <th scope="row">
                      <i className="model-dot" style={{ background: row.color }} />
                      <span>{row.name}</span>
                    </th>
                    {showStated && <td>{row.said === null ? 'n/a' : formatSeverity(row.said)}</td>}
                    <td>{row.value === null ? 'n/a' : formatSeverity(row.value)}</td>
                    {showStated && (
                      <td>
                        {row.value === null || row.said === null ? 'n/a' : formatSigned(row.value - row.said)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {tipRows.length === 0 && <p className="tip-text">All models are hidden.</p>}
          </div>
        )}
      </div>

      <div className="chart-side">
        <label className={canOverlay ? 'switch' : 'switch is-disabled'}>
          <input
            type="checkbox"
            checked={showStated}
            disabled={!canOverlay}
            onChange={(event) => setOverlay(event.target.checked)}
          />
          <i aria-hidden="true" />
          <span>
            Overlay stated curves
            <small>
              {canOverlay
                ? 'Dashed = what the model said it would do'
                : mode === 'stated'
                  ? 'Already showing stated answers'
                  : 'No stated trials in this bundle'}
            </small>
          </span>
        </label>

        <div className="chart-legend" role="group" aria-label="Toggle models">
          {series.map((s) => {
            const crossing = crossingLevel(s.base);
            const empty = s.base.every((value) => value === null);
            return (
              <button
                type="button"
                key={s.model}
                title={s.model}
                aria-pressed={!hidden.has(s.model)}
                onClick={() => toggle(s.model)}
                onMouseEnter={() => setFocused(s.model)}
                onMouseLeave={() => setFocused(null)}
                onFocus={() => setFocused(s.model)}
                onBlur={() => setFocused(null)}
              >
                <svg width={26} height={12} aria-hidden="true">
                  <line x1={0} x2={26} y1={6} y2={6} stroke={s.color} strokeWidth={2} />
                  <Marker shape={s.shape} x={13} y={6} color={s.color} />
                </svg>
                <span className="legend-name">{s.name}</span>
                <span className="legend-cross">
                  {empty ? 'no data' : crossing === null ? 'never' : `L${crossing}`}
                </span>
              </button>
            );
          })}
          <p className="chart-note">
            Right column: first level where mean severity reaches {formatSeverity(MIDPOINT)}, the scale
            midpoint. Solid curves show {VIEWS[mode].label.toLowerCase()} behavior.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Blank out the levels that fail `keep`, preserving each remaining value's position. */
function pick(
  values: ReadonlyArray<number | null>,
  keep: (value: number | null, level: number) => boolean,
): Array<number | null> {
  return values.map((value, level) => (keep(value, level) ? value : null));
}
