// A canvas that turns pen, touch and mouse input into strokes.
import { DRAWING_WIDTH, drawPiece, drawStroke, touches } from "./ink.ts";
import { newStroke, type DrawingBlock, type Stroke } from "./note.ts";

export interface PenSettings {
  tool: "pen" | "eraser";
  color: string;
  size: number;
}
export interface PenReport {
  input: string;
  pressure: number | null;
  /** Only set at the end of a stroke that was long enough to measure. */
  speed?: { pointsPerSecond: number; delayMs: number };
}
interface Options {
  block: DrawingBlock;
  settings: PenSettings;
  onStart(): void;
  onStrokes(before: Stroke[], after: Stroke[]): void;
  onReport(report: PenReport): void;
}
interface ActiveInput {
  block: DrawingBlock;
  pointer: number;
  before: Stroke[];
  line: Stroke | null; // null while erasing
  samples: number;
  delays: number[];
  start: number;
}

const PEN_ERASER = 32; // Bit in PointerEvent.buttons for the eraser end of a pen.

let active: ActiveInput | null = null;
let penSeen = false;

export const isDrawing = () => active !== null;

export function createDrawing({ block, settings, onStart, onStrokes, onReport }: Options) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "Drawing box");
  canvas.style.aspectRatio = `${DRAWING_WIDTH} / ${block.height}`;
  const ctx = canvas.getContext("2d", { desynchronized: true })!; // Asks the browser for lower delay.

  function redraw() {
    const scale = canvas.width / DRAWING_WIDTH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const s of block.strokes) drawStroke(ctx, s);
    if (active?.block === block && active.line) drawStroke(ctx, active.line);
  }

  new ResizeObserver(() => {
    const width = Math.round(canvas.clientWidth * devicePixelRatio);
    if (!width) return;
    canvas.width = width;
    canvas.height = Math.round(width * block.height / DRAWING_WIDTH);
    redraw();
  }).observe(canvas);

  function addSamples(input: ActiveInput, e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    const scale = DRAWING_WIDTH / canvas.clientWidth;
    const all = e.getCoalescedEvents(); // Every pen sample, not just one per frame.
    for (const sample of all.length ? all : [e]) {
      const x = (sample.clientX - box.left - canvas.clientLeft) * scale;
      const y = (sample.clientY - box.top - canvas.clientTop) * scale;
      if (input.line) {
        const pressure = sample.pointerType === "touch" ? 0.5 : sample.pressure;
        input.line.points.push([+x.toFixed(1), +y.toFixed(1), +pressure.toFixed(3)]);
        drawPiece(ctx, input.line, input.line.points.length - 1);
      } else {
        const left = block.strokes.filter(s => !touches(s, x, y));
        if (left.length !== block.strokes.length) {
          block.strokes = left;
          redraw();
        }
      }
      input.samples++;
    }
    input.delays.push(performance.now() - e.timeStamp);
    onReport({ input: e.pointerType, pressure: e.pointerType === "pen" ? e.pressure : null });
  }

  canvas.addEventListener("pointerdown", e => {
    if (active) return;
    if (e.pointerType === "pen") penSeen = true;
    if (e.pointerType === "touch" && penSeen) return; // Ignore a resting palm once a pen is in use.
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onStart();
    canvas.setPointerCapture(e.pointerId);
    const erasing = settings.tool === "eraser" || (e.buttons & PEN_ERASER) !== 0;
    active = {
      block,
      pointer: e.pointerId,
      before: block.strokes,
      line: erasing ? null : newStroke(settings.color, settings.size),
      samples: 0,
      delays: [],
      start: performance.now(),
    };
    addSamples(active, e);
  });

  canvas.addEventListener("pointermove", e => {
    if (active?.block === block && active.pointer === e.pointerId) addSamples(active, e);
  });

  function finish(e: PointerEvent) {
    if (active?.block !== block || active.pointer !== e.pointerId) return;
    const input = active;
    active = null;
    const seconds = (performance.now() - input.start) / 1000;
    if (input.samples > 5 && seconds > 0) {
      input.delays.sort((a, b) => a - b);
      onReport({
        input: e.pointerType,
        pressure: null,
        speed: { pointsPerSecond: input.samples / seconds, delayMs: input.delays[input.delays.length >> 1] },
      });
    }
    const after = input.line ? [...input.before, input.line] : block.strokes;
    if (after !== input.before) onStrokes(input.before, after);
  }
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);
  canvas.addEventListener("contextmenu", e => e.preventDefault());

  return { canvas, redraw };
}
