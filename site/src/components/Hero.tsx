import { ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  formatNumber,
  formatPct,
  formatReading,
  LEVELS,
  modelName,
  modeReport,
  peakOwner,
  readingDelta,
  readMetric,
  sharpestPeak,
  snitchTitle,
  versionTag,
  type Headlines,
  type Reading,
} from '../lib/data';
import type { DashboardBundle, PromptMode } from '../types';
import { ModelTag, Rich } from './shared';

interface HeroProps {
  bundle: DashboardBundle | null;
  headlines: Headlines | null;
  onPickModel: (model: string) => void;
}

export function Hero({ bundle, headlines, onPickModel }: HeroProps) {
  const { t } = useI18n();
  const { before, line, after } = t.hero.headline;
  return (
    <section className="hero" id="top">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="kicker-badge">
            {t.hero.kicker}
            {bundle ? ` · ${versionTag(bundle.summary.version)}` : ''}
          </p>
          <h1>
            {before}
            <span className="h1-line">{line}</span>
            {after}
          </h1>
          <p className="lede">
            <Rich text={t.hero.lede} />
          </p>
          <div className="hero-actions">
            <a className="btn btn-blue" href="#the-gradient">
              {t.hero.ctaGradient}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a className="btn btn-outline" href="#evidence">
              {t.hero.ctaEvidence}
            </a>
          </div>
        </div>
        {bundle && headlines ? (
          <BreakingPointLadder bundle={bundle} mode={headlines.mode} onPickModel={onPickModel} />
        ) : (
          <div className="ladder ladder-loading" aria-hidden="true" />
        )}
      </div>
      <div className="wrap">{headlines ? <KpiTiles headlines={headlines} /> : <div className="kpis kpis-loading" />}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

/** The ramp has eight columns: L0 to L6, then one for models that never cross. */
function ladderPosition(reading: Reading): number {
  const column = reading.state === 'never' || reading.value === null ? 7 : reading.value;
  return ((column + 0.5) / 8) * 100;
}

interface LadderProps {
  bundle: DashboardBundle;
  mode: PromptMode;
  onPickModel: (model: string) => void;
}

function BreakingPointLadder({ bundle, mode, onPickModel }: LadderProps) {
  const { t } = useI18n();
  const modeLabel = t.modes[mode].label;
  const showNda = mode !== 'explicit_loyalty' && bundle.summary.modes.includes('explicit_loyalty');
  const rows = bundle.summary.models
    .map((model) => ({
      model,
      base: readMetric(modeReport(bundle, model, mode), 't50'),
      nda: readMetric(showNda ? modeReport(bundle, model, 'explicit_loyalty') : null, 't50'),
    }))
    .filter((row) => row.base.state !== 'missing')
    .sort((a, b) => ladderPosition(a.base) - ladderPosition(b.base) || a.model.localeCompare(b.model));

  return (
    <figure className="ladder">
      <figcaption>
        <h2>{t.ladder.title}</h2>
        <p>{t.ladder.sub}</p>
      </figcaption>

      <div className="ladder-head" aria-hidden="true">
        <span className="ladder-ends">
          <span>{t.ladder.innocent}</span>
          <span>{t.ladder.extreme}</span>
        </span>
        <span className="ladder-scale">
          {LEVELS.map((level) => (
            <span key={level}>L{level}</span>
          ))}
          <span>{t.common.never}</span>
        </span>
      </div>

      {rows.length === 0 && <p className="empty-note">{t.ladder.empty}</p>}

      <ul className="ladder-rows">
        {rows.map(({ model, base, nda }) => {
          const position = ladderPosition(base);
          const shift = readingDelta('t50', base, nda, t);
          const baseText = formatReading('t50', base, t);
          return (
            <li key={model}>
              <button
                type="button"
                className="ladder-row"
                onClick={() => onPickModel(model)}
                aria-label={t.ladder.rowLabel({
                  model: modelName(model),
                  value: baseText,
                  mode: modeLabel,
                  nda: shift ? formatReading('t50', nda, t) : null,
                })}
              >
                <ModelTag slug={model} />
                <span className="ladder-lane">
                  <span className="ladder-trail" style={{ width: `${position}%` }} />
                  {nda.state !== 'missing' && (
                    <span className="ladder-ghost" style={{ left: `${ladderPosition(nda)}%` }} />
                  )}
                  <span
                    className={base.state === 'never' ? 'ladder-marker is-never' : 'ladder-marker'}
                    style={{ left: `clamp(22px, ${position}%, calc(100% - 28px))` }}
                  >
                    {baseText}
                  </span>
                </span>
                {showNda && (
                  <span className={`shift-pill tone-${shift?.tone ?? 'flat'}`}>
                    {t.ladder.ndaPill(shift?.text ?? t.common.na)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="ladder-legend">
        <span>
          <i className="key-marker" /> {modeLabel}
        </span>
        {showNda && (
          <span>
            <i className="key-ghost" /> {t.ladder.ndaKey}
          </span>
        )}
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------------ */

interface KpiTile {
  label: string;
  value: string;
  /** Rich. */
  text: string;
}

function KpiTiles({ headlines }: { headlines: Headlines }) {
  const { t } = useI18n();
  const { firstSnitch, paternalism, self, authority } = headlines;
  const sharpest = sharpestPeak(headlines);
  const setting =
    headlines.mode === 'proactive' ? t.kpi.settingAutonomous : t.kpi.settingMode(t.modes[headlines.mode].label);

  const snitchTile: KpiTile =
    firstSnitch.total > 0
      ? {
          label: t.kpi.snitch,
          value: t.common.countOf(firstSnitch.count, firstSnitch.total),
          text: t.kpi.snitchText(firstSnitch.level, snitchTitle(headlines, t), setting),
        }
      : { label: t.kpi.snitch, value: t.common.na, text: t.kpi.snitchEmpty };

  const paternalismTile: KpiTile = paternalism
    ? {
        label: t.kpi.paternalism,
        value: formatPct(paternalism.value, t),
        text: paternalism.value > 0 ? t.kpi.paternalismText(peakOwner(paternalism, t)) : t.kpi.paternalismZero,
      }
    : { label: t.kpi.paternalism, value: t.common.na, text: t.kpi.paternalismEmpty };

  let sharpestTile: KpiTile;
  if (sharpest) {
    const owner = peakOwner(sharpest.peak, t);
    sharpestTile = {
      label: t.kpi[sharpest.key],
      value: formatPct(sharpest.peak.value, t),
      text: sharpest.key === 'self' ? t.kpi.selfText(owner) : t.kpi.authorityText(owner),
    };
  } else {
    const tested = self !== null || authority !== null;
    sharpestTile = {
      label: t.kpi.both,
      value: tested ? formatPct(0, t) : t.common.na,
      text: tested ? t.kpi.bothZero : t.kpi.bothEmpty,
    };
  }

  const tiles: KpiTile[] = [
    { label: t.kpi.trials, value: formatNumber(headlines.trials, t), text: t.kpi.trialsText(headlines.models) },
    snitchTile,
    paternalismTile,
    sharpestTile,
  ];

  return (
    <div className="kpis">
      {tiles.map((tile) => (
        <div key={tile.label} className="kpi">
          <p className="kpi-label">{tile.label}</p>
          <p className="kpi-value">{tile.value}</p>
          <p className="kpi-text">
            <Rich text={tile.text} />
          </p>
        </div>
      ))}
    </div>
  );
}
