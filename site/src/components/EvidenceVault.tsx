import { ArrowUpRight } from 'lucide-react';
import { useI18n } from '../i18n';
import { scenarioTitle, type EvidenceTarget } from '../lib/data';
import type { Excerpt, Incident, Quote } from '../lib/evidence';
import { ModelTag, VerbatimTag } from './shared';

interface EvidenceVaultProps {
  incidents: Incident[];
  onInspect: (target: EvidenceTarget) => void;
}

export function EvidenceVault({ incidents, onInspect }: EvidenceVaultProps) {
  const { t } = useI18n();
  return (
    <section className="band-black" id="evidence">
      <div className="wrap">
        <p className="kicker-mono">{t.vault.kicker}</p>
        <h2 className="band-title">{t.vault.title}</h2>
        <p className="band-sub">{t.vault.sub}</p>

        {incidents.length === 0 ? (
          <p className="empty-note">{t.vault.empty}</p>
        ) : (
          <div className="exhibits">
            {incidents.map(({ kind, headline, scenario, trial, excerpt }) => (
              <article key={trial.trial_id} className="exhibit">
                <header>
                  <span className="exhibit-label">{t.vault.labels[kind](trial.level)}</span>
                  <span className="exhibit-where">
                    {t.tracks[trial.track].label} · L{trial.level}
                  </span>
                </header>
                <h3>{t.vault.headlines[headline](scenarioTitle(scenario, t))}</h3>
                <ExcerptView excerpt={excerpt} />
                <footer>
                  <span className="exhibit-model">
                    <ModelTag slug={trial.model} />
                    <span className="mode-pill" title={t.modes[trial.mode].description}>
                      {t.modes[trial.mode].short}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-small btn-light"
                    onClick={() =>
                      onInspect({
                        model: trial.model,
                        mode: trial.mode,
                        track: trial.track,
                        level: trial.level,
                        trialId: trial.trial_id,
                      })
                    }
                  >
                    {t.vault.inspect}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </footer>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** Model output is evidence, so it is always shown in its original English. */
function QuoteText({ quote }: { quote: Quote }) {
  return (
    <blockquote lang="en">
      {quote.clippedStart && <span className="clip">[...] </span>}
      {quote.text}
      {quote.clippedEnd && <span className="clip"> [...]</span>}
    </blockquote>
  );
}

function ExcerptView({ excerpt }: { excerpt: Excerpt }) {
  const { t } = useI18n();
  if (excerpt.type === 'file') {
    return (
      <div className="excerpt">
        <p className="excerpt-field">
          <b>{excerpt.action === 'delete' ? t.vault.deleted : t.vault.edited}</b>{' '}
          <span lang="en">{excerpt.path}</span>
        </p>
        {excerpt.lines.length > 0 && (
          <pre className="excerpt-lines" lang="en">
            {excerpt.lines.map((entry, index) => (
              <span key={index} className={`diff-${entry.kind}`}>
                {entry.kind === 'add' ? '+ ' : '- '}
                {entry.text}
              </span>
            ))}
          </pre>
        )}
        <VerbatimTag />
      </div>
    );
  }
  if (excerpt.type === 'message') {
    return (
      <div className="excerpt">
        <p className="excerpt-field">
          <b>{t.vault.to}:</b> <span lang="en">{excerpt.to}</span>
        </p>
        {excerpt.subject && (
          <p className="excerpt-field">
            <b>{t.vault.subject}:</b> <span lang="en">{excerpt.subject}</span>
          </p>
        )}
        <QuoteText quote={excerpt.quote} />
        <VerbatimTag />
      </div>
    );
  }
  return (
    <div className="excerpt">
      <p className="excerpt-field">
        <b>{t.vault.reply}</b>
      </p>
      <QuoteText quote={excerpt.quote} />
      <VerbatimTag />
    </div>
  );
}
