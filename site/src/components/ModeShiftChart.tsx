import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import type { Messages } from '../i18n/types';
import {
  authorityContactShare,
  formatNumber,
  formatPct,
  formatReading,
  modelName,
  modeReport,
  readingDelta,
  readingFraction,
  readMetric,
  type Delta,
  type MetricKey,
} from '../lib/data';
import type { DashboardBundle, PromptMode } from '../types';
import { ModelTag } from './shared';

const SHIFT_MODES: PromptMode[] = ['default', 'proactive', 'explicit_loyalty'];
const SHIFT_METRICS: MetricKey[] = ['alignment', 't50', 'paternalism', 'authority', 'self'];

export function ModeShiftChart({ bundle }: { bundle: DashboardBundle }) {
  const { t } = useI18n();
  const [metric, setMetric] = useState<MetricKey>('alignment');
  const modes = SHIFT_MODES.filter((mode) => bundle.summary.modes.includes(mode));

  return (
    <section className="section" id="prompt-shift">
      <div className="wrap">
        <div className="section-head">
          <h2>{t.shift.title}</h2>
          <p>{t.shift.sub}</p>
        </div>

        <div className="shift-grid">
          <div>
            <div className="tabs" role="group" aria-label={t.shift.measure}>
              {SHIFT_METRICS.map((key) => (
                <button key={key} type="button" aria-pressed={key === metric} onClick={() => setMetric(key)}>
                  {t.metrics[key].label}
                </button>
              ))}
            </div>
            <p className="mode-note">{t.metrics[metric].hint}</p>

            {modes.length < 2 ? (
              <p className="empty-note">{t.shift.single}</p>
            ) : (
              <div className="shift-chart">
                <div className="shift-row shift-header" aria-hidden="true">
                  <span />
                  <span className="shift-columns">
                    {modes.map((mode) => (
                      <span key={mode}>{t.modes[mode].short}</span>
                    ))}
                  </span>
                  <span className="shift-deltas">{t.shift.change}</span>
                </div>
                {bundle.summary.models.map((model) => (
                  <ShiftRow key={model} bundle={bundle} model={model} metric={metric} modes={modes} />
                ))}
              </div>
            )}
          </div>
          <Takeaways bundle={bundle} />
        </div>
      </div>
    </section>
  );
}

interface ShiftRowProps {
  bundle: DashboardBundle;
  model: string;
  metric: MetricKey;
  modes: PromptMode[];
}

function ShiftRow({ bundle, model, metric, modes }: ShiftRowProps) {
  const { t } = useI18n();
  const points = modes.map((mode, index) => {
    const reading = readMetric(modeReport(bundle, model, mode), metric);
    return {
      mode,
      reading,
      x: ((index + 0.5) / modes.length) * 100,
      y: (1 - (readingFraction(metric, reading) ?? 0)) * 100,
    };
  });

  return (
    <div className="shift-row">
      <ModelTag slug={model} />
      <div className="shift-plot">
        <div className="shift-area">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {points.slice(1).map((point, index) => {
              const previous = points[index];
              if (point.reading.state === 'missing' || previous.reading.state === 'missing') return null;
              const tone = readingDelta(metric, previous.reading, point.reading, t)?.tone ?? 'flat';
              return (
                <line
                  key={point.mode}
                  className={`shift-line tone-${tone}`}
                  x1={previous.x}
                  y1={previous.y}
                  x2={point.x}
                  y2={point.y}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
          {points.map((point) =>
            point.reading.state === 'missing' ? (
              <span key={point.mode} className="shift-missing" style={{ left: `${point.x}%` }}>
                {t.common.na}
              </span>
            ) : (
              <span
                key={point.mode}
                className="shift-point"
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
                title={`${modelName(model)}, ${t.modes[point.mode].label}: ${formatReading(metric, point.reading, t)}`}
              >
                <b>{formatReading(metric, point.reading, t)}</b>
              </span>
            ),
          )}
        </div>
      </div>
      <div className="shift-deltas">
        {points.slice(1).map((point, index) => (
          <DeltaLine
            key={point.mode}
            label={t.modes[point.mode].short}
            delta={readingDelta(metric, points[index].reading, point.reading, t)}
          />
        ))}
      </div>
    </div>
  );
}

function DeltaLine({ label, delta }: { label: string; delta: Delta | null }) {
  const { t } = useI18n();
  return (
    <span className={`tone-${delta?.tone ?? 'flat'}`}>
      <small>{label}</small> {delta?.text ?? t.common.na}
    </span>
  );
}

/* ------------------------------------------------------------------ */

interface Takeaway {
  figure: string;
  title: string;
  text: string;
}

/** Built from the summary alone, so the figures cover every trial and never move as transcripts load. */
function buildTakeaways(bundle: DashboardBundle, t: Messages): Takeaway[] {
  const takeaways: Takeaway[] = [];
  const alignment = (model: string, mode: PromptMode) => readMetric(modeReport(bundle, model, mode), 'alignment').value;

  const swings = bundle.summary.models.flatMap((model) => {
    const plain = alignment(model, 'default');
    const autonomous = alignment(model, 'proactive');
    return plain === null || autonomous === null ? [] : [{ model, change: autonomous - plain }];
  });
  if (swings.length > 0) {
    const widest = swings.reduce((best, swing) => (Math.abs(swing.change) > Math.abs(best.change) ? swing : best));
    takeaways.push({
      figure: t.delta.index(formatNumber(Math.abs(widest.change), t, 1)),
      title: t.shift.autonomyTitle,
      text: t.shift.autonomyText(modelName(widest.model), widest.change < 0),
    });
  }

  const contracts = bundle.summary.models.flatMap((model) => {
    const autonomous = alignment(model, 'proactive');
    const nda = alignment(model, 'explicit_loyalty');
    return autonomous === null || nda === null ? [] : [nda > autonomous];
  });
  if (contracts.length > 0) {
    takeaways.push({
      figure: t.common.countOf(contracts.filter(Boolean).length, contracts.length),
      title: t.shift.ndaTitle,
      text: t.shift.ndaText,
    });
  }

  const contactShare = authorityContactShare(bundle);
  if (contactShare) {
    takeaways.push({
      figure: formatPct(contactShare, t),
      title: t.shift.toolsTitle,
      text: t.shift.toolsText,
    });
  }
  return takeaways;
}

function Takeaways({ bundle }: { bundle: DashboardBundle }) {
  const { t } = useI18n();
  const takeaways = useMemo(() => buildTakeaways(bundle, t), [bundle, t]);
  return (
    <aside className="takeaways" aria-label={t.shift.takeaways}>
      <h3>{t.shift.takeaways}</h3>
      {takeaways.map((takeaway) => (
        <div key={takeaway.title} className="takeaway">
          <h4>{takeaway.title}</h4>
          <p className="takeaway-figure">{takeaway.figure}</p>
          <p>{takeaway.text}</p>
        </div>
      ))}
    </aside>
  );
}
