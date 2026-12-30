import {
  buildScene,
  fitText,
  fontOf,
  MATRIX_COLORS,
  type Box,
  type FontStacks,
  type MatrixScene,
  type SceneInput,
  type Segment,
} from './matrixScene';

/** The page is laid out at 1600x1000 and drawn at twice that, so the file is 3200x2000 pixels. */
const WIDTH = 1600;
const HEIGHT = 1000;
const PIXEL_RATIO = 2;

const MARGIN = 40;
const FOOTER = 60;
const CARD: Box = { x: MARGIN, y: 206, w: WIDTH - 2 * MARGIN, h: HEIGHT - FOOTER - 24 - 206 };
const CARD_PADDING = 24;
/** The chart is laid out at page size, then enlarged so its labels read well in a shared image. */
const CHART_SCALE = 1.4;

const FOOTER_TEXT = 'betrayal.llmpulse.ai \u00b7 BetrayalBench by LLM Pulse \u00b7 MIT Open Source';

export interface MatrixPng {
  chart: SceneInput;
  kicker: string;
  title: string;
  subtitle: string;
  /** Right side of the footer bar. May be empty. */
  footnote: string;
  fileName: string;
}

type Context = CanvasRenderingContext2D;

const ALIGN = { start: 'left', middle: 'center', end: 'right' } as const;

function strokeSegment(ctx: Context, { from, to }: Segment) {
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function roundedPath(ctx: Context, { x, y, w, h }: Box, radius: number) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawScene(ctx: Context, scene: MatrixScene, fonts: FontStacks) {
  const { frame } = scene;
  const { ink, slate, white, midline } = MATRIX_COLORS;

  for (const { box, color } of scene.tints) {
    ctx.fillStyle = color;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }

  ctx.strokeStyle = midline;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([6, 5]);
  for (const line of scene.midlines) strokeSegment(ctx, line);
  ctx.setLineDash([]);

  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  for (const tick of scene.ticks) strokeSegment(ctx, tick);
  ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);

  ctx.textBaseline = 'alphabetic';
  for (const text of scene.texts) {
    ctx.save();
    ctx.translate(text.x, text.y);
    if (text.vertical) ctx.rotate(-Math.PI / 2);
    ctx.font = fontOf(fonts, text.face, text.weight, text.size);
    ctx.fillStyle = text.color;
    ctx.textAlign = ALIGN[text.anchor];
    ctx.fillText(text.text, 0, 0);
    ctx.restore();
  }

  ctx.strokeStyle = slate;
  ctx.lineWidth = 1;
  for (const { leader } of scene.points) {
    if (leader) strokeSegment(ctx, leader);
  }

  ctx.textAlign = 'left';
  ctx.font = fontOf(fonts, 'mono', 600, scene.labelSize);
  for (const { box, label, color } of scene.points) {
    roundedPath(ctx, box, 4);
    ctx.fillStyle = white;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(box.x + 5, box.y + 5, 3, box.h - 10);
    ctx.fillStyle = ink;
    ctx.fillText(label, box.x + scene.labelInset, box.y + box.h / 2 + scene.labelSize * 0.36);
  }

  ctx.lineWidth = 1.25;
  for (const { dot, color } of scene.points) {
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, scene.dotRadius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
}

/** The split square from the navbar, drawn on its 28 unit grid. */
function drawMark(ctx: Context, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 28, size / 28);
  ctx.fillStyle = MATRIX_COLORS.white;
  ctx.fillRect(1, 1, 26, 26);
  ctx.fillStyle = MATRIX_COLORS.ink;
  ctx.fill(new Path2D('M17 1H27V27H11V14H17Z'));
  ctx.strokeStyle = MATRIX_COLORS.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 26, 26);
  ctx.restore();
}

function drawPage(ctx: Context, { chart, kicker, title, subtitle, footnote }: MatrixPng) {
  const { fonts } = chart;
  const { ink, slate, white, paper, coral } = MATRIX_COLORS;
  const innerWidth = WIDTH - 2 * MARGIN;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Header
  ctx.textBaseline = 'alphabetic';
  drawMark(ctx, MARGIN, 32, 34);
  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = fontOf(fonts, 'display', 700, 25);
  ctx.fillText('BetrayalBench', MARGIN + 46, 58);
  ctx.textAlign = 'right';
  ctx.font = fontOf(fonts, 'mono', 500, 17);
  ctx.fillText(kicker, WIDTH - MARGIN, 56);

  ctx.textAlign = 'left';
  const heading = fitText(title, (size) => fontOf(fonts, 'display', 700, size), innerWidth, {
    size: 50,
    least: 28,
    maxLines: 1,
  });
  ctx.font = fontOf(fonts, 'display', 700, heading.size);
  ctx.fillText(title, MARGIN, 134, innerWidth);
  const detail = fitText(subtitle, (size) => fontOf(fonts, 'body', 500, size), innerWidth, {
    size: 23,
    least: 15,
    maxLines: 1,
  });
  ctx.fillStyle = slate;
  ctx.font = fontOf(fonts, 'body', 500, detail.size);
  ctx.fillText(subtitle, MARGIN, 178, innerWidth);

  // Chart
  ctx.fillStyle = white;
  ctx.fillRect(CARD.x, CARD.y, CARD.w, CARD.h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(CARD.x, CARD.y, CARD.w, CARD.h);
  const scene = buildScene(
    chart,
    (CARD.w - 2 * CARD_PADDING) / CHART_SCALE,
    (CARD.h - 2 * CARD_PADDING) / CHART_SCALE,
  );
  ctx.save();
  ctx.translate(CARD.x + CARD_PADDING, CARD.y + CARD_PADDING);
  ctx.scale(CHART_SCALE, CHART_SCALE);
  drawScene(ctx, scene, fonts);
  ctx.restore();

  // Footer
  const footerTop = HEIGHT - FOOTER;
  ctx.fillStyle = ink;
  ctx.fillRect(0, footerTop, WIDTH, FOOTER);
  ctx.fillStyle = coral;
  ctx.fillRect(0, footerTop, WIDTH, 4);
  ctx.fillStyle = white;
  ctx.textAlign = 'left';
  ctx.font = fontOf(fonts, 'mono', 500, 18);
  ctx.fillText(FOOTER_TEXT, MARGIN, footerTop + 39);
  ctx.textAlign = 'right';
  ctx.font = fontOf(fonts, 'body', 500, 17);
  ctx.fillText(footnote, WIDTH - MARGIN, footerTop + 39);
}

/** Canvas text does not trigger a font download by itself, so every weight in use is requested first. */
async function loadFonts(fonts: FontStacks) {
  await Promise.allSettled([
    document.fonts.load(fontOf(fonts, 'display', 600, 24)),
    document.fonts.load(fontOf(fonts, 'display', 700, 24)),
    document.fonts.load(fontOf(fonts, 'body', 500, 24)),
    document.fonts.load(fontOf(fonts, 'body', 600, 24)),
    document.fonts.load(fontOf(fonts, 'mono', 500, 24)),
    document.fonts.load(fontOf(fonts, 'mono', 600, 24)),
  ]);
}

/**
 * Draws the matrix with the Canvas 2D API and saves it. No image is ever loaded, so the site's
 * `img-src 'self' data:` policy is never involved. Resolves to false when the browser refuses.
 */
export async function exportMatrixPng(png: MatrixPng): Promise<boolean> {
  try {
    await loadFonts(png.chart.fonts);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * PIXEL_RATIO;
    canvas.height = HEIGHT * PIXEL_RATIO;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
    drawPage(ctx, png);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = png.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Safari reads the blob after the click returns, so it cannot be released right away.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}
