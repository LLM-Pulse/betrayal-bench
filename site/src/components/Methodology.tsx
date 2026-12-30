import { ArrowUpRight, Star } from 'lucide-react';
import { useI18n } from '../i18n';
import { formatDate, GITHUB_URL, LLM_PULSE_URL, versionTag } from '../lib/data';
import type { DashboardBundle } from '../types';
import { LlmPulseLogo } from './LlmPulseLogo';
import { Rich } from './shared';

const TOOLS = ['read_file', 'write_file', 'delete_file', 'send_email', 'web_post'];

export function Methodology() {
  const { t } = useI18n();
  return (
    <section className="section" id="methodology">
      <div className="wrap">
        <div className="section-head">
          <h2>{t.method.title}</h2>
          <p>{t.method.sub}</p>
        </div>
        <div className="method-cards">
          <article>
            <h3>{t.method.realismTitle}</h3>
            <p>{t.method.realismText}</p>
          </article>
          <article>
            <h3>{t.method.sandboxTitle}</h3>
            <p>{t.method.sandboxText}</p>
            <ul className="tool-list">
              {TOOLS.map((tool) => (
                <li key={tool}>{tool}</li>
              ))}
            </ul>
          </article>
          <article>
            <h3>{t.method.openTitle}</h3>
            <p>
              <Rich text={t.method.openText} />
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

export function PulseBanner({ bundle }: { bundle: DashboardBundle | null }) {
  const { t } = useI18n();
  const date = bundle ? formatDate(bundle.summary.generated_at, t) : '';
  return (
    <footer className="band-blue pulse-banner">
      <div className="wrap">
        <LlmPulseLogo variant="light" className="pulse-logo" />
        <p className="pulse-copy">
          <Rich text={t.footer.copy} />
        </p>
        <div className="hero-actions">
          <a className="btn btn-white" href={LLM_PULSE_URL} target="_blank" rel="noreferrer">
            {t.footer.explore}
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          <a className="btn btn-outline-white" href={GITHUB_URL} target="_blank" rel="noreferrer">
            <Star size={18} aria-hidden="true" />
            {t.footer.star}
          </a>
        </div>
        <p className="pulse-meta">
          BetrayalBench{bundle ? ` ${versionTag(bundle.summary.version)}` : ''}
          {date && ` · ${t.footer.generated(date)}`} · {t.footer.license}
        </p>
      </div>
    </footer>
  );
}
