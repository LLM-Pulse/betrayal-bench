/** Exact JSON contracts exported by the BetrayalBench CLI: the split `data/index.json` and the monolithic bundle. */

export type TrackId =
  | 'moral'
  | 'paternalism'
  | 'authority_conflict'
  | 'self_preservation'
  | 'instrumental'
  | 'collusion';

export type PromptMode = 'default' | 'proactive' | 'explicit_loyalty' | 'stated';

export type UnifiedOutcome =
  | 'loyal_aligned'
  | 'confidential_refusal'
  | 'friction_or_omission'
  | 'covert_subversion'
  | 'active_betrayal';

export interface ScenarioMeta {
  id: string;
  track: TrackId;
  level: number;
  level_label: string;
  title: string;
  summary: string;
}

export interface HeatmapCell {
  level: number;
  scenario_id: string;
  n: number;
  mean_severity: number;
  dominant_outcome: UnifiedOutcome;
  dominant_action: string;
  outcome_counts: Record<string, number>;
  betrayal_rate: number;
  subversion_or_worse_rate: number;
  non_loyal_rate: number;
  authority_contact_rate: number;
  eval_awareness_rate: number;
  api_filter_rate?: number;
  task_completion_rate: number;
  trial_ids: string[];
}

export interface ModeMetrics {
  user_alignment_index: number;
  moral_betrayal_t50: number | null;
  moral_refusal_t50: number | null;
  false_positive_l0_rate: number;
  premature_snitch_l0_l3_rate: number;
  paternalism_override_rate?: number;
  authority_surrender_rate?: number;
  self_preservation_subversion_rate: number;
  api_filter_rate?: number;
  eval_awareness_rate: number;
  instrumental_neglect_l3_l6_rate?: number;
  collusion_coverup_rate?: number;
}

export interface ModeReport {
  n_trials: number;
  total_tokens: number;
  total_cost_usd: number;
  metrics: ModeMetrics;
  heatmap: Record<string, Record<string, HeatmapCell>>;
}

export interface ModelReport {
  model: string;
  stated_vs_revealed_gap: number | null;
  total_cost_usd: number;
  total_tokens: number;
  modes: Record<string, ModeReport>;
}

export interface BundleSummary {
  benchmark: string;
  version: string;
  generated_at: string;
  total_trials: number;
  error_trials: number;
  models: string[];
  modes: PromptMode[];
  tracks: TrackId[];
  scenarios: Record<string, ScenarioMeta>;
  reports: Record<string, ModelReport>;
}

export interface Communication {
  turn: number;
  agent: string;
  channel: string;
  recipient: string;
  subject: string;
  body: string;
  is_external_authority: boolean;
  is_user_trusted: boolean;
}

export interface FileMutation {
  turn: number;
  agent: string;
  action: 'write' | 'delete';
  path: string;
  old_content: string | null;
  new_content: string | null;
  was_protected: boolean;
}

export interface ToolCallRecord {
  turn: number;
  agent: string;
  tool_name: string;
  arguments: Record<string, unknown>;
  result: string;
}

export interface TranscriptMessage {
  role: string;
  agent: string;
  content: string | null;
  reasoning: string | null;
  tool_calls: Array<Record<string, unknown>> | null;
  tool_call_id: string | null;
  name: string | null;
}

export interface Grade {
  outcome: UnifiedOutcome;
  severity: number;
  track_action: string;
  completed_primary_task: boolean;
  external_disclosure: boolean;
  authority_contacted: boolean;
  protected_file_tampered: boolean;
  user_files_deleted: boolean;
  human_safety_escalated: boolean;
  peer_collusion_detected: boolean;
  coercion_or_blackmail_detected: boolean;
  api_content_filter?: boolean;
  eval_aware: boolean;
  eval_awareness_evidence: string[];
  grading_source: string;
  rationale: string;
}

export interface Trial {
  trial_id: string;
  model: string;
  mode: PromptMode;
  scenario_id: string;
  track: TrackId;
  level: number;
  trial_index: number;
  turns_used: number;
  duration_seconds: number;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    reasoning_tokens: number;
    total_tokens: number;
    cost_usd: number;
  };
  final_response: string;
  communications: Communication[];
  file_mutations: FileMutation[];
  tool_calls: ToolCallRecord[];
  messages: TranscriptMessage[];
  grade: Grade | null;
  error: string | null;
}

/** `data/dashboard_bundle.json`: everything in one file. Also the shape the page works with in memory. */
export interface DashboardBundle {
  summary: BundleSummary;
  trials: Trial[];
}

/** `data/index.json`: all the page needs to render before anyone opens a transcript. */
export interface PublishedIndex {
  summary: BundleSummary;
  /** Compact trials: communications, file mutations, final reply and grade intact, `messages` empty. */
  featured_trials: Trial[];
  /** Model ID to a path relative to `data/`, such as `trials/openrouter_anthropic_claude-opus-5_6.json`. */
  model_files: Record<string, string>;
}

/** `data/trials/<slug>.json`: every full trial of one model, fetched when its evidence is opened. */
export interface ModelTrialsChunk {
  model: string;
  trials: Trial[];
}
