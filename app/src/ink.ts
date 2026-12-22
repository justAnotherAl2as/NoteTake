// Drawing paper and strokes onto a canvas, plus eraser hit tests. Nothing here touches the page layout.
import { PAGE_HEIGHT, PAGE_WIDTH, type Paper, type Point, type Stroke } from "./note.ts";

/** Lined paper: 8.4 mm between lines. */
const LINE_SPACING = 40;
/** Grid paper: 5 mm squares, like standard math paper. A page is 210 mm wide, so 42 squares fit exactly. */
export const GRID_SPACING = PAGE_WIDTH / 42;

/** Where the paper's lines go, in page units. */
export function paperLines(paper: Paper): { x: number[]; y: number[] } {
  const x: number[] = [], y: number[] = [];
  if (paper === "lined") {
    for (let at = 3 * LINE_SPACING; at < PAGE_HEIGHT; at += LINE_SPACING) y.push(at);
  } else if (paper === "grid") {
    for (let i = 1; i < 42; i++) x.push(i * GRID_SPACING);
    // The height is not a whole number of squares, so the rest is shared between top and bottom.
    const rows = Math.floor(PAGE_HEIGHT / GRID_SPACING);
    const top = (PAGE_HEIGHT - rows * GRID_SPACING) / 2;
    for (let i = 0; i <= rows; i++) y.push(top + i * GRID_SPACING);
  }
  return { x, y };
}

/** A mouse reports a pressure of 0.5, which gives the plain pen size. Highlighters ignore pressure. */
export const strokeWidth = (s: Stroke, pressure: number) =>
  s.tool === "highlighter" ? s.size * 5 : s.size * (0.35 + 1.3 * pressure);

const middle = (a: Point, b: Point): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** White paper with optional lines. Drawn first, so the page is never transparent. */
export function drawPaper(ctx: CanvasRenderingContext2D, paper: Paper): void {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  // Lines sit on whole screen pixels. Otherwise some look thicker or blurrier than others.
  const scale = ctx.getTransform().a;
  const width = Math.max(1, Math.round(scale)) / scale;
  const snap = (at: number) => Math.round(at * scale) / scale;
  ctx.fillStyle = paper === "lined" ? "#c8d4e8" : "#cfdaea";
  const { x, y } = paperLines(paper);
  for (const at of y) ctx.fillRect(0, snap(at), PAGE_WIDTH, width);
  for (const at of x) ctx.fillRect(snap(at), 0, width, PAGE_HEIGHT);
}

/** Draws the piece of a pen stroke that point i completes. Used both live and when redrawing, so they match. */
export function drawPiece(ctx: CanvasRenderingContext2D, s: Stroke, i: number): void {
  const p = s.points[i];
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (i === 0) {
    ctx.arc(p[0], p[1], strokeWidth(s, p[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const previous = s.points[i - 1];
  const start = i === 1 ? previous : middle(s.points[i - 2], previous);
  const end = middle(previous, p);
  ctx.lineWidth = strokeWidth(s, previous[2]);
  ctx.moveTo(start[0], start[1]);
  ctx.quadraticCurveTo(previous[0], previous[1], end[0], end[1]);
  ctx.stroke();
}

/** Highlighters are one path with an even width, multiplied with what is below so ink stays readable. */
function drawHighlight(ctx: CanvasRenderingContext2D, s: Stroke): void {
  const pts = s.points;
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineWidth = strokeWidth(s, 0);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const end = middle(pts[i], pts[i + 1]);
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], end[0], end[1]);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke): void {
  if (s.tool === "highlighter") return drawHighlight(ctx, s);
  s.points.forEach((_, i) => drawPiece(ctx, s, i));
  drawEnd(ctx, s);
}

/** Pieces of a pen stroke stop halfway between points. This adds the last half. */
export function drawEnd(ctx: CanvasRenderingContext2D, s: Stroke): void {
  if (s.points.length < 2) return;
  const [a, b] = s.points.slice(-2);
  const start = middle(a, b);
  ctx.strokeStyle = s.color;
  ctx.lineCap = "round";
  ctx.lineWidth = strokeWidth(s, b[2]);
  ctx.beginPath();
  ctx.moveTo(start[0], start[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function distanceToLine(x: number, y: number, a: Point, b: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

/** Whether an eraser that moved in a straight line touches the stroke. Fast moves have few points. */
export function touches(s: Stroke, from: [number, number], to: [number, number]): boolean {
  const reach = 10 + strokeWidth(s, 1) / 2;
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / reach));
  return s.points.some((p, i) => {
    const previous = s.points[Math.max(0, i - 1)];
    for (let n = 0; n <= steps; n++) {
      const x = from[0] + (to[0] - from[0]) * n / steps, y = from[1] + (to[1] - from[1]) * n / steps;
      if (distanceToLine(x, y, previous, p) < reach) return true;
    }
    return false;
  });
}
