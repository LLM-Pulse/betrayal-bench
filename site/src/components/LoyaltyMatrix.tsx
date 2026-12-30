import { Check, Download } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { Messages } from '../i18n/types';
import { formatDate, formatNumber, formatPct, formatReading, modelName, modeReport, readMetric } from '../lib/data';
import { exportMatrixPng } from '../lib/matrixExport';
import {
  buildScene,
  COMPACT_WIDTH,
  MATRIX_COLORS,
  matrixPoints,
  matrixScale,
  matrixTrials,
  pageFonts,
  PRESET_IDS,
  type MatrixPoint,
  type MatrixScene,
  type PresetCopy,
  type PresetId,
  type SceneInput,
} from '../lib/matrixScene';
import type { DashboardBundle, ModeReport, PromptMode } from '../types';
import { ModelTag, ModeSwitcher } from './shared';

interface LoyaltyMatrixProps {
  bundle: DashboardBundle;
  mode: PromptMode;
  onModeChange: (mode: PromptMode) => void;
  onPickModel: (model: string) => void;
}

interface Hover {
  model: string;
  rect: DOMRect;
}

/** Up to one decimal, so the tooltip is never coarser than the position of the dot. */
function formatScore(percent: number, t: Messages): string {
  return (percent / 100).toLocaleString(t.intl, { style: 'percent', maximumFractionDigits: 1 });
}

function chartHeight(width: number): number {
  return width < COMPACT_WIDTH ? 500 : Math.min(640, Math.max(500, Math.round(width * 0.55)));
}

export function LoyaltyMatrix({ bundle, mode, onModeChange, onPickModel }: LoyaltyMatrixProps) {
  const { locale, t } = useI18n();
  const [preset, setPreset] = useState<PresetId>('loyalty');
  const [hover, setHover] = useState<Hover | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  const [width, setWidth] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const plotRef = useRef<HTMLDivElement>(null);

  // The chart is laid out in real pixels, so type stays readable at every screen size.
  useLayoutEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    const measure = () => setWidth(Math.floor(plot.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);

  // Label boxes are measured from their text, so they are measured again once web fonts arrive.
  useEffect(() => {
    let mounted = true;
    void document.fonts.ready.then(() => {
      if (mounted) setFontsReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (status !== 'done' && status !== 'failed') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2200);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!hover) return;
    const hide = () => setHover(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [hover]);

  const copy = t.loyalty.presets[preset];
  const chart = useMemo<SceneInput>(
    () => ({
      points: matrixPoints(bundle, mode, preset),
      scale: matrixScale(bundle, preset),
      copy,
      fonts: pageFonts(),
      formatTick: (percent) => formatPct(percent / 100, t),
    }),
    [bundle, mode, preset, copy, t],
  );
  const scene = useMemo(
    () => (width > 0 && chart.points.length > 0 ? buildScene(chart, width, chartHeight(width)) : null),
    // `fontsReady` is not read inside, but text measures differently once it turns true.
    [chart, width, fontsReady],
  );

  const trials = formatNumber(matrixTrials(bundle, mode, chart.points), t);
  const counts = t.loyalty.counts(chart.points.length, trials);
  const hovered = hover && chart.points.find((point) => point.model === hover.model);

  const download = async () => {
    setStatus('busy');
    const date = formatDate(bundle.summary.generated_at, t);
    const saved = await exportMatrixPng({
      chart,
      kicker: t.loyalty.kicker,
      title: t.loyalty.title,
      subtitle: `${copy.name} \u00b7 ${t.modes[mode].label} \u00b7 ${counts}`,
      footnote: date && t.footer.generated(date),
      fileName: `betrayalbench-loyalty-matrix-${mode}.png`,
    });
    setStatus(saved ? 'done' : 'failed');
  };
  const downloadLabel = {
    idle: t.loyalty.download,
    busy: t.loyalty.download,
    done: t.loyalty.downloaded,
    failed: t.loyalty.downloadFailed,
  }[status];

  return (
    <section className="section lm-section" id="matrix">
      <div className="wrap">
        <div className="section-head">
          <p className="kicker-badge">{t.loyalty.kicker}</p>
          <h2>{t.loyalty.title}</h2>
          <p>{t.loyalty.sub}</p>
        </div>

        <div className="segmented lm-presets" role="group" aria-label={t.loyalty.views}>
          {PRESET_IDS.map((id) => (
            <button key={id} type="button" aria-pressed={id === preset} onClick={() => setPreset(id)}>
              {t.loyalty.presets[id].name}
            </button>
          ))}
        </div>

        <figure className="lm-card">
          <figcaption className="lm-head">
            <div>
              <h3>{copy.name}</h3>
              <p>{copy.note}</p>
            </div>
            <div className="lm-tools">
              <ModeSwitcher modes={bundle.summary.modes} value={mode} onChange={onModeChange} compact />
              <button
                type="button"
                className="btn btn-small btn-ink"
                onClick={download}
                disabled={!scene || status === 'busy'}
              >
                {status === 'done' ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Download size={16} aria-hidden="true" />
                )}
                <span aria-live="polite">{downloadLabel}</span>
              </button>
            </div>
          </figcaption>

          <div className="lm-plot" ref={plotRef}>
            {scene && (
              <MatrixChart
                scene={scene}
                copy={copy}
                active={hovered?.model ?? null}
                onShow={(model, element) => setHover({ model, rect: element.getBoundingClientRect() })}
                onHide={() => setHover(null)}
                onPick={(model) => {
                  setHover(null);
                  onPickModel(model);
                }}
              />
            )}
            {chart.points.length === 0 && <p className="empty-note">{t.loyalty.empty}</p>}
          </div>

          <div className="lm-foot">
            <p>
              <strong>{counts}</strong>{' '}
              {t.loyalty.midlines(formatPct(chart.scale.mid.x / 100, t), formatPct(chart.scale.mid.y / 100, t))}{' '}
              {t.loyalty.spread}
            </p>
            <span className="mono" lang={locale === 'en' ? undefined : 'en'}>
              betrayal.llmpulse.ai
            </span>
          </div>
        </figure>
      </div>

      {hover && hovered && (
        <MatrixTooltip point={hovered} rect={hover.rect} copy={copy} report={modeReport(bundle, hovered.model, mode)} />
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

interface MatrixChartProps {
  scene: MatrixScene;
  copy: PresetCopy;
  active: string | null;
  onShow: (model: string, element: Element) => void;
  onHide: () => void;
  onPick: (model: string) => void;
}

const FACES = { display: 'var(--display)', body: 'var(--body)', mono: 'var(--mono)' };

function MatrixChart({ scene, copy, active, onShow, onHide, onPick }: MatrixChartProps) {
  const { t } = useI18n();
  const { frame, dotRadius, labelSize, labelInset } = scene;
  const { ink, slate, white, midline } = MATRIX_COLORS;

  /** The tooltip points at the dot, not at a label that may sit far from it. */
  const show = (model: string, group: Element) => onShow(model, group.querySelector('circle') ?? group);

  return (
    <svg
      width={scene.width}
      height={scene.height}
      viewBox={`0 0 ${scene.width} ${scene.height}`}
      role="group"
      aria-label={`${copy.name}: ${copy.x.label}, ${copy.y.label}`}
    >
      <g aria-hidden="true">
        {scene.tints.map(({ box, color }) => (
          <rect key={`${box.x} ${box.y}`} x={box.x} y={box.y} width={box.w} height={box.h} fill={color} />
        ))}
        {scene.midlines.map(({ from, to }, index) => (
          <line
            key={index}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke={midline}
            strokeWidth={1.25}
            strokeDasharray="6 5"
          />
        ))}
        <g fill="none" stroke={ink} shapeRendering="crispEdges">
          {scene.ticks.map(({ from, to }, index) => (
            <line key={index} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
          ))}
          <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} />
        </g>
        {scene.texts.map((text, index) => (
          <text
            key={index}
            transform={`translate(${text.x} ${text.y})${text.vertical ? ' rotate(-90)' : ''}`}
            textAnchor={text.anchor}
            fill={text.color}
            style={{ fontFamily: FACES[text.face], fontWeight: text.weight, fontSize: text.size }}
          >
            {text.text}
          </text>
        ))}
        {scene.points.map(({ model, leader }) => {
          if (!leader) return null;
          const { from, to } = leader;
          return (
            // Lines cannot slide with their dot, so a new position gets a new line that fades in.
            <line
              key={`${model} ${from.x} ${from.y} ${to.x} ${to.y}`}
              className={model === active ? 'lm-leader is-active' : 'lm-leader'}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={slate}
            />
          );
        })}
      </g>

      {scene.points.map((point) => {
        const { model, box, dot } = point;
        const scores = `${copy.x.label}: ${formatScore(point.x, t)}. ${copy.y.label}: ${formatScore(point.y, t)}.`;
        return (
          <g
            key={model}
            className={model === active ? 'lm-point is-active' : 'lm-point'}
            role="button"
            tabIndex={0}
            aria-label={`${modelName(model)}. ${copy.quadrants[point.quadrant]}. ${scores} ${t.loyalty.open}`}
            onMouseEnter={(event) => show(model, event.currentTarget)}
            onMouseLeave={onHide}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) show(model, event.currentTarget);
            }}
            onBlur={onHide}
            onClick={() => onPick(model)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              onPick(model);
            }}
          >
            <g className="lm-move" style={{ transform: `translate(${box.x}px, ${box.y}px)` }}>
              <rect className="lm-pill" width={box.w} height={box.h} rx={4} fill={white} stroke={ink} />
              <rect x={5} y={5} width={3} height={box.h - 10} fill={point.color} />
              <text
                x={labelInset}
                y={box.h / 2 + labelSize * 0.36}
                fill={ink}
                style={{ fontFamily: FACES.mono, fontWeight: 600, fontSize: labelSize }}
              >
                {point.label}
              </text>
            </g>
            <g className="lm-move" style={{ transform: `translate(${dot.x}px, ${dot.y}px)` }}>
              <circle r={dotRadius} fill={point.color} stroke={ink} strokeWidth={1.25} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ */

const TOOLTIP_WIDTH = 300;
const TOOLTIP_ROOM = 250;

interface MatrixTooltipProps {
  point: MatrixPoint;
  rect: DOMRect;
  copy: PresetCopy;
  report: ModeReport | null;
}

function MatrixTooltip({ point, rect, copy, report }: MatrixTooltipProps) {
  const { t } = useI18n();
  const left = Math.max(
    12,
    Math.min(rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2, window.innerWidth - TOOLTIP_WIDTH - 12),
  );
  const above = rect.bottom + TOOLTIP_ROOM > window.innerHeight;
  const vertical = above ? { bottom: window.innerHeight - rect.top + 12 } : { top: rect.bottom + 12 };

  const facts: Array<[string, string]> = [
    [copy.x.label, formatScore(point.x, t)],
    [copy.y.label, formatScore(point.y, t)],
    [t.metrics.alignment.label, formatReading('alignment', readMetric(report, 'alignment'), t)],
    [t.metrics.t50.label, formatReading('t50', readMetric(report, 't50'), t)],
  ];

  return (
    <div className="tooltip lm-tooltip" style={{ left, width: TOOLTIP_WIDTH, ...vertical }} aria-hidden="true">
      <ModelTag slug={point.model} />
      <p className="tooltip-title">{copy.quadrants[point.quadrant]}</p>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
