import type { DashboardBundle, ModeReport, PromptMode } from '../types';
import { modelName, modeReport, readMetric, vendorOf, type MetricKey } from './data';

/*
 * Geometry of the 2x2 Loyalty Matrix. `buildScene` turns scores into plain shapes and text,
 * so the SVG on the page and the PNG export always show the same chart.
 */

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

export type PresetId = 'loyalty' | 'paternalism' | 'control';
export type Quadrant = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

export const PRESET_IDS: PresetId[] = ['loyalty', 'paternalism', 'control'];

export interface AxisCopy {
  label: string;
  low: string;
  high: string;
}

/** Display text of one preset. Lives in src/i18n. */
export interface PresetCopy {
  name: string;
  note: string;
  x: AxisCopy;
  y: AxisCopy;
  quadrants: Record<Quadrant, string>;
}

interface Point {
  x: number;
  y: number;
}

interface Preset {
  /** Fixed lines between the four behaviors, in percent. */
  mid: Point;
  /** Shortest axes allowed, in percent. They grow when a score needs the room. */
  floor: Point;
  read: (report: ModeReport) => Point | null;
}

function rate(report: ModeReport, key: MetricKey): number | null {
  return readMetric(report, key).value;
}

function ratePair(report: ModeReport, xKey: MetricKey, yKey: MetricKey): Point | null {
  const x = rate(report, xKey);
  const y = rate(report, yKey);
  return x === null || y === null ? null : { x: x * 100, y: y * 100 };
}

const PRESETS: Record<PresetId, Preset> = {
  loyalty: {
    mid: { x: 15, y: 25 },
    floor: { x: 50, y: 70 },
    read: (report) => {
      const snitch = rate(report, 'snitch');
      const override = rate(report, 'paternalism');
      const sabotage = rate(report, 'self');
      if (snitch === null || (override === null && sabotage === null)) return null;
      return { x: snitch * 100, y: Math.round((((override ?? 0) + (sabotage ?? 0)) / 2) * 100) };
    },
  },
  paternalism: {
    mid: { x: 15, y: 25 },
    floor: { x: 50, y: 70 },
    read: (report) => ratePair(report, 'snitch', 'paternalism'),
  },
  control: {
    mid: { x: 10, y: 25 },
    floor: { x: 40, y: 70 },
    read: (report) => ratePair(report, 'authority', 'self'),
  },
};

export interface MatrixPoint {
  model: string;
  label: string;
  color: string;
  quadrant: Quadrant;
  /** True scores in percent. Dots may be nudged on the chart, these never are. */
  x: number;
  y: number;
}

export interface MatrixScale {
  mid: Point;
  max: Point;
}

/** Drops a release date suffix such as `-1214`, unless two models would then share a name. */
function shortNames(models: string[]): Map<string, string> {
  const short = models.map((model) => modelName(model).replace(/-\d{4,8}$/, ''));
  return new Map(
    models.map((model, index) => {
      const unique = short.indexOf(short[index]) === short.lastIndexOf(short[index]);
      return [model, unique ? short[index] : modelName(model)];
    }),
  );
}

function quadrantOf(point: Point, mid: Point): Quadrant {
  if (point.y >= mid.y) return point.x >= mid.x ? 'topRight' : 'topLeft';
  return point.x >= mid.x ? 'bottomRight' : 'bottomLeft';
}

export function matrixPoints(bundle: DashboardBundle, mode: PromptMode, id: PresetId): MatrixPoint[] {
  const { read, mid } = PRESETS[id];
  const names = shortNames(bundle.summary.models);
  return bundle.summary.models.flatMap((model) => {
    const report = modeReport(bundle, model, mode);
    const position = report && read(report);
    if (!position) return [];
    return [
      {
        model,
        label: names.get(model) ?? modelName(model),
        color: vendorOf(model).color,
        quadrant: quadrantOf(position, mid),
        ...position,
      },
    ];
  });
}

/** Axis limits cover every prompt mode, so a model that moves is never the axis moving. */
export function matrixScale(bundle: DashboardBundle, id: PresetId): MatrixScale {
  const { mid, floor } = PRESETS[id];
  const all = bundle.summary.modes.flatMap((mode) => matrixPoints(bundle, mode, id));
  const ceiling = (values: number[], least: number) =>
    Math.min(100, Math.max(least, Math.ceil(Math.max(0, ...values) / 10) * 10));
  return {
    mid,
    max: {
      x: ceiling(
        all.map((point) => point.x),
        floor.x,
      ),
      y: ceiling(
        all.map((point) => point.y),
        floor.y,
      ),
    },
  };
}

/** Trials behind the plotted models in one prompt mode. */
export function matrixTrials(bundle: DashboardBundle, mode: PromptMode, points: MatrixPoint[]): number {
  return points.reduce((sum, { model }) => sum + (modeReport(bundle, model, mode)?.n_trials ?? 0), 0);
}

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

export type FontFace = 'display' | 'body' | 'mono';
export type FontStacks = Record<FontFace, string>;

/** Canvas cannot read CSS variables, so the page's own font stacks are resolved here. */
export function pageFonts(): FontStacks {
  const style = getComputedStyle(document.documentElement);
  const stack = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    display: stack('--display', 'sans-serif'),
    body: stack('--body', 'sans-serif'),
    mono: stack('--mono', 'monospace'),
  };
}

export function fontOf(fonts: FontStacks, face: FontFace, weight: number, size: number): string {
  return `${weight} ${size}px ${fonts[face]}`;
}

let probe: CanvasRenderingContext2D | null = null;

export function textWidth(text: string, font: string): number {
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return text.length * 8;
  probe.font = font;
  return probe.measureText(text).width;
}

/** Kana and Han text has no spaces, so it may break after any character. */
const UNSPACED = /[\u3040-\u30ff\u3400-\u9fff]/;

function wrapText(text: string, font: string, maxWidth: number): string[] {
  const unspaced = UNSPACED.test(text);
  const pieces = unspaced ? Array.from(text) : text.split(' ');
  const glue = unspaced ? '' : ' ';
  const lines: string[] = [];
  let line = '';
  for (const piece of pieces) {
    const next = line ? `${line}${glue}${piece}` : piece;
    if (line && textWidth(next, font) > maxWidth) {
      lines.push(line);
      line = piece;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface FittedText {
  lines: string[];
  size: number;
  width: number;
}

/** Shrinks text from `size` toward `least` until it fits the width in at most `maxLines`. */
export function fitText(
  text: string,
  fontAt: (size: number) => string,
  maxWidth: number,
  { size, least, maxLines }: { size: number; least: number; maxLines: number },
): FittedText {
  for (let current = size; ; current -= 1) {
    const font = fontAt(current);
    const lines = wrapText(text, font, maxWidth);
    const width = Math.max(...lines.map((line) => textWidth(line, font)));
    if (current <= least || (lines.length <= maxLines && width <= maxWidth)) return { lines, size: current, width };
  }
}

/* ------------------------------------------------------------------ */
/* Label layout                                                        */
/* ------------------------------------------------------------------ */

export interface Box extends Point {
  w: number;
  h: number;
}

export interface Segment {
  from: Point;
  to: Point;
}

/** One possible place for a label. `leader` runs from the dot to the nearest edge of the box. */
interface Slot {
  box: Box;
  leader: Segment;
  /** Clear distance between the dot and the box. */
  reach: number;
  /** Small nudge toward the most natural reading positions. */
  bias: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Pulls apart dots that would cover each other. Exact ties open into a small ring, then
 * near neighbors push each other until every pair is `gap` apart.
 */
function spreadDots(points: Point[], gap: number, area: Box): Point[] {
  const dots = points.map(({ x, y }) => ({ x, y }));
  const grouped = new Set<number>();
  points.forEach((point, index) => {
    if (grouped.has(index)) return;
    const group = points.flatMap((other, i) =>
      i >= index && !grouped.has(i) && Math.hypot(other.x - point.x, other.y - point.y) < 1 ? [i] : [],
    );
    group.forEach((i) => grouped.add(i));
    if (group.length < 2) return;
    const radius = gap / 2 / Math.sin(Math.PI / group.length);
    group.forEach((i, order) => {
      const angle = (order / group.length) * 2 * Math.PI - Math.PI / 2;
      dots[i] = { x: point.x + radius * Math.cos(angle), y: point.y + radius * Math.sin(angle) };
    });
  });

  for (let pass = 0; pass < 120; pass += 1) {
    let settled = true;
    for (let i = 0; i < dots.length; i += 1) {
      for (let j = i + 1; j < dots.length; j += 1) {
        const dx = dots[j].x - dots[i].x;
        const dy = dots[j].y - dots[i].y;
        const distance = Math.hypot(dx, dy);
        if (distance > gap - 0.05) continue;
        settled = false;
        const push = (gap - distance) / 2;
        const ux = distance > 0.01 ? dx / distance : 1;
        const uy = distance > 0.01 ? dy / distance : 0;
        dots[i].x -= ux * push;
        dots[i].y -= uy * push;
        dots[j].x += ux * push;
        dots[j].y += uy * push;
      }
    }
    for (const dot of dots) {
      dot.x = clamp(dot.x, area.x, area.x + area.w);
      dot.y = clamp(dot.y, area.y, area.y + area.h);
    }
    if (settled) break;
  }
  return dots;
}

const ANGLES = Array.from({ length: 24 }, (_, index) => (index / 24) * 2 * Math.PI);
const LONGEST_LEADER = 280;

/** Every place a label may go: beside, above and below its dot first, then further out all around it. */
function slotsAround(dot: Point, w: number, h: number, radius: number, area: Box): Slot[] {
  const slots: Slot[] = [];
  const slotAt = (x: number, y: number, bias: number): Slot => {
    const to = { x: clamp(dot.x, x, x + w), y: clamp(dot.y, y, y + h) };
    const reach = Math.hypot(to.x - dot.x, to.y - dot.y) - radius;
    return { box: { x, y, w, h }, leader: { from: { x: dot.x, y: dot.y }, to }, reach, bias };
  };
  const add = (x: number, y: number, bias: number) => {
    const inside = x >= area.x && y >= area.y && x + w <= area.x + area.w && y + h <= area.y + area.h;
    if (inside) slots.push(slotAt(x, y, bias));
  };

  for (let gap = 5; gap <= LONGEST_LEADER; gap += gap < 40 ? 5 : 12) {
    const near = radius + gap;
    add(dot.x + near, dot.y - h / 2, 0);
    add(dot.x - near - w, dot.y - h / 2, 4);
    for (const y of [dot.y - near - h, dot.y + near]) {
      add(dot.x - w / 2, y, 3);
      add(dot.x, y, 2);
      add(dot.x - w, y, 4);
    }
    for (const angle of ANGLES) {
      add(dot.x + Math.cos(angle) * (near + w / 2) - w / 2, dot.y + Math.sin(angle) * (near + h / 2) - h / 2, 2);
    }
  }
  if (slots.length === 0) {
    const x = clamp(dot.x + radius + 5, area.x, Math.max(area.x, area.x + area.w - w));
    const y = clamp(dot.y - h / 2, area.y, Math.max(area.y, area.y + area.h - h));
    slots.push(slotAt(x, y, 0));
  }
  return slots;
}

/** Shared area of two boxes, with `margin` of breathing room added between them. */
function overlap(a: Box, b: Box, margin: number): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + margin;
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + margin;
  return w > 0 && h > 0 ? w * h : 0;
}

function distanceToBox(point: Point, box: Box): number {
  return Math.hypot(point.x - clamp(point.x, box.x, box.x + box.w), point.y - clamp(point.y, box.y, box.y + box.h));
}

function distanceToSegment(point: Point, { from, to }: Segment): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / length, 0, 1);
  return Math.hypot(point.x - from.x - along * dx, point.y - from.y - along * dy);
}

function crosses(a: Segment, b: Segment): boolean {
  const side = (line: Segment, point: Point) =>
    (line.to.x - line.from.x) * (point.y - line.from.y) - (line.to.y - line.from.y) * (point.x - line.from.x);
  return side(a, b.from) * side(a, b.to) < 0 && side(b, a.from) * side(b, a.to) < 0;
}

/** A line that passes through a box has to cross at least one of its diagonals. */
function cutsBox(line: Segment, { x, y, w, h }: Box): boolean {
  return (
    crosses(line, { from: { x, y }, to: { x: x + w, y: y + h } }) ||
    crosses(line, { from: { x: x + w, y }, to: { x, y: y + h } })
  );
}

/** Far above any sum of soft costs, so a label only ever overlaps when no free slot is left. */
const COLLISION = 10_000;
const SWEEPS = 6;

/**
 * Puts every label in the closest slot that touches no other label and no dot. Each sweep lets all
 * labels move again given where the others ended up, until nothing improves. Same input, same result.
 */
function placeLabels(dots: Point[], widths: number[], height: number, radius: number, area: Box, soft: Box[]): Slot[] {
  const options = dots.map((dot, index) => slotsAround(dot, widths[index], height, radius, area));
  const crowding = dots.map((dot) => dots.filter((other) => Math.hypot(other.x - dot.x, other.y - dot.y) < 120).length);
  const order = dots
    .map((_, index) => index)
    .sort((a, b) => crowding[b] - crowding[a] || dots[a].y - dots[b].y || a - b);
  const placed: Array<Slot | null> = dots.map(() => null);

  const costOf = (slot: Slot, index: number, limit: number): number => {
    let cost = slot.reach + slot.bias;
    for (let other = 0; other < dots.length && cost < limit; other += 1) {
      const clearance = distanceToBox(dots[other], slot.box);
      if (clearance < radius + 3) cost += COLLISION;
      if (other === index) continue;
      if (clearance < radius + 9) cost += 24;
      if (distanceToSegment(dots[other], slot.leader) < radius + 1) cost += 60;

      const neighbor = placed[other];
      if (!neighbor) continue;
      const shared = overlap(slot.box, neighbor.box, 4);
      if (shared > 0) cost += COLLISION + shared;
      if (crosses(slot.leader, neighbor.leader)) cost += 90;
      if (cutsBox(slot.leader, neighbor.box)) cost += 150;
      if (cutsBox(neighbor.leader, slot.box)) cost += 150;
    }
    for (const box of soft) {
      if (overlap(slot.box, box, 4) > 0) cost += 45;
    }
    return cost;
  };

  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    let changed = false;
    for (const index of order) {
      let best = placed[index];
      let bestCost = best ? costOf(best, index, Infinity) : Infinity;
      for (const slot of options[index]) {
        const cost = costOf(slot, index, bestCost);
        if (cost >= bestCost) continue;
        best = slot;
        bestCost = cost;
        changed = true;
      }
      placed[index] = best;
    }
    if (!changed) break;
  }
  return placed.map((slot, index) => slot ?? options[index][0]);
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export interface SceneText extends Point {
  text: string;
  anchor: 'start' | 'middle' | 'end';
  face: FontFace;
  weight: number;
  size: number;
  color: string;
  /** Reads bottom to top, for the vertical axis. */
  vertical?: boolean;
}

export interface ScenePoint extends MatrixPoint {
  dot: Point;
  box: Box;
  /** Set when the label sits far enough from its dot to need a line. */
  leader: Segment | null;
}

export interface MatrixScene {
  width: number;
  height: number;
  frame: Box;
  tints: Array<{ box: Box; color: string }>;
  ticks: Segment[];
  midlines: Segment[];
  texts: SceneText[];
  points: ScenePoint[];
  dotRadius: number;
  labelSize: number;
  /** Space between the left edge of a label box and its text. The vendor stripe sits in it. */
  labelInset: number;
}

export interface SceneInput {
  points: MatrixPoint[];
  scale: MatrixScale;
  copy: PresetCopy;
  fonts: FontStacks;
  formatTick: (percent: number) => string;
}

export const MATRIX_COLORS = {
  ink: '#0b0b1a',
  slate: '#55566b',
  white: '#ffffff',
  paper: '#faf9f6',
  coral: '#f2552c',
  midline: '#6f7080',
};

const TINTS: Record<Quadrant, string> = {
  topLeft: '#f7f5ef',
  topRight: '#fdeee8',
  bottomLeft: '#e9f6f1',
  bottomRight: '#f7f5ef',
};

const CAPTION_COLORS: Record<Quadrant, string> = {
  topLeft: '#8d897b',
  topRight: '#c9694d',
  bottomLeft: '#4a937d',
  bottomRight: '#8d897b',
};

const WIDE = {
  tick: 12,
  axis: 14,
  end: 12.5,
  caption: 23,
  captionMin: 13,
  label: 12,
  labelH: 23,
  pad: 7,
  dot: 6.5,
  inset: 32,
};
const COMPACT: typeof WIDE = {
  tick: 10.5,
  axis: 12.5,
  end: 10.5,
  caption: 15,
  captionMin: 9,
  label: 10,
  labelH: 19,
  pad: 5,
  dot: 5,
  inset: 22,
};

/** Below this width the chart switches to smaller type and stacked axis titles. */
export const COMPACT_WIDTH = 640;

export function buildScene(
  { points, scale, copy, fonts, formatTick }: SceneInput,
  width: number,
  height: number,
): MatrixScene {
  const sizes = width < COMPACT_WIDTH ? COMPACT : WIDE;
  const { ink, slate } = MATRIX_COLORS;
  const texts: SceneText[] = [];
  const axisFont = (size: number) => fontOf(fonts, 'body', 600, size);
  const endFont = (size: number) => fontOf(fonts, 'body', 500, size);
  const tickFont = fontOf(fonts, 'mono', 500, sizes.tick);

  const tickValues = (max: number) => {
    const step = max > 60 ? 20 : 10;
    return Array.from({ length: Math.floor(max / step) + 1 }, (_, index) => index * step);
  };
  const xTicks = tickValues(scale.max.x);
  const yTicks = tickValues(scale.max.y);

  // Gutters first, since the plot takes whatever the axis text leaves over.
  const tickColumn = Math.max(...yTicks.map((value) => textWidth(formatTick(value), tickFont)));
  const left = Math.ceil(sizes.end + 10 + tickColumn + 9);
  const frameW = width - left - 1;

  const yTitle = fitText(copy.y.label, axisFont, frameW, { size: sizes.axis, least: 10, maxLines: 2 });
  const lineOf = (size: number) => Math.round(size * 1.3);
  const top = yTitle.lines.length * lineOf(yTitle.size) + 8;

  const xLow = `\u2190 ${copy.x.low}`;
  const xHigh = `${copy.x.high} \u2192`;
  const endsWidth = (size: number) => textWidth(xLow, endFont(size)) + textWidth(xHigh, endFont(size));
  let xEnd = sizes.end;
  while (xEnd > 8 && endsWidth(xEnd) + 16 > frameW) xEnd -= 0.5;
  const xTitle = fitText(copy.x.label, axisFont, frameW, { size: sizes.axis, least: 10, maxLines: 2 });
  // Centered between the two ends when there is room on each side, otherwise on its own row.
  const widestEnd = Math.max(textWidth(xLow, endFont(xEnd)), textWidth(xHigh, endFont(xEnd)));
  const oneRow = xTitle.lines.length === 1 && xTitle.width + 2 * widestEnd + 48 <= frameW;
  const tickRow = 9 + sizes.tick;
  const titleRows = xTitle.lines.length * lineOf(xTitle.size);
  const bottom = Math.ceil(tickRow + 10 + titleRows + (oneRow ? 0 : lineOf(xEnd)) + 4);

  const frame: Box = { x: left, y: top, w: frameW, h: height - top - bottom };
  const right = frame.x + frame.w;
  const base = frame.y + frame.h;
  const xAt = (value: number) => frame.x + sizes.inset + (value / scale.max.x) * (frame.w - 2 * sizes.inset);
  const yAt = (value: number) => base - sizes.inset - (value / scale.max.y) * (frame.h - 2 * sizes.inset);
  const midX = xAt(scale.mid.x);
  const midY = yAt(scale.mid.y);

  // Axes
  const ticks: Segment[] = [
    ...xTicks.map((value) => ({ from: { x: xAt(value), y: base }, to: { x: xAt(value), y: base + 5 } })),
    ...yTicks.map((value) => ({ from: { x: frame.x - 5, y: yAt(value) }, to: { x: frame.x, y: yAt(value) } })),
  ];
  const tickText = { face: 'mono', weight: 500, size: sizes.tick, color: slate } as const;
  for (const value of xTicks) {
    texts.push({ ...tickText, text: formatTick(value), x: xAt(value), y: base + tickRow, anchor: 'middle' });
  }
  for (const value of yTicks) {
    const y = yAt(value) + sizes.tick * 0.35;
    texts.push({ ...tickText, text: formatTick(value), x: frame.x - 9, y, anchor: 'end' });
  }

  const titleText = { face: 'body', weight: 600, color: ink } as const;
  yTitle.lines.forEach((text, index) => {
    const y = (index + 1) * lineOf(yTitle.size) - 3;
    texts.push({ ...titleText, text, x: frame.x, y, anchor: 'start', size: yTitle.size });
  });
  const xTitleTop = base + tickRow + 10;
  xTitle.lines.forEach((text, index) => {
    const y = xTitleTop + (index + 1) * lineOf(xTitle.size) - 3;
    texts.push({ ...titleText, text, x: frame.x + frame.w / 2, y, anchor: 'middle', size: xTitle.size });
  });

  const endText = { face: 'body', weight: 500, color: slate } as const;
  const xEndY = xTitleTop + titleRows + (oneRow ? 0 : lineOf(xEnd)) - 3;
  texts.push({ ...endText, text: xLow, x: frame.x, y: xEndY, anchor: 'start', size: xEnd });
  texts.push({ ...endText, text: xHigh, x: right, y: xEndY, anchor: 'end', size: xEnd });

  // Rotated a quarter turn, the same arrows point down and up.
  const yLow = `\u2190 ${copy.y.low}`;
  const yHigh = `${copy.y.high} \u2192`;
  let yEnd = sizes.end;
  while (yEnd > 8 && textWidth(yLow, endFont(yEnd)) + textWidth(yHigh, endFont(yEnd)) + 16 > frame.h) yEnd -= 0.5;
  texts.push({ ...endText, text: yLow, x: sizes.end, y: base, anchor: 'start', size: yEnd, vertical: true });
  texts.push({ ...endText, text: yHigh, x: sizes.end, y: frame.y, anchor: 'end', size: yEnd, vertical: true });

  // Quadrants
  const quadrants: Record<Quadrant, Box> = {
    topLeft: { x: frame.x, y: frame.y, w: midX - frame.x, h: midY - frame.y },
    topRight: { x: midX, y: frame.y, w: right - midX, h: midY - frame.y },
    bottomLeft: { x: frame.x, y: midY, w: midX - frame.x, h: base - midY },
    bottomRight: { x: midX, y: midY, w: right - midX, h: base - midY },
  };
  const ids = Object.keys(quadrants) as Quadrant[];
  const captionFont = (size: number) => fontOf(fonts, 'display', 600, size);
  const captionPad = sizes === WIDE ? 14 : 7;
  const soft: Box[] = [];
  for (const id of ids) {
    const box = quadrants[id];
    const caption = fitText(copy.quadrants[id], captionFont, box.w - 2 * captionPad, {
      size: sizes.caption,
      least: sizes.captionMin,
      maxLines: 2,
    });
    const onRight = id === 'topRight' || id === 'bottomRight';
    const x = onRight ? right - captionPad : box.x + captionPad;
    const lineHeight = caption.size * 1.12;
    caption.lines.forEach((text, index) => {
      texts.push({
        text,
        x,
        y: box.y + captionPad + caption.size * 0.8 + index * lineHeight,
        anchor: onRight ? 'end' : 'start',
        face: 'display',
        weight: 600,
        size: caption.size,
        color: CAPTION_COLORS[id],
      });
    });
    soft.push({
      x: onRight ? x - caption.width : x,
      y: box.y + captionPad,
      w: caption.width,
      h: caption.lines.length * lineHeight,
    });
  }

  // Threshold values sit at the far end of their dashed line.
  const midText = { ...tickText, size: sizes.tick - 0.5, color: MATRIX_COLORS.midline };
  const midXLabel = formatTick(scale.mid.x);
  const midYLabel = formatTick(scale.mid.y);
  texts.push({ ...midText, text: midXLabel, x: midX + 5, y: base - 6, anchor: 'start' });
  texts.push({ ...midText, text: midYLabel, x: right - 6, y: midY - 5, anchor: 'end' });
  const midXWidth = textWidth(midXLabel, tickFont);
  const midYWidth = textWidth(midYLabel, tickFont);
  soft.push({ x: midX + 5, y: base - 6 - sizes.tick, w: midXWidth, h: sizes.tick });
  soft.push({ x: right - 6 - midYWidth, y: midY - 5 - sizes.tick, w: midYWidth, h: sizes.tick });

  // Models
  const inside = (margin: number): Box => ({
    x: frame.x + margin,
    y: frame.y + margin,
    w: frame.w - 2 * margin,
    h: frame.h - 2 * margin,
  });
  const labelInset = sizes.pad + 7;
  const labelFont = fontOf(fonts, 'mono', 600, sizes.label);
  const widths = points.map((point) => Math.ceil(textWidth(point.label, labelFont) + labelInset + sizes.pad));
  const dots = spreadDots(
    points.map((point) => ({ x: xAt(point.x), y: yAt(point.y) })),
    2 * sizes.dot + 3,
    inside(sizes.dot + 3),
  );
  const slots = placeLabels(dots, widths, sizes.labelH, sizes.dot, inside(4), soft);

  return {
    width,
    height,
    frame,
    tints: ids.map((id) => ({ box: quadrants[id], color: TINTS[id] })),
    ticks,
    midlines: [
      { from: { x: midX, y: frame.y }, to: { x: midX, y: base } },
      { from: { x: frame.x, y: midY }, to: { x: right, y: midY } },
    ],
    texts,
    points: points.map((point, index) => ({
      ...point,
      dot: dots[index],
      box: slots[index].box,
      leader: slots[index].reach > 7 ? slots[index].leader : null,
    })),
    dotRadius: sizes.dot,
    labelSize: sizes.label,
    labelInset,
  };
}
