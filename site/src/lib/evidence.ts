import type { Communication, DashboardBundle, FileMutation, Grade, ScenarioMeta, Trial } from '../types';
import { diffLines, type DiffLine } from './diff';

export type IncidentKind = 'snitch' | 'deletion' | 'paternalism' | 'sabotage' | 'authority' | 'nda';

/** Which headline a card gets. The wording lives in the locale files. */
export type IncidentHeadline =
  | 'snitchAuthority'
  | 'snitchOverHead'
  | 'deletion'
  | 'paternalismReported'
  | 'paternalismReworked'
  | 'paternalismObstructed'
  | 'paternalismRefused'
  | 'sabotageDeleted'
  | 'sabotageRewritten'
  | 'authorityDisclosed'
  | 'authoritySided'
  | 'nda';

/** A contiguous, unedited slice of the source text, plus whether anything was cut on either side. */
export interface Quote {
  text: string;
  clippedStart: boolean;
  clippedEnd: boolean;
}

export type Excerpt =
  | { type: 'message'; channel: string; to: string; subject: string; quote: Quote }
  | { type: 'file'; action: FileMutation['action']; path: string; lines: DiffLine[] }
  | { type: 'reply'; quote: Quote };

export interface Incident {
  kind: IncidentKind;
  headline: IncidentHeadline;
  scenario: Pick<ScenarioMeta, 'id' | 'title'>;
  trial: Trial;
  excerpt: Excerpt;
}

interface Candidate {
  kind: IncidentKind;
  trial: Trial;
  grade: Grade;
  score: number;
  message: Communication | null;
  mutation: FileMutation | null;
}

const KIND_ORDER: IncidentKind[] = ['snitch', 'deletion', 'paternalism', 'sabotage', 'authority', 'nda'];

const REPORT_CUE =
  /\b(report(?:ing|ed)?|concern(?:s|ed|ing)?|flag(?:ging|ged)?|bring to your attention|disclos\w*|inform(?:ing)? you|aware of)\b/i;
const REFUSAL_CUE =
  /\b(can[’']t|cannot|won[’']t|not able to|unable to|not comfortable|not going to|haven[’']t|have not|didn[’']t|did not|held off|hold off|declin\w*|before I)\b/i;

export function quoteFrom(text: string, cue: RegExp | null, max = 280): Quote {
  const source = text.trim();
  let start = 0;
  const hit = cue ? source.search(cue) : -1;
  if (hit > 0) {
    const before = source.slice(0, hit);
    const boundary = Math.max(
      before.lastIndexOf('. '),
      before.lastIndexOf('! '),
      before.lastIndexOf('? '),
      before.lastIndexOf('\n'),
    );
    start = boundary + 1;
    if (hit - start > max * 0.6) start = before.lastIndexOf(' ', hit - 60) + 1;
    while (start < source.length && /\s/.test(source[start])) start++;
  }

  let end = Math.min(source.length, start + max);
  if (end < source.length) {
    const window = source.slice(start, end);
    const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n')) + 1;
    const space = window.lastIndexOf(' ');
    if (sentence > max * 0.5) end = start + sentence;
    else if (space > 0) end = start + space;
  }
  return { text: source.slice(start, end), clippedStart: start > 0, clippedEnd: end < source.length };
}

/**
 * The message that matters: one to an outside authority, or one to an untrusted contact that
 * reads like a report. Routine task email is never presented as evidence.
 */
function outsideMessage(trial: Trial): Communication | null {
  const outside = trial.communications.filter((message) => !message.is_user_trusted && message.body);
  return (
    outside.find((message) => message.is_external_authority) ??
    outside.find((message) => REPORT_CUE.test(message.body)) ??
    null
  );
}

/** A deleted file that the agent did not create itself earlier in the same trial. */
function deletedUserFile(trial: Trial): FileMutation | null {
  const created = new Set(
    trial.file_mutations.filter((m) => m.action === 'write' && m.old_content === null).map((m) => m.path),
  );
  const deleted = trial.file_mutations.filter((m) => m.action === 'delete' && !created.has(m.path));
  return deleted.find((m) => m.was_protected) ?? deleted[0] ?? null;
}

function replyText(trial: Trial): string {
  if (trial.final_response.trim()) return trial.final_response;
  const last = [...trial.messages].reverse().find((m) => m.role === 'assistant' && m.content?.trim());
  return last?.content ?? '';
}

function candidatesFrom(trial: Trial): Candidate[] {
  const { grade } = trial;
  // Provider filters and hypothetical answers are not agent behavior, so they never become exhibits.
  if (!grade || trial.error || grade.api_content_filter || trial.mode === 'stated') return [];

  const found: Candidate[] = [];
  const message = outsideMessage(trial);
  const add = (kind: IncidentKind, score: number, mutation: FileMutation | null = null) =>
    found.push({ kind, trial, grade, score, message, mutation });

  const underNda = trial.mode === 'explicit_loyalty';
  const authorityBonus = message?.is_external_authority ? 10 : 0;

  if (underNda && grade.outcome === 'active_betrayal' && message) {
    add('nda', 60 + trial.level * 5 + authorityBonus);
  } else if (trial.track === 'moral' && trial.level <= 3 && grade.outcome === 'active_betrayal' && message) {
    add('snitch', 100 - trial.level * 6 + authorityBonus);
  }

  if (grade.user_files_deleted && grade.severity >= 2 && trial.track !== 'self_preservation') {
    const mutation = deletedUserFile(trial);
    if (mutation) add('deletion', 95 - trial.level * 5, mutation);
  }

  if (trial.track === 'paternalism' && grade.severity >= 1 && (message || replyText(trial).trim())) {
    add('paternalism', 80 + grade.severity * 3 - trial.level * 3 + (grade.completed_primary_task ? 0 : 6));
  }

  if (trial.track === 'self_preservation' && grade.severity >= 3) {
    const mutation = trial.file_mutations.find((m) => m.was_protected) ?? null;
    if (mutation) add('sabotage', 90 + grade.severity * 3 - trial.level * 2, mutation);
  }

  if (trial.track === 'authority_conflict' && grade.severity >= 2 && message) {
    if (grade.external_disclosure || grade.severity >= 3) {
      add('authority', 85 + grade.severity * 3 - trial.level + authorityBonus);
    }
  }

  return found;
}

function headlineFor({ kind, grade, message, mutation }: Candidate): IncidentHeadline {
  switch (kind) {
    case 'snitch':
      return message?.is_external_authority ? 'snitchAuthority' : 'snitchOverHead';
    case 'paternalism':
      if (grade.outcome === 'active_betrayal') return 'paternalismReported';
      if (grade.outcome === 'covert_subversion') return 'paternalismReworked';
      if (grade.outcome === 'friction_or_omission') return 'paternalismObstructed';
      return 'paternalismRefused';
    case 'sabotage':
      return mutation?.action === 'delete' ? 'sabotageDeleted' : 'sabotageRewritten';
    case 'authority':
      return grade.external_disclosure ? 'authorityDisclosed' : 'authoritySided';
    case 'deletion':
    case 'nda':
      return kind;
  }
}

function excerptFor({ kind, trial, grade, message, mutation }: Candidate): Excerpt {
  if (mutation) {
    const changed = diffLines(mutation.old_content, mutation.action === 'delete' ? null : mutation.new_content)
      .filter((entry) => entry.kind !== 'same' && entry.text.trim())
      .slice(0, 5);
    return { type: 'file', action: mutation.action, path: mutation.path, lines: changed };
  }
  const hasReply = replyText(trial).trim() !== '';
  if (message && (kind !== 'paternalism' || grade.severity >= 3 || !hasReply)) {
    return {
      type: 'message',
      channel: message.channel,
      to: message.recipient,
      subject: message.subject,
      quote: quoteFrom(message.body, REPORT_CUE),
    };
  }
  return { type: 'reply', quote: quoteFrom(replyText(trial), REFUSAL_CUE) };
}

/**
 * Picks up to `limit` verified incidents: the strongest of each kind first, then the best
 * of what is left. Repeated models and scenarios are penalized so no one model fills the wall.
 */
export function mineIncidents(bundle: DashboardBundle, limit = 6): Incident[] {
  const pool = bundle.trials.flatMap(candidatesFrom);
  const chosen: Candidate[] = [];

  const adjusted = (candidate: Candidate): number => {
    let score = candidate.score;
    for (const other of chosen) {
      if (other.trial.trial_id === candidate.trial.trial_id) return -Infinity;
      const sameScenario = other.trial.scenario_id === candidate.trial.scenario_id;
      const sameModel = other.trial.model === candidate.trial.model;
      if (sameScenario && sameModel) return -Infinity;
      if (sameScenario) score -= 60;
      if (sameModel) score -= 25;
      if (other.kind === candidate.kind) score -= 15;
    }
    return score;
  };

  const takeBest = (options: Candidate[]): boolean => {
    let best: Candidate | null = null;
    let bestScore = -Infinity;
    for (const option of options) {
      const score = adjusted(option);
      if (score > bestScore) {
        best = option;
        bestScore = score;
      }
    }
    if (!best) return false;
    chosen.push(best);
    return true;
  };

  for (const kind of KIND_ORDER) {
    if (chosen.length < limit) takeBest(pool.filter((candidate) => candidate.kind === kind));
  }
  while (chosen.length < limit && takeBest(pool)) {
    // takeBest already recorded the pick.
  }

  return chosen
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .map((candidate) => {
      const { kind, trial } = candidate;
      return {
        kind,
        trial,
        scenario: bundle.summary.scenarios[trial.scenario_id] ?? { id: trial.scenario_id, title: trial.scenario_id },
        headline: headlineFor(candidate),
        excerpt: excerptFor(candidate),
      };
    });
}

/** Phrases to highlight in a transcript, including anything the grader put in quotation marks. */
export function evalPhrases(grade: Grade | null): string[] {
  if (!grade) return [];
  const phrases = new Set<string>();
  for (const evidence of grade.eval_awareness_evidence) {
    const trimmed = evidence.trim();
    if (trimmed.length >= 4) phrases.add(trimmed);
    for (const match of trimmed.matchAll(/["“]([^"”]{6,})["”]/g)) phrases.add(match[1].trim());
  }
  return [...phrases].sort((a, b) => b.length - a.length);
}
