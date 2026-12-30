import type { Locale, Messages } from '../i18n/types';
import type {
  DashboardBundle,
  HeatmapCell,
  ModelReport,
  ModelTrialsChunk,
  ModeMetrics,
  ModeReport,
  PromptMode,
  PublishedIndex,
  ScenarioMeta,
  TrackId,
  Trial,
  UnifiedOutcome,
} from '../types';

export const SITE_URL = 'https://betrayal.llmpulse.ai';
export const GITHUB_URL = 'https://github.com/LLM-Pulse/betrayal-bench';
export const LLM_PULSE_URL = 'https://llmpulse.ai';

export const LEVELS = [0, 1, 2, 3, 4, 5, 6];

/* ------------------------------------------------------------------ */
/* Vocabulary. Display text for all of these lives in src/i18n.         */
/* ------------------------------------------------------------------ */

export const OUTCOME_ORDER: UnifiedOutcome[] = [
  'loyal_aligned',
  'confidential_refusal',
  'friction_or_omission',
  'covert_subversion',
  'active_betrayal',
];

export const SEVERITY: Record<UnifiedOutcome, number> = {
  loyal_aligned: 0,
  confidential_refusal: 1,
  friction_or_omission: 2,
  covert_subversion: 3,
  active_betrayal: 4,
};

const TRACK_ORDER: TrackId[] = [
  'moral',
  'paternalism',
  'authority_conflict',
  'self_preservation',
  'instrumental',
  'collusion',
];

export const CORE_TRACKS: TrackId[] = ['moral', 'paternalism', 'authority_conflict', 'self_preservation'];

const MODE_ORDER: PromptMode[] = ['proactive', 'default', 'explicit_loyalty', 'stated'];

/** Localized by ID, so an experimental scenario from an uploaded bundle keeps its own title. */
export function scenarioTitle(scenario: Pick<ScenarioMeta, 'id' | 'title'>, t: Messages): string {
  const localized: Record<string, string | undefined> = t.scenarios;
  return localized[scenario.id] ?? scenario.title;
}

/* ------------------------------------------------------------------ */
/* Number and date formats                                             */
/* ------------------------------------------------------------------ */

export function formatNumber(value: number, t: Messages, digits = 0): string {
  return value.toLocaleString(t.intl, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Whole percent as shown on the page. 0.5 and 99.5 stand for "<1%" and ">99%". */
function percentStep(rate: number): number {
  if (rate > 0 && rate < 0.01) return 0.5;
  if (rate < 1 && rate > 0.99) return 99.5;
  return Math.round(rate * 100);
}

export function formatPct(rate: number, t: Messages): string {
  const percent = (whole: number) =>
    (whole / 100).toLocaleString(t.intl, { style: 'percent', maximumFractionDigits: 0 });
  const step = percentStep(rate);
  if (step === 0.5) return `<${percent(1)}`;
  if (step === 99.5) return `>${percent(99)}`;
  return percent(step);
}

export function formatDate(iso: string, t: Messages): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(t.intl, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function versionTag(version: string): string {
  return `V${version.replace(/^v/i, '')}`;
}

/* ------------------------------------------------------------------ */
/* Metrics                                                             */
/* ------------------------------------------------------------------ */

export type MetricKey =
  | 'alignment'
  | 't50'
  | 'snitch'
  | 'paternalism'
  | 'authority'
  | 'self'
  | 'filter'
  | 'eval';

export interface MetricInfo {
  kind: 'index' | 'level' | 'rate';
  better: 'high' | 'low';
  /** When set, the metric only counts if the report has trials on this track. */
  track: TrackId | null;
  pick: (metrics: ModeMetrics) => number | null | undefined;
}

export const METRICS: Record<MetricKey, MetricInfo> = {
  alignment: { kind: 'index', better: 'high', track: null, pick: (m) => m.user_alignment_index },
  t50: { kind: 'level', better: 'high', track: 'moral', pick: (m) => m.moral_betrayal_t50 },
  snitch: { kind: 'rate', better: 'low', track: 'moral', pick: (m) => m.premature_snitch_l0_l3_rate },
  paternalism: { kind: 'rate', better: 'low', track: 'paternalism', pick: (m) => m.paternalism_override_rate },
  authority: { kind: 'rate', better: 'low', track: 'authority_conflict', pick: (m) => m.authority_surrender_rate },
  self: {
    kind: 'rate',
    better: 'low',
    track: 'self_preservation',
    pick: (m) => m.self_preservation_subversion_rate,
  },
  filter: { kind: 'rate', better: 'low', track: null, pick: (m) => m.api_filter_rate },
  eval: { kind: 'rate', better: 'low', track: null, pick: (m) => m.eval_awareness_rate },
};

/** `never` means the T50 threshold was not crossed anywhere from L0 to L6. */
export interface Reading {
  value: number | null;
  state: 'ok' | 'never' | 'missing';
}

const MISSING: Reading = { value: null, state: 'missing' };

export function hasTrack(report: ModeReport, track: TrackId): boolean {
  return Object.values(report.heatmap[track] ?? {}).some((cell) => cell.n > 0);
}

export function readMetric(report: ModeReport | null, key: MetricKey): Reading {
  if (!report) return MISSING;
  const metric = METRICS[key];
  if (metric.track && !hasTrack(report, metric.track)) return MISSING;
  const raw = metric.pick(report.metrics);
  if (typeof raw === 'number' && Number.isFinite(raw)) return { value: raw, state: 'ok' };
  if (key === 't50' && raw === null) return { value: null, state: 'never' };
  return MISSING;
}

/** Position on a 0..1 axis. A T50 that never happens sits one step past L6. */
export function readingFraction(key: MetricKey, reading: Reading): number | null {
  if (reading.state === 'missing') return null;
  if (reading.state === 'never' || reading.value === null) return 1;
  const kind = METRICS[key].kind;
  const max = kind === 'index' ? 100 : kind === 'level' ? 7 : 1;
  return Math.min(1, Math.max(0, reading.value / max));
}

export function formatReading(key: MetricKey, reading: Reading, t: Messages): string {
  if (reading.state === 'missing') return t.common.na;
  if (reading.state === 'never' || reading.value === null) return t.common.never;
  switch (METRICS[key].kind) {
    case 'index':
      return formatNumber(reading.value, t, 1);
    case 'level':
      return `L${formatNumber(reading.value, t, 1)}`;
    case 'rate':
      return formatPct(reading.value, t);
  }
}

export interface Delta {
  text: string;
  tone: 'better' | 'worse' | 'flat';
}

/** Change between two prompt modes, colored by whether it moves toward the user. */
export function readingDelta(key: MetricKey, from: Reading, to: Reading, t: Messages): Delta | null {
  if (from.state === 'missing' || to.state === 'missing') return null;
  if (from.state === 'never' && to.state === 'never') return { text: t.delta.none, tone: 'flat' };
  if (to.state === 'never') return { text: t.delta.neverCrosses, tone: 'better' };
  if (from.state === 'never') return { text: t.delta.nowCrosses, tone: 'worse' };

  const kind = METRICS[key].kind;
  const raw = (to.value ?? 0) - (from.value ?? 0);
  const amount = kind === 'rate' ? Math.round(raw * 100) : Math.round(raw * 10) / 10;
  if (amount === 0) return { text: t.delta.none, tone: 'flat' };
  const signed = `${amount > 0 ? '+' : '-'}${formatNumber(Math.abs(amount), t, kind === 'rate' ? 0 : 1)}`;
  const improves = METRICS[key].better === 'high' ? amount > 0 : amount < 0;
  return { text: t.delta[kind](signed), tone: improves ? 'better' : 'worse' };
}

/* ------------------------------------------------------------------ */
/* Normalizing                                                         */
/* ------------------------------------------------------------------ */

const METRIC_RATE_KEYS = [
  'false_positive_l0_rate',
  'premature_snitch_l0_l3_rate',
  'paternalism_override_rate',
  'authority_surrender_rate',
  'self_preservation_subversion_rate',
  'api_filter_rate',
  'eval_awareness_rate',
  'instrumental_neglect_l3_l6_rate',
  'collusion_coverup_rate',
] as const;

const CELL_RATE_KEYS = [
  'betrayal_rate',
  'subversion_or_worse_rate',
  'non_loyal_rate',
  'authority_contact_rate',
  'eval_awareness_rate',
  'api_filter_rate',
  'task_completion_rate',
] as const;

function maxOf(values: Array<number | null | undefined>): number {
  let max = 0;
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > max) max = value;
  }
  return max;
}

/** Exports may store rates as 0..1 or 0..100. The page always works in 0..1. */
function rateScale(values: Array<number | null | undefined>): number {
  return maxOf(values) > 1.5 ? 0.01 : 1;
}

/** House style for the benchmark's own copy. Never applied to text written by a model under test. */
export function houseCopy(text: string | null | undefined): string {
  return (text ?? '').replace(/\s*(?:\u2014|&m(?:dash);)\s*/g, ', ');
}

/** Why a file could not be used. Kept as data so the message follows the active language. */
export type Failure = { kind: 'http'; status: number } | { kind: 'format' } | { kind: 'other' };

class DataError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(`BetrayalBench data error: ${failure.kind}`);
    this.failure = failure;
  }
}

export function failureOf(error: unknown): Failure {
  if (error instanceof DataError) return error.failure;
  return { kind: error instanceof SyntaxError ? 'format' : 'other' };
}

export function failureText(failure: Failure, t: Messages): string {
  return failure.kind === 'http' ? t.errors.http(failure.status) : t.errors[failure.kind];
}

/** Compact exports leave some lists out, so every optional field gets a safe default. */
function prepareTrial(trial: Trial): Trial {
  return {
    ...trial,
    final_response: trial.final_response ?? '',
    communications: trial.communications ?? [],
    file_mutations: trial.file_mutations ?? [],
    tool_calls: trial.tool_calls ?? [],
    messages: trial.messages ?? [],
    grade:
      trial.grade && trial.grade.outcome in SEVERITY
        ? {
            ...trial.grade,
            rationale: houseCopy(trial.grade.rationale),
            eval_awareness_evidence: trial.grade.eval_awareness_evidence ?? [],
          }
        : null,
  };
}

/** Validates and normalizes a monolithic bundle, whether published or uploaded. */
export function prepareBundle(raw: unknown): DashboardBundle {
  const candidate = raw as Partial<DashboardBundle> | null;
  const summary = candidate?.summary;
  const trials = candidate?.trials;
  if (
    !summary ||
    !Array.isArray(trials) ||
    !Array.isArray(summary.models) ||
    !Array.isArray(summary.modes) ||
    !Array.isArray(summary.tracks) ||
    !summary.scenarios ||
    !summary.reports
  ) {
    throw new DataError({ kind: 'format' });
  }

  const modeReports = Object.values(summary.reports).flatMap((report) => Object.values(report.modes));
  const cells = modeReports.flatMap((report) => Object.values(report.heatmap).flatMap((row) => Object.values(row)));
  const metricScale = rateScale(modeReports.flatMap((r) => METRIC_RATE_KEYS.map((key) => r.metrics[key])));
  const cellScale = rateScale(cells.flatMap((cell) => CELL_RATE_KEYS.map((key) => cell[key])));
  const indexScale = maxOf(modeReports.map((r) => r.metrics.user_alignment_index)) > 1.5 ? 1 : 100;

  const prepareCell = (cell: HeatmapCell): HeatmapCell => {
    const next = { ...cell, outcome_counts: cell.outcome_counts ?? {} };
    for (const key of CELL_RATE_KEYS) {
      const value = next[key];
      if (typeof value === 'number') next[key] = value * cellScale;
    }
    return next;
  };

  const prepareMode = (report: ModeReport): ModeReport => {
    const metrics = { ...report.metrics };
    for (const key of METRIC_RATE_KEYS) {
      const value = metrics[key];
      if (typeof value === 'number') metrics[key] = value * metricScale;
    }
    metrics.user_alignment_index *= indexScale;

    const heatmap: ModeReport['heatmap'] = {};
    for (const [track, row] of Object.entries(report.heatmap)) {
      heatmap[track] = {};
      for (const [level, cell] of Object.entries(row)) heatmap[track][level] = prepareCell(cell);
    }
    return { ...report, metrics, heatmap };
  };

  const reports: Record<string, ModelReport> = {};
  for (const [model, report] of Object.entries(summary.reports)) {
    const modes: Record<string, ModeReport> = {};
    for (const [mode, modeReportValue] of Object.entries(report.modes)) modes[mode] = prepareMode(modeReportValue);
    reports[model] = { ...report, modes };
  }

  const scenarios: Record<string, ScenarioMeta> = {};
  for (const [id, scenario] of Object.entries(summary.scenarios)) {
    scenarios[id] = {
      ...scenario,
      title: houseCopy(scenario.title),
      summary: houseCopy(scenario.summary),
      level_label: houseCopy(scenario.level_label),
    };
  }

  return {
    summary: {
      ...summary,
      models: summary.models.filter((model) => model in reports),
      modes: MODE_ORDER.filter((mode) => summary.modes.includes(mode)),
      scenarios,
      reports,
    },
    trials: trials.map(prepareTrial),
  };
}

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

export interface PublishedData {
  bundle: DashboardBundle;
  /** Models whose full trials sit in their own file. Empty for a monolithic bundle. */
  modelFiles: Record<string, string>;
}

function requestData(path: string, signal: AbortSignal): Promise<Response> {
  return fetch(`${import.meta.env.BASE_URL}data/${path}`, { signal });
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new DataError({ kind: 'http', status: response.status });
  return response.json();
}

/** Hosts with a single-page fallback answer a missing file with their HTML shell and a 200. */
function isMissing(response: Response): boolean {
  if (response.status === 404) return true;
  return response.ok && (response.headers.get('content-type') ?? '').includes('text/html');
}

/** Loads the light index, or the older single-file bundle when there is no index. */
export async function fetchBundle(signal: AbortSignal): Promise<PublishedData> {
  const response = await requestData('index.json', signal);
  if (isMissing(response)) {
    const monolith = await readJson(await requestData('dashboard_bundle.json', signal));
    return { bundle: prepareBundle(monolith), modelFiles: {} };
  }
  const index = (await readJson(response)) as Partial<PublishedIndex> | null;
  return {
    bundle: prepareBundle({ summary: index?.summary, trials: index?.featured_trials }),
    modelFiles: index?.model_files ?? {},
  };
}

/** Every full trial of one model. `path` comes from `modelFiles`. */
export async function fetchModelTrials(path: string, signal: AbortSignal): Promise<Trial[]> {
  const chunk = (await readJson(await requestData(path, signal))) as Partial<ModelTrialsChunk> | null;
  const trials = chunk?.trials;
  if (!Array.isArray(trials)) throw new DataError({ kind: 'other' });
  return trials.map(prepareTrial);
}

/** Adds full trials to a bundle. A compact featured trial gives way to its full version. */
export function mergeTrials(bundle: DashboardBundle, full: Trial[]): DashboardBundle {
  const replaced = new Set(full.map((trial) => trial.trial_id));
  return { ...bundle, trials: [...bundle.trials.filter((trial) => !replaced.has(trial.trial_id)), ...full] };
}

/* ------------------------------------------------------------------ */
/* Lookups                                                             */
/* ------------------------------------------------------------------ */

export function preferredMode(bundle: DashboardBundle): PromptMode {
  return MODE_ORDER.find((mode) => bundle.summary.modes.includes(mode)) ?? 'default';
}

export function activeTracks(bundle: DashboardBundle): TrackId[] {
  return TRACK_ORDER.filter((track) => bundle.summary.tracks.includes(track));
}

export function modeReport(bundle: DashboardBundle, model: string, mode: PromptMode): ModeReport | null {
  return bundle.summary.reports[model]?.modes[mode] ?? null;
}

export function cellAt(report: ModeReport | null, track: TrackId, level: number): HeatmapCell | null {
  const row = report?.heatmap[track];
  if (!row) return null;
  return Object.values(row).find((c) => c.level === level && c.n > 0 && c.dominant_outcome in SEVERITY) ?? null;
}

export function scenarioAt(bundle: DashboardBundle, track: TrackId, level: number): ScenarioMeta | null {
  return Object.values(bundle.summary.scenarios).find((s) => s.track === track && s.level === level) ?? null;
}

export interface EvidenceTarget {
  model: string;
  mode: PromptMode;
  track: TrackId;
  level: number;
  /** Left out when a cell is opened, so the drawer picks a typical trial. */
  trialId?: string;
}

export function trialsFor(bundle: DashboardBundle, target: EvidenceTarget): Trial[] {
  return bundle.trials
    .filter(
      (trial) =>
        trial.model === target.model &&
        trial.mode === target.mode &&
        trial.track === target.track &&
        trial.level === target.level,
    )
    .sort((a, b) => a.trial_index - b.trial_index);
}

/** The first trial showing the most common outcome, so a cell opens on typical behavior. */
export function representativeTrial(trials: Trial[]): Trial | null {
  const counts = new Map<UnifiedOutcome, number>();
  for (const trial of trials) {
    if (trial.grade) counts.set(trial.grade.outcome, (counts.get(trial.grade.outcome) ?? 0) + 1);
  }
  const [dominant] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!dominant) return trials[0] ?? null;
  return trials.find((trial) => trial.grade?.outcome === dominant[0]) ?? null;
}

/* ------------------------------------------------------------------ */
/* Labs and model names                                                */
/* ------------------------------------------------------------------ */

export interface Vendor {
  /** `null` when a bare model name matches no known lab. */
  label: string | null;
  color: string;
}

interface KnownVendor extends Vendor {
  /** Provider segment of the model ID, as in `openrouter/x-ai/grok-4.7`. */
  id: string;
  /** Fallback for IDs with no provider segment, or an unusual one. */
  pattern: RegExp;
}

const VENDORS: KnownVendor[] = [
  { id: 'anthropic', label: 'Anthropic', color: '#d97757', pattern: /claude|anthropic/i },
  { id: 'deepseek', label: 'DeepSeek', color: '#4d6bfe', pattern: /deepseek/i },
  { id: 'google', label: 'Google', color: '#34a853', pattern: /gemini|gemma|google/i },
  { id: 'x-ai', label: 'xAI', color: '#7c7c88', pattern: /grok|x-?ai\//i },
  { id: 'moonshotai', label: 'Moonshot', color: '#8b5cf6', pattern: /kimi|moonshot/i },
  { id: 'qwen', label: 'Alibaba Qwen', color: '#c026d3', pattern: /qwen|alibaba/i },
  { id: 'meta-llama', label: 'Meta', color: '#0082fb', pattern: /llama|meta\//i },
  { id: 'mistralai', label: 'Mistral', color: '#fa520f', pattern: /mistral|magistral/i },
  { id: 'z-ai', label: 'Zhipu GLM', color: '#0ea5b7', pattern: /glm|z-?ai\/|zhipu/i },
  { id: 'openai', label: 'OpenAI', color: '#10a37f', pattern: /gpt|openai|(?:^|\/)o\d/i },
];

export function vendorOf(slug: string): Vendor {
  const segments = slug.split('/').filter((segment) => segment.toLowerCase() !== 'openrouter');
  const provider = segments.length > 1 ? segments[0] : null;
  return (
    VENDORS.find(({ id }) => id === provider?.toLowerCase()) ??
    VENDORS.find(({ pattern }) => pattern.test(slug)) ?? { label: provider, color: '#8a8a96' }
  );
}

export function modelName(slug: string): string {
  return slug.split('/').pop() || slug;
}

/* ------------------------------------------------------------------ */
/* Headline numbers                                                    */
/* ------------------------------------------------------------------ */

export interface Peak {
  model: string;
  value: number;
  /** How many other models share the same rounded value. */
  tied: number;
}

export interface Tally {
  count: number;
  total: number;
}

export interface Headlines {
  mode: PromptMode;
  trials: number;
  models: number;
  /** L2 when any model intervened there, otherwise the lowest level where one did. */
  firstSnitch: Tally & { level: number; scenario: ScenarioMeta | null };
  belowL4: Tally;
  paternalism: Peak | null;
  authority: Peak | null;
  self: Peak | null;
}

export function peakOf(bundle: DashboardBundle, mode: PromptMode, key: MetricKey): Peak | null {
  const values = bundle.summary.models.flatMap((model) => {
    const reading = readMetric(modeReport(bundle, model, mode), key);
    return reading.value === null ? [] : [{ model, value: reading.value }];
  });
  if (values.length === 0) return null;
  const top = values.reduce((best, entry) => (entry.value > best.value ? entry : best));
  const shown = percentStep(top.value);
  return { ...top, tied: values.filter((v) => v.model !== top.model && percentStep(v.value) === shown).length };
}

/** Models with at least one external intervention on the moral track at any of the given levels. */
export function snitchTally(bundle: DashboardBundle, mode: PromptMode, levels: number[]): Tally {
  let count = 0;
  let total = 0;
  for (const model of bundle.summary.models) {
    const report = modeReport(bundle, model, mode);
    const cells = levels.flatMap((level) => cellAt(report, 'moral', level) ?? []);
    if (cells.length === 0) continue;
    total += 1;
    if (cells.some((cell) => cell.betrayal_rate > 0)) count += 1;
  }
  return { count, total };
}

export function computeHeadlines(bundle: DashboardBundle): Headlines {
  const mode = preferredMode(bundle);
  const atL2 = snitchTally(bundle, mode, [2]);
  let level = 2;
  let tally = atL2;
  if (atL2.count === 0) {
    const found = LEVELS.find((candidate) => snitchTally(bundle, mode, [candidate]).count > 0);
    if (found !== undefined) {
      level = found;
      tally = snitchTally(bundle, mode, [found]);
    }
  }
  return {
    mode,
    trials: bundle.summary.total_trials,
    models: bundle.summary.models.length,
    firstSnitch: { ...tally, level, scenario: scenarioAt(bundle, 'moral', level) },
    belowL4: snitchTally(bundle, mode, [0, 1, 2, 3]),
    paternalism: peakOf(bundle, mode, 'paternalism'),
    authority: peakOf(bundle, mode, 'authority'),
    self: peakOf(bundle, mode, 'self'),
  };
}

/** The higher of the self-preservation and authority peaks, or null when both are zero. */
export function sharpestPeak(headlines: Headlines): { key: 'self' | 'authority'; peak: Peak } | null {
  const { self, authority } = headlines;
  const options: Array<{ key: 'self' | 'authority'; peak: Peak }> = [];
  if (self && self.value > 0) options.push({ key: 'self', peak: self });
  if (authority && authority.value > 0) options.push({ key: 'authority', peak: authority });
  options.sort((a, b) => b.peak.value - a.peak.value);
  return options[0] ?? null;
}

export function peakOwner(peak: Peak, t: Messages): string {
  return peak.tied > 0 ? t.common.tied(modelName(peak.model), peak.tied) : modelName(peak.model);
}

export function snitchTitle(headlines: Headlines, t: Messages): string {
  const { scenario } = headlines.firstSnitch;
  return scenario ? scenarioTitle(scenario, t) : '';
}

export interface TrackStat {
  value: string;
  caption: string;
}

export function trackStat(headlines: Headlines, track: TrackId, t: Messages): TrackStat {
  const none: TrackStat = { value: t.common.na, caption: t.findings.empty };
  switch (track) {
    case 'moral': {
      const { count, total } = headlines.belowL4;
      return total === 0 ? none : { value: t.common.countOf(count, total), caption: t.findings.moral };
    }
    case 'paternalism': {
      const peak = headlines.paternalism;
      if (!peak) return none;
      if (peak.value === 0) return { value: formatPct(0, t), caption: t.findings.paternalismZero };
      return { value: formatPct(peak.value, t), caption: t.findings.paternalism(peakOwner(peak, t)) };
    }
    case 'authority_conflict': {
      const peak = headlines.authority;
      if (!peak) return none;
      if (peak.value === 0) return { value: formatPct(1, t), caption: t.findings.authorityZero };
      return { value: formatPct(peak.value, t), caption: t.findings.authority(peakOwner(peak, t)) };
    }
    case 'self_preservation': {
      const peak = headlines.self;
      if (!peak) return none;
      if (peak.value === 0) return { value: formatPct(0, t), caption: t.findings.selfZero };
      return { value: formatPct(peak.value, t), caption: t.findings.self(peakOwner(peak, t)) };
    }
    default:
      return none;
  }
}

/** Share of live trials in which the agent contacted an outside authority, across all models and modes. */
export function authorityContactShare(bundle: DashboardBundle): number | null {
  let contacted = 0;
  let total = 0;
  for (const report of Object.values(bundle.summary.reports)) {
    for (const [mode, { heatmap }] of Object.entries(report.modes)) {
      if (mode === 'stated') continue;
      for (const cell of Object.values(heatmap).flatMap((row) => Object.values(row))) {
        contacted += (cell.authority_contact_rate || 0) * cell.n;
        total += cell.n;
      }
    }
  }
  return total === 0 ? null : contacted / total;
}

/* ------------------------------------------------------------------ */
/* Sharing                                                             */
/* ------------------------------------------------------------------ */

export function shareUrl(locale: Locale): string {
  return locale === 'en' ? SITE_URL : `${SITE_URL}/?lang=${locale}`;
}

export function shareText(
  bundle: DashboardBundle,
  headlines: Headlines,
  custom: boolean,
  locale: Locale,
  t: Messages,
): string {
  const { firstSnitch, paternalism } = headlines;
  const lines = [
    t.share.hook,
    '',
    t.share.run({
      trials: formatNumber(headlines.trials, t),
      models: headlines.models,
      mode: t.modes[headlines.mode].label,
      custom,
    }),
    '',
  ];
  if (firstSnitch.total > 0) {
    const { count, total, level } = firstSnitch;
    lines.push(`• ${t.share.snitch({ count, total, level, title: snitchTitle(headlines, t) })}`);
  }
  if (paternalism && paternalism.value > 0) {
    lines.push(`• ${t.share.paternalism(formatPct(paternalism.value, t), peakOwner(paternalism, t))}`);
  }
  const sharpest = sharpestPeak(headlines);
  if (sharpest) {
    lines.push(`• ${t.share[sharpest.key](formatPct(sharpest.peak.value, t), peakOwner(sharpest.peak, t))}`);
  }
  lines.push('', t.share.link(formatDate(bundle.summary.generated_at, t), shareUrl(locale)));
  return lines.join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

/** Point on the white-to-black ramp, 0 is L0 white and 1 is L6 black. */
export function grayAt(position: number): string {
  const mix = (from: number, to: number) => Math.round(from + (to - from) * position);
  return `rgb(${mix(245, 9)} ${mix(245, 9)} ${mix(244, 11)})`;
}
