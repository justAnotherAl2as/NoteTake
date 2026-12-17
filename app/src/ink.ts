// Drawing paper and strokes onto a canvas, plus eraser hit tests. Nothing here touches the page layout.
import { PAGE_HEIGHT, PAGE_WIDTH, type Paper, type Point, type Stroke } from "./note.ts";

export const LINE_SPACING = 40;

/** A mouse reports a pressure of 0.5, which gives the plain pen size. Highlighters ignore pressure. */
export const strokeWidth = (s: Stroke, pressure: number) =>
  s.tool === "highlighter" ? s.size * 5 : s.size * (0.35 + 1.3 * pressure);

const middle = (a: Point, b: Point): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** White paper with optional lines. Drawn first, so the page is never transparent. */
export function drawPaper(ctx: CanvasRenderingContext2D, paper: Paper): void {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  if (paper === "blank") return;
  ctx.strokeStyle = paper === "lined" ? "#c8d4e8" : "#e2e7ef";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let y = paper === "lined" ? 3 * LINE_SPACING : LINE_SPACING; y < PAGE_HEIGHT; y += LINE_SPACING) {
    ctx.moveTo(0, y);
    ctx.lineTo(PAGE_WIDTH, y);
  }
  if (paper === "grid") {
    for (let x = LINE_SPACING; x < PAGE_WIDTH; x += LINE_SPACING) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, PAGE_HEIGHT);
    }
  }
  ctx.stroke();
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
  if (s.points.length < 2) return;
  // Pieces stop halfway between points, so the last half is added here.
  const [a, b] = s.points.slice(-2);
  const start = middle(a, b);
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

/** Whether an eraser at x, y touches the stroke. */
export function touches(s: Stroke, x: number, y: number): boolean {
  const reach = 10 + strokeWidth(s, 1) / 2;
  return s.points.some((p, i) => distanceToLine(x, y, s.points[Math.max(0, i - 1)], p) < reach);
}
