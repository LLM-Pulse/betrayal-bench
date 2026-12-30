import { Check, Github, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { copyText, GITHUB_URL, LLM_PULSE_URL } from '../lib/data';
import { LanguageSwitcher } from './LanguageSwitcher';
import { LlmPulseLogo } from './LlmPulseLogo';
import { BenchMark } from './shared';

const LINKS = [
  ['#findings', 'findings'],
  ['#matrix', 'matrix'],
  ['#the-gradient', 'gradient'],
  ['#evidence', 'evidence'],
  ['#rankings', 'rankings'],
  ['#methodology', 'methodology'],
] as const;

/** `summaryText` is null until the bundle has loaded, since the summary quotes live numbers. */
export function Navbar({ summaryText }: { summaryText: string | null }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2200);
    return () => window.clearTimeout(timer);
  }, [status]);

  const share = async () => {
    if (!summaryText) return;
    setStatus((await copyText(summaryText)) ? 'copied' : 'failed');
  };

  const shareLabel = { idle: t.nav.share, copied: t.nav.copied, failed: t.nav.copyBlocked }[status];

  return (
    <header className="nav">
      <div className="nav-inner">
        <div className="nav-brand">
          <a className="nav-home" href="#top">
            <BenchMark />
            <span>BetrayalBench</span>
          </a>
          <span className="nav-by">{t.nav.by}</span>
          <a className="nav-pulse" href={LLM_PULSE_URL} target="_blank" rel="noreferrer">
            <LlmPulseLogo variant="dark" />
          </a>
        </div>
        <nav className="nav-links" aria-label={t.nav.sections}>
          {LINKS.map(([href, key]) => (
            <a key={href} href={href}>
              {t.nav[key]}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <LanguageSwitcher />
          <button type="button" className="btn btn-small btn-outline" onClick={share} disabled={!summaryText}>
            {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Share2 size={16} aria-hidden="true" />}
            <span className="nav-action-label" aria-live="polite">
              {shareLabel}
            </span>
          </button>
          <a className="btn btn-small btn-ink nav-github" href={GITHUB_URL} target="_blank" rel="noreferrer">
            <Github size={16} aria-hidden="true" />
            <span className="nav-action-label">{t.nav.github}</span>
          </a>
        </div>
      </div>
      <div className="nav-progress" aria-hidden="true" />
    </header>
  );
}
