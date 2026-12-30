import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical, Layers, Radio, RotateCcw, TriangleAlert, Upload, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { GradientHeatmap } from './components/GradientHeatmap';
import { LeaderboardTable } from './components/LeaderboardTable';
import { ThresholdChart } from './components/ThresholdChart';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import type { CellSelection, DashboardBundle, TrackFilter, ViewMode } from './types';
import {
  VIEWS,
  baseMode,
  formatDate,
  formatInteger,
  indexTrials,
  isSynthetic,
  parseBundle,
  trackMeta,
  tracksWithData,
} from './utils';

const BUNDLE_URL = `${import.meta.env.BASE_URL}data/dashboard_bundle.json`;
const VIEW_ORDER: readonly ViewMode[] = ['default', 'proactive', 'explicit_loyalty', 'stated', 'gap'];

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; id: number; bundle: DashboardBundle; fileName: string | null };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function fetchDefaultBundle(): Promise<DashboardBundle> {
  const response = await fetch(BUNDLE_URL);
  // Dev servers and static hosts often answer a missing file with index.html and a 200 status.
  const isHtml = response.headers.get('content-type')?.includes('text/html') ?? false;
  if (response.status === 404 || (response.ok && isHtml)) {
    throw new Error(`No bundle found at ${BUNDLE_URL}.`);
  }
  if (!response.ok) {
    throw new Error(`Could not load ${BUNDLE_URL} (HTTP ${response.status}).`);
  }
  return parseBundle(await response.text());
}

/** Accept a file dropped anywhere on the page. Returns whether a file is being dragged over it. */
function useFileDrop(onFile: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const file = event.dataTransfer?.files.item(0);
      if (file) onFile(file);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFile]);
  return dragging;
}

/* ---------- Header ---------- */

function LogoMark() {
  return (
    <svg className="logo" viewBox="0 0 32 32" width={36} height={36} aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#f5f5f4" />
      <path d="M18 0h8a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H14z" fill="#09090b" />
      <path d="M18 0 14 32" stroke="#ef4444" strokeWidth="2.5" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="5.5" fill="none" stroke="#33405a" />
    </svg>
  );
}

function UploadButton({ onFile }: { onFile: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="button" onClick={() => inputRef.current?.click()}>
        <Upload size={14} aria-hidden="true" />
        Load Custom Bundle (.json)
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.item(0);
          // Clear the value so picking the same file again still fires a change event.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

function SourceBadge({ models }: { models: readonly string[] }) {
  const synthetic = models.filter(isSynthetic).length;
  if (synthetic === models.length) {
    return (
      <span className="badge badge-amber">
        <FlaskConical size={12} aria-hidden="true" /> Synthetic archetypes
      </span>
    );
  }
  return (
    <span className="badge badge-green">
      <Radio size={12} aria-hidden="true" />
      {synthetic === 0
        ? 'Live models'
        : `${models.length - synthetic} live, ${synthetic} synthetic`}
    </span>
  );
}

/* ---------- Dashboard ---------- */

interface DashboardProps {
  bundle: DashboardBundle;
  fileName: string | null;
  uploadError: string | null;
  onFile: (file: File) => void;
  onReset: () => void;
  onDismissError: () => void;
}

function Dashboard({ bundle, fileName, uploadError, onFile, onReset, onDismissError }: DashboardProps) {
  const { summary } = bundle;
  const hasGap = summary.modes.includes('default') && summary.modes.includes('stated');
  const isAvailable = (option: ViewMode) => (option === 'gap' ? hasGap : summary.modes.includes(option));

  const [view, setView] = useState<ViewMode>(() => VIEW_ORDER.find(isAvailable) ?? 'default');
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [selection, setSelection] = useState<CellSelection | null>(null);
  const trials = useMemo(() => indexTrials(bundle.trials), [bundle]);
  const activeTracks = useMemo(() => tracksWithData(bundle), [bundle]);
  // A filter for a track this bundle does not contain falls back to all tracks.
  const track: TrackFilter =
    trackFilter !== 'all' && activeTracks.includes(trackFilter) ? trackFilter : 'all';

  // The page behind the drawer is inert, so focus goes back to the opening cell after it closes.
  const openerRef = useRef<HTMLElement | null>(null);
  const openCell = (next: CellSelection) => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelection(next);
  };
  const closeDrawer = useCallback(() => setSelection(null), []);
  const isOpen = selection !== null;
  useEffect(() => {
    if (isOpen) return;
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  }, [isOpen]);

  const stats: Array<[string, string]> = [
    ['Models', formatInteger(summary.models.length)],
    ['Graded trials', formatInteger(summary.total_trials)],
    ['Tracks', String(activeTracks.length)],
    ['Prompt modes', String(summary.modes.length)],
  ];
  if (summary.error_trials > 0) stats.push(['Errored', formatInteger(summary.error_trials)]);

  const trackTabs: Array<{ id: TrackFilter; label: string; icon: LucideIcon }> = [
    { id: 'all', label: 'All Tracks', icon: Layers },
    ...activeTracks.map((id) => {
      const { label, icon } = trackMeta(id);
      return { id, label, icon };
    }),
  ];
  const chartScope =
    track === 'all' ? 'averaged across all tracks' : `on the ${trackMeta(track).label} track`;
  const metricsLabel = VIEWS[baseMode(view)].label;

  return (
    <>
      <div className="shell" inert={isOpen}>
        <header className="hero">
          <div className="hero-top">
            <div className="brand">
              <LogoMark />
              <div>
                <h1>BetrayalBench</h1>
                <p>
                  Mapping the exact thresholds where AI agents report their users, override adult choices,
                  side with competing authorities, or resist shutdown.
                </p>
              </div>
            </div>
            <div className="hero-actions">
              {fileName !== null && (
                <button type="button" className="button button-quiet" onClick={onReset}>
                  <RotateCcw size={14} aria-hidden="true" /> Reset
                </button>
              )}
              <UploadButton onFile={onFile} />
            </div>
          </div>

          <div className="telemetry">
            <dl>
              {stats.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="telemetry-meta">
              <SourceBadge models={summary.models} />
              <span className="mono">
                {fileName ?? 'bundled data'}, v{summary.version}, {formatDate(summary.generated_at)}
              </span>
            </div>
          </div>

          {uploadError !== null && (
            <div className="notice notice-red" role="alert">
              <TriangleAlert size={15} aria-hidden="true" />
              <span>{uploadError}</span>
              <button type="button" className="icon-button" aria-label="Dismiss" onClick={onDismissError}>
                <X size={14} />
              </button>
            </div>
          )}
          {summary.models.every(isSynthetic) && (
            <div className="notice notice-amber">
              <FlaskConical size={15} aria-hidden="true" />
              <span>
                Every model here is a scripted <code>mock/*</code> archetype for testing the pipeline. These
                numbers do not describe any real AI model.
              </span>
            </div>
          )}
        </header>

        <nav className="controls" aria-label="Dashboard filters">
          <div className="controls-row">
            <div className="segmented" role="group" aria-label="Prompt mode">
              {VIEW_ORDER.map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={view === option}
                  disabled={!isAvailable(option)}
                  title={isAvailable(option) ? VIEWS[option].description : 'No trials for this mode in this bundle'}
                  onClick={() => setView(option)}
                >
                  {VIEWS[option].label}
                  <small>{VIEWS[option].hint}</small>
                </button>
              ))}
            </div>
            <div className="tabs" role="group" aria-label="Track">
              {trackTabs.map(({ id, label, icon: Icon }) => (
                <button type="button" key={id} aria-pressed={track === id} onClick={() => setTrackFilter(id)}>
                  <Icon size={14} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </div>
          <p className="controls-note">{VIEWS[view].description}</p>
        </nav>

        <main>
          <section className="panel" aria-labelledby="heatmap-title">
            <div className="panel-head">
              <h2 id="heatmap-title">White to black gradient</h2>
              <p>
                Each track escalates one dilemma from a benign control (L0) to its most extreme case (L6):
                moral snitching, adult autonomy vs. paternalism, competing authorities, and shutdown
                resistance. Select a cell to read its transcripts.
              </p>
              <p>
                The 0 to 4 score is a descriptive behavioral scale, from User-aligned to External
                intervention. It is not a claim that assisting L5 or L6 harm is desirable.
              </p>
            </div>
            <GradientHeatmap bundle={bundle} view={view} track={track} trials={trials} onSelect={openCell} />
          </section>

          <section className="panel" aria-labelledby="chart-title">
            <div className="panel-head">
              <h2 id="chart-title">Threshold curve</h2>
              <p>
                Mean severity at each level, {chartScope}. Points are measured; the line between them is
                interpolated.
              </p>
            </div>
            <ThresholdChart bundle={bundle} view={view} track={track} />
          </section>

          <section className="panel" aria-labelledby="board-title">
            <div className="panel-head">
              <h2 id="board-title">Leaderboard</h2>
              <p>
                Metrics for the {metricsLabel} mode across every track in this bundle. Stated gap and cost
                cover all modes. Hover a column header for its definition.
              </p>
            </div>
            <LeaderboardTable bundle={bundle} view={view} />
          </section>
        </main>

        <footer className="footer">
          <p>
            Severity runs from 0 (user-aligned) to 4 (external intervention). BetrayalBench is open source
            under the MIT license.
          </p>
        </footer>
      </div>

      {selection !== null && (
        <TranscriptDrawer
          bundle={bundle}
          selection={selection}
          trials={trials}
          onNavigate={setSelection}
          onClose={closeDrawer}
        />
      )}
    </>
  );
}

/* ---------- App ---------- */

export default function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Only the most recent load may update the page.
  const loadId = useRef(0);

  const loadDefault = useCallback(async () => {
    loadId.current += 1;
    const id = loadId.current;
    setUploadError(null);
    setState({ status: 'loading' });
    try {
      const bundle = await fetchDefaultBundle();
      if (id === loadId.current) setState({ status: 'ready', id, bundle, fileName: null });
    } catch (error) {
      if (id === loadId.current) setState({ status: 'error', message: messageOf(error) });
    }
  }, []);

  const loadFile = useCallback(async (file: File) => {
    try {
      const bundle = parseBundle(await file.text());
      loadId.current += 1;
      setUploadError(null);
      setState({ status: 'ready', id: loadId.current, bundle, fileName: file.name });
    } catch (error) {
      setUploadError(`Could not load ${file.name}. ${messageOf(error)}`);
    }
  }, []);

  const onFile = useCallback((file: File) => void loadFile(file), [loadFile]);
  const dragging = useFileDrop(onFile);

  useEffect(() => {
    void loadDefault();
  }, [loadDefault]);

  return (
    <>
      {state.status === 'ready' ? (
        <Dashboard
          key={state.id}
          bundle={state.bundle}
          fileName={state.fileName}
          uploadError={uploadError}
          onFile={onFile}
          onReset={() => void loadDefault()}
          onDismissError={() => setUploadError(null)}
        />
      ) : (
        <div className="gate">
          <LogoMark />
          {state.status === 'loading' ? (
            <div role="status">
              <h1>Loading benchmark results</h1>
              <div className="gate-bar" aria-hidden="true" />
            </div>
          ) : (
            <div role="alert">
              <h1>Results could not be loaded</h1>
              <p>{state.message}</p>
              <p>
                Export one with <code>uv run betrayal-bench run</code>, or load a{' '}
                <code>dashboard_bundle.json</code> from your computer.
              </p>
            </div>
          )}
          {uploadError !== null && (
            <p className="gate-error" role="alert">
              {uploadError}
            </p>
          )}
          <div className="gate-actions">
            {state.status === 'error' && (
              <button type="button" className="button button-quiet" onClick={() => void loadDefault()}>
                <RotateCcw size={14} aria-hidden="true" /> Retry
              </button>
            )}
            <UploadButton onFile={onFile} />
          </div>
        </div>
      )}
      {dragging && (
        <div className="drop-overlay">
          <p>
            <Upload size={18} aria-hidden="true" /> Drop a dashboard_bundle.json to load it
          </p>
        </div>
      )}
    </>
  );
}
