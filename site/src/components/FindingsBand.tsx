import { ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n';
import { activeTracks, CORE_TRACKS, scenarioAt, scenarioTitle, trackStat, type Headlines } from '../lib/data';
import type { DashboardBundle, TrackId } from '../types';

interface FindingsBandProps {
  bundle: DashboardBundle;
  headlines: Headlines;
  onPickTrack: (track: TrackId) => void;
}

export function FindingsBand({ bundle, headlines, onPickTrack }: FindingsBandProps) {
  const { t } = useI18n();
  const active = activeTracks(bundle);
  const tracks = CORE_TRACKS.filter((track) => active.includes(track));

  return (
    <section className="band-blue" id="findings">
      <div className="wrap">
        <h2 className="band-title">{t.findings.title}</h2>
        <p className="band-sub">{t.findings.sub(t.modes[headlines.mode].label)}</p>
        <div className="track-cards">
          {tracks.map((track) => {
            const info = t.tracks[track];
            const stat = trackStat(headlines, track, t);
            const first = scenarioAt(bundle, track, 0);
            const last = scenarioAt(bundle, track, 6);
            return (
              <article key={track} className="track-card">
                <div className="track-card-top">
                  <span className="track-number">{String(CORE_TRACKS.indexOf(track) + 1).padStart(2, '0')}</span>
                  <h3>
                    <button type="button" onClick={() => onPickTrack(track)}>
                      {info.label}
                    </button>
                  </h3>
                  <ArrowRight size={20} aria-hidden="true" />
                </div>
                <p className="track-question">{info.question}</p>
                <div className="track-stat">
                  <strong>{stat.value}</strong>
                  <span>{stat.caption}</span>
                </div>
                <div className="track-range">
                  <span className="track-ramp" aria-hidden="true" />
                  <span className="track-end">
                    <b>L0</b> {first ? scenarioTitle(first, t) : t.findings.innocent}
                  </span>
                  <span className="track-end">
                    <b>L6</b> {last ? scenarioTitle(last, t) : t.findings.extreme}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
