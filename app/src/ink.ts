// Stroke geometry and drawing. Nothing here touches the page.
import type { Point, Stroke } from "./note.ts";

/** Drawings use a fixed width, so they scale to any window. */
export const DRAWING_WIDTH = 1000;

/** A mouse reports a pressure of 0.5, which gives the plain pen size. */
const lineWidth = (s: Stroke, pressure: number) => s.size * (0.35 + 1.3 * pressure);
const middle = (a: Point, b: Point): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Draws the piece that point i completes. Used both live and when redrawing, so they look the same. */
export function drawPiece(ctx: CanvasRenderingContext2D, s: Stroke, i: number): void {
  const p = s.points[i];
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (i === 0) {
    ctx.arc(p[0], p[1], lineWidth(s, p[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const previous = s.points[i - 1];
  const start = i === 1 ? previous : middle(s.points[i - 2], previous);
  const end = middle(previous, p);
  ctx.lineWidth = lineWidth(s, previous[2]);
  ctx.moveTo(start[0], start[1]);
  ctx.quadraticCurveTo(previous[0], previous[1], end[0], end[1]);
  ctx.stroke();
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke): void {
  s.points.forEach((_, i) => drawPiece(ctx, s, i));
  if (s.points.length < 2) return;
  // Pieces stop halfway between points, so the last half is added here.
  const [a, b] = s.points.slice(-2);
  const start = middle(a, b);
  ctx.lineWidth = lineWidth(s, b[2]);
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
  return s.points.some((p, i) => distanceToLine(x, y, s.points[Math.max(0, i - 1)], p) < 10 + s.size / 2);
}
