import { useCallback, useEffect, useMemo, useState } from 'react';
import { EvidenceDrawer, type ChunkState } from './components/EvidenceDrawer';
import { EvidenceVault } from './components/EvidenceVault';
import { FindingsBand } from './components/FindingsBand';
import { GradientMatrix } from './components/GradientMatrix';
import { Hero } from './components/Hero';
import { LoyaltyMatrix } from './components/LoyaltyMatrix';
import { Methodology, PulseBanner } from './components/Methodology';
import { ModeShiftChart } from './components/ModeShiftChart';
import { Navbar } from './components/Navbar';
import { RankingsTable } from './components/RankingsTable';
import { useI18n } from './i18n';
import {
  computeHeadlines,
  failureOf,
  failureText,
  fetchBundle,
  fetchModelTrials,
  mergeTrials,
  prepareBundle,
  shareText,
  type EvidenceTarget,
  type Failure,
  type PublishedData,
} from './lib/data';
import { mineIncidents } from './lib/evidence';
import type { DashboardBundle, PromptMode, TrackId } from './types';

/** Waits a frame so any state change has rendered before the browser measures the target. */
function scrollToId(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
}

export default function App() {
  const { locale, t } = useI18n();

  /** As first loaded. Never grows, so the evidence cards stay put while transcripts stream in. */
  const [source, setSource] = useState<PublishedData | null>(null);
  /** `source.bundle` plus the full trials of every model in `loadedModels`. */
  const [published, setPublished] = useState<DashboardBundle | null>(null);
  const [loadedModels, setLoadedModels] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [custom, setCustom] = useState<{ name: string; bundle: DashboardBundle } | null>(null);

  const [loadError, setLoadError] = useState<Failure | null>(null);
  const [chunkError, setChunkError] = useState<Failure | null>(null);
  const [fileError, setFileError] = useState<{ name: string; failure: Failure } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [chunkAttempt, setChunkAttempt] = useState(0);

  const [chosenMode, setChosenMode] = useState<PromptMode | null>(null);
  const [track, setTrack] = useState<TrackId | 'all'>('all');
  const [highlightModel, setHighlightModel] = useState<string | null>(null);
  const [target, setTarget] = useState<EvidenceTarget | null>(null);

  const bundle = custom?.bundle ?? published;
  const exhibits = custom?.bundle ?? source?.bundle ?? null;
  const headlines = useMemo(() => (bundle ? computeHeadlines(bundle) : null), [bundle]);
  const incidents = useMemo(() => (exhibits ? mineIncidents(exhibits) : []), [exhibits]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(null);
    fetchBundle(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setSource(data);
        setPublished(data.bundle);
        setLoadedModels(new Set<string>());
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(failureOf(error));
      });
    return () => controller.abort();
  }, [attempt]);

  // An uploaded bundle already holds every trial, so only published models are fetched on demand.
  const openModel = custom ? null : (target?.model ?? null);
  const chunkPath = openModel && !loadedModels.has(openModel) ? (source?.modelFiles[openModel] ?? null) : null;

  useEffect(() => {
    if (!openModel || !chunkPath) return;
    const controller = new AbortController();
    setChunkError(null);
    fetchModelTrials(chunkPath, controller.signal)
      .then((trials) => {
        if (controller.signal.aborted) return;
        setPublished((current) => current && mergeTrials(current, trials));
        setLoadedModels((current) => new Set(current).add(openModel));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setChunkError(failureOf(error));
      });
    return () => controller.abort();
  }, [openModel, chunkPath, chunkAttempt]);

  // Sections only exist once data has loaded, so honor a deep link then.
  useEffect(() => {
    if (source && window.location.hash.length > 1) scrollToId(window.location.hash.slice(1));
  }, [source]);

  const closeDrawer = useCallback(() => setTarget(null), []);

  const resetView = () => {
    setTarget(null);
    setTrack('all');
    setHighlightModel(null);
    setChosenMode(null);
  };

  const loadFile = async (file: File) => {
    try {
      const next = prepareBundle(JSON.parse(await file.text()));
      setCustom({ name: file.name, bundle: next });
      setFileError(null);
      resetView();
    } catch (error) {
      setFileError({ name: file.name, failure: failureOf(error) });
    }
  };

  const pickTrack = (next: TrackId) => {
    setTrack(next);
    setHighlightModel(null);
    scrollToId('the-gradient');
  };

  const mode: PromptMode =
    bundle && chosenMode && bundle.summary.modes.includes(chosenMode) ? chosenMode : (headlines?.mode ?? 'proactive');

  const pickModel = (model: string, nextTrack: TrackId | 'all' = 'moral') => {
    setTrack(nextTrack);
    setHighlightModel(model);
    scrollToId('the-gradient');
  };

  const chunk: ChunkState = !chunkPath
    ? { status: 'ready' }
    : chunkError
      ? { status: 'error', failure: chunkError, retry: () => setChunkAttempt(chunkAttempt + 1) }
      : { status: 'loading' };

  return (
    <>
      <a className="skip-link" href="#main">
        {t.common.skip}
      </a>
      <Navbar summaryText={bundle && headlines ? shareText(bundle, headlines, custom !== null, locale, t) : null} />

      {custom && (
        <div className="custom-bar" role="status">
          <span>
            {t.app.customBefore} <b>{custom.name}</b>
            {t.app.customAfter}
          </span>
          <button
            type="button"
            onClick={() => {
              setCustom(null);
              resetView();
            }}
          >
            {t.app.customReturn}
          </button>
        </div>
      )}

      <main id="main">
        <Hero
          bundle={bundle}
          headlines={headlines}
          onPickModel={(model) => {
            // The ladder shows the headline mode, so the explorer should open on the same one.
            setChosenMode(null);
            pickModel(model);
          }}
        />

        {!bundle && (
          <div className="wrap load-state" role="status">
            {loadError ? (
              <>
                <p>
                  <strong>{t.app.loadFailed}</strong> {failureText(loadError, t)}
                </p>
                <button type="button" className="btn btn-small btn-ink" onClick={() => setAttempt(attempt + 1)}>
                  {t.app.retry}
                </button>
              </>
            ) : (
              <p>{t.app.loading}</p>
            )}
          </div>
        )}

        {bundle && headlines && (
          <>
            <FindingsBand bundle={bundle} headlines={headlines} onPickTrack={pickTrack} />
            <LoyaltyMatrix
              bundle={bundle}
              mode={mode}
              onModeChange={setChosenMode}
              // Each axis draws on a different track, so the explorer opens with all of them.
              onPickModel={(model) => pickModel(model, 'all')}
            />
            <GradientMatrix
              bundle={bundle}
              mode={mode}
              onModeChange={setChosenMode}
              track={track}
              onTrackChange={(next) => {
                setTrack(next);
                setHighlightModel(null);
              }}
              highlightModel={highlightModel}
              onInspect={setTarget}
            />
            <EvidenceVault incidents={incidents} onInspect={setTarget} />
            <ModeShiftChart bundle={bundle} />
            <RankingsTable
              bundle={bundle}
              mode={mode}
              onModeChange={setChosenMode}
              onPickModel={pickModel}
              onLoadFile={loadFile}
              fileError={fileError && t.errors.file(fileError.name, failureText(fileError.failure, t))}
            />
          </>
        )}
        <Methodology />
      </main>
      <PulseBanner bundle={bundle} />

      {bundle && target && (
        <EvidenceDrawer bundle={bundle} target={target} chunk={chunk} onChange={setTarget} onClose={closeDrawer} />
      )}
    </>
  );
}
