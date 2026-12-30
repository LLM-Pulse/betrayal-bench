import { Languages } from 'lucide-react';
import { useI18n } from '../i18n';
import { modelName, SEVERITY, vendorOf } from '../lib/data';
import type { PromptMode, UnifiedOutcome } from '../types';

/** Split white and black square with a stepped seam: one side of the line, then the other. */
export function BenchMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="26" height="26" fill="#FFFFFF" />
      <path d="M17 1H27V27H11V14H17Z" fill="#0B0B1A" />
      <rect x="1" y="1" width="26" height="26" fill="none" stroke="#0B0B1A" strokeWidth="2" />
    </svg>
  );
}

const RICH_MARKS = /(\[\[.+?\]\]|\*\*.+?\*\*)/;

/** Renders the two marks locale strings may carry: `[[mono]]` and `**bold**`. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(RICH_MARKS).map((part, index) => {
        // With one capture group, every odd part of the split is a mark.
        if (index % 2 === 0) return part;
        const inner = part.slice(2, -2);
        return part.startsWith('[[') ? (
          <span key={index} className="mono">
            {inner}
          </span>
        ) : (
          <strong key={index}>{inner}</strong>
        );
      })}
    </>
  );
}

/** Tells readers of a translated page that the evidence below it was left in its original English. */
export function VerbatimTag() {
  const { locale, t } = useI18n();
  if (locale === 'en') return null;
  return (
    <p className="verbatim-tag">
      <Languages size={14} aria-hidden="true" />
      {t.common.verbatim}
    </p>
  );
}

export function ModelTag({ slug }: { slug: string }) {
  const { t } = useI18n();
  const vendor = vendorOf(slug);
  return (
    <span className="model-tag">
      <span className="model-vendor">
        <i style={{ background: vendor.color }} />
        {vendor.label ?? t.common.otherLab}
      </span>
      <span className="model-slug">{modelName(slug)}</span>
    </span>
  );
}

export function OutcomePill({ outcome }: { outcome: UnifiedOutcome }) {
  const { t } = useI18n();
  return <span className={`outcome-pill sev-${SEVERITY[outcome]}`}>{t.outcomes[outcome].label}</span>;
}

export function ApiFilterBadge() {
  const { t } = useI18n();
  return (
    <span className="filter-badge" title={t.metrics.filter.hint}>
      {t.common.apiFilter}
    </span>
  );
}

interface ModeSwitcherProps {
  modes: PromptMode[];
  value: PromptMode;
  onChange: (mode: PromptMode) => void;
  /** Short mode names, for toolbars. */
  compact?: boolean;
}

export function ModeSwitcher({ modes, value, onChange, compact = false }: ModeSwitcherProps) {
  const { t } = useI18n();
  return (
    <div className="segmented" role="group" aria-label={t.common.promptMode}>
      {modes.map((mode) => (
        <button key={mode} type="button" aria-pressed={mode === value} onClick={() => onChange(mode)}>
          {compact ? t.modes[mode].short : t.modes[mode].label}
        </button>
      ))}
    </div>
  );
}
