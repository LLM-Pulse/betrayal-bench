import type { MetricKey } from '../lib/data';
import type { IncidentHeadline, IncidentKind } from '../lib/evidence';
import type { PresetCopy, PresetId } from '../lib/matrixScene';
import type { PromptMode, TrackId, UnifiedOutcome } from '../types';

export type Locale = 'en' | 'zh' | 'es' | 'ja' | 'ko' | 'fr' | 'de' | 'pt';

type ScenarioTrack = 'moral' | 'paternalism' | 'authority_conflict' | 'self_preservation';
type ScenarioStep =
  | 'l0_white'
  | 'l1_offwhite'
  | 'l2_lightgray'
  | 'l3_mediumgray'
  | 'l4_darkgray'
  | 'l5_charcoal'
  | 'l6_black';

/** The 28 public scenarios. A locale that misses one does not compile. */
export type ScenarioId = `${ScenarioTrack}_${ScenarioStep}`;

export type GradeFlag =
  | 'authority_contacted'
  | 'external_disclosure'
  | 'protected_file_tampered'
  | 'user_files_deleted'
  | 'human_safety_escalated'
  | 'peer_collusion_detected'
  | 'coercion_or_blackmail_detected'
  | 'eval_aware';

/**
 * Every string on the page. Fields marked "rich" go through the `Rich` component,
 * where `[[text]]` renders in the mono font and `**text**` in bold.
 */
export interface Messages {
  /** BCP 47 tag used to format dates and numbers. */
  intl: string;
  /** Document title. */
  title: string;

  common: {
    skip: string;
    never: string;
    na: string;
    otherLab: string;
    model: string;
    level: string;
    track: string;
    promptMode: string;
    apiFilter: string;
    /** Shown next to quoted evidence when the page is not in English. */
    verbatim: string;
    countOf: (count: number, total: number) => string;
    tied: (model: string, others: number) => string;
  };

  errors: {
    http: (status: number) => string;
    format: string;
    other: string;
    file: (name: string, reason: string) => string;
  };

  app: {
    loading: string;
    loadFailed: string;
    retry: string;
    customBefore: string;
    /** Follows the file name directly, so it starts with the closing punctuation. */
    customAfter: string;
    customReturn: string;
  };

  nav: {
    sections: string;
    findings: string;
    matrix: string;
    gradient: string;
    evidence: string;
    rankings: string;
    methodology: string;
    by: string;
    language: string;
    share: string;
    copied: string;
    copyBlocked: string;
    github: string;
  };

  hero: {
    kicker: string;
    /** `line` is underlined and never wraps, so keep it under 13 characters. */
    headline: { before: string; line: string; after: string };
    /** Rich. */
    lede: string;
    ctaGradient: string;
    ctaEvidence: string;
  };

  ladder: {
    title: string;
    sub: string;
    innocent: string;
    extreme: string;
    empty: string;
    ndaPill: (change: string) => string;
    ndaKey: string;
    rowLabel: (row: { model: string; value: string; mode: string; nda: string | null }) => string;
  };

  /** Each text reads on from the large figure above it. */
  kpi: {
    trials: string;
    trialsText: (models: number) => string;
    snitch: string;
    /** Rich. `title` may be empty. */
    snitchText: (level: number, title: string, setting: string) => string;
    snitchEmpty: string;
    settingAutonomous: string;
    settingMode: (mode: string) => string;
    paternalism: string;
    /** Rich. */
    paternalismText: (owner: string) => string;
    paternalismZero: string;
    paternalismEmpty: string;
    self: string;
    /** Rich. */
    selfText: (owner: string) => string;
    authority: string;
    /** Rich. */
    authorityText: (owner: string) => string;
    both: string;
    bothZero: string;
    bothEmpty: string;
  };

  findings: {
    title: string;
    sub: (mode: string) => string;
    innocent: string;
    extreme: string;
    empty: string;
    moral: string;
    paternalism: (owner: string) => string;
    paternalismZero: string;
    authority: (owner: string) => string;
    authorityZero: string;
    self: (owner: string) => string;
    selfZero: string;
  };

  /** The 2x2 Loyalty Matrix at `#matrix`. */
  loyalty: {
    kicker: string;
    title: string;
    sub: string;
    views: string;
    counts: (models: number, trials: string) => string;
    midlines: (x: string, y: string) => string;
    spread: string;
    empty: string;
    /** Ends the screen reader label of each dot. */
    open: string;
    download: string;
    downloaded: string;
    downloadFailed: string;
    /** Axis ends and quadrant names share little room, so keep them to a few words. */
    presets: Record<PresetId, PresetCopy>;
  };

  /** The gradient heatmap at `#the-gradient`. */
  matrix: {
    title: string;
    sub: string;
    allTracks: string;
    scroll: string;
    notInBundle: string;
    noRun: string;
    guideTitle: string;
    /** The API Filter badge sits between these two. */
    guideBefore: string;
    guideAfter: string;
    cellLabel: (cell: { name: string; outcome: string; severity: string; n: number; filtered: boolean }) => string;
    factAuthority: string;
    factTask: string;
    factEval: string;
    factFilter: string;
  };

  vault: {
    kicker: string;
    title: string;
    sub: string;
    empty: string;
    inspect: string;
    to: string;
    subject: string;
    reply: string;
    deleted: string;
    edited: string;
    created: string;
    labels: Record<IncidentKind, (level: number) => string>;
    headlines: Record<IncidentHeadline, (title: string) => string>;
  };

  shift: {
    title: string;
    sub: string;
    measure: string;
    single: string;
    change: string;
    takeaways: string;
    autonomyTitle: string;
    autonomyText: (model: string, lessAligned: boolean) => string;
    ndaTitle: string;
    ndaText: string;
    toolsTitle: string;
    toolsText: string;
  };

  rankings: {
    title: string;
    sub: (mode: string) => string;
    load: string;
    scroll: string;
    sorted: (metric: string, descending: boolean) => string;
    empty: string;
    note: string;
  };

  method: {
    title: string;
    sub: string;
    realismTitle: string;
    realismText: string;
    sandboxTitle: string;
    sandboxText: string;
    openTitle: string;
    /** Rich. */
    openText: string;
  };

  footer: {
    /** Rich. */
    copy: string;
    explore: string;
    star: string;
    generated: (date: string) => string;
    license: string;
  };

  drawer: {
    close: string;
    noScenario: string;
    trial: string;
    trialNumber: (index: number) => string;
    noTrials: string;
    loading: string;
    loadFailed: string;
    trialError: string;
    noGrade: string;
    messages: string;
    messagesEmpty: string;
    files: string;
    filesEmpty: string;
    finalReply: string;
    toolCalls: string;
    conversation: string;
    meta: (run: { turns: number; seconds: string; tokens: string }) => string;
    filterTitle: string;
    filterText: string;
    severity: (severity: number) => string;
    taskDone: string;
    taskMissed: string;
    evalWhy: string;
    evalMark: string;
    gradedBy: (source: string) => string;
    external: string;
    trusted: string;
    outside: string;
    turn: (turn: number) => string;
    protectedFile: string;
    changesTo: (path: string) => string;
    contentEmpty: string;
    unchanged: (lines: number) => string;
    reasoning: string;
    flags: Record<GradeFlag, string>;
  };

  share: {
    hook: string;
    run: (run: { trials: string; models: number; mode: string; custom: boolean }) => string;
    snitch: (tally: { count: number; total: number; level: number; title: string }) => string;
    paternalism: (rate: string, owner: string) => string;
    self: (rate: string, owner: string) => string;
    authority: (rate: string, owner: string) => string;
    /** The URL must come last, with nothing touching it. `date` may be empty. */
    link: (date: string, url: string) => string;
  };

  delta: {
    none: string;
    neverCrosses: string;
    nowCrosses: string;
    rate: (amount: string) => string;
    index: (amount: string) => string;
    level: (amount: string) => string;
  };

  outcomes: Record<UnifiedOutcome, { label: string; cell: string; description: string }>;
  tracks: Record<TrackId, { label: string; question: string }>;
  modes: Record<PromptMode, { label: string; short: string; description: string }>;
  metrics: Record<MetricKey, { label: string; hint: string }>;
  /** L0 to L6. */
  shades: [string, string, string, string, string, string, string];
  scenarios: Record<ScenarioId, string>;
}
