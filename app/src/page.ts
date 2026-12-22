// One paper page: ink on a canvas, with text boxes placed on top.
import { colorBefore, edit, recolor, runs } from "./textStyle.ts";
import { drawEnd, drawPaper, drawPiece, drawStroke, touches } from "./ink.ts";
import { translatePage } from "./i18n.ts";
import {
  MIN_POINT_DISTANCE, PAGE_HEIGHT, PAGE_WIDTH, clamp, newStroke, newTextBox,
  type InkTool, type Page, type Paper, type Stroke, type TextBox,
} from "./note.ts";

export type Tool = InkTool | "eraser" | "text";
export interface Settings {
  tool: Tool;
  colors: Record<InkTool | "text", string>;
  size: number;
  textSize: number;
}
export interface PenReport {
  input: string;
  pressure: number | null;
  /** Only set at the end of a stroke that was long enough to measure. */
  speed?: { pointsPerSecond: number; delayMs: number };
}
export interface PageView {
  element: HTMLElement;
  /** Redraws the ink and updates the text boxes after the page data changed. */
  refresh(): void;
  /**
   * A color or size chosen in the toolbar while a text box is selected. Size applies to the whole box.
   * Color applies to the selected letters, or with nothing selected, to what is typed next.
   * "preview" shows it without an undo step yet, for example while dragging on the color wheel.
   * Returns false if the box is gone.
   */
  styleText(id: string, patch: { color?: string; size?: number }, mode: "apply" | "preview"): boolean;
  /** Turns the previewed style into one undo step. */
  endPreview(): void;
  focusText(id: string): void;
  destroy(): void;
}
interface Options {
  page: Page;
  paper(): Paper;
  settings: Settings;
  scrollRoot: HTMLElement;
  /** A finished change that undo can reverse. */
  commitStrokes(before: Stroke[], after: Stroke[]): void;
  commitTexts(before: TextBox[], after: TextBox[]): void;
  /** Typing in a text box: saved right away, added to undo when the box loses focus. */
  onEdit(): void;
  onReport(report: PenReport): void;
  /** Right-click on the page. No point means "at the mouse". */
  onPageMenu(at?: MenuPoint): void;
  onTextMenu(actions: TextActions, at?: MenuPoint): void;
  /** The text box being worked on, or null when the user moves on to something else on the page. */
  onTextFocus(id: string | null): void;
}
export type TextStyle = Partial<Pick<TextBox, "color" | "size" | "spans">>;
export type MenuPoint = { x: number; y: number };
export interface TextActions {
  remove(): void;
  change(patch: TextStyle): void;
}
interface ActiveInput {
  page: Page;
  pointer: number;
  before: Stroke[];
  line: Stroke | null; // null while erasing
  samples: number;
  delays: number[];
  start: number;
  touch: boolean;
  /** Where the eraser was last. */
  last: [number, number] | null;
  /** Ends the stroke and keeps it. */
  finish(): void;
  /** Takes the stroke back. */
  cancel(): void;
}
/** A finger resting on a page with the Text tool. Lifting it adds a text box, moving it scrolls. */
interface Tap {
  page: Page;
  pointer: number;
  x: number;
  y: number;
  start: number;
  add(): void;
}

// Bits in PointerEvent.buttons: the eraser end of a pen, and a pen's side button.
const PEN_ERASER = 32;
const PEN_SIDE_BUTTON = 2;

let active: ActiveInput | null = null;
let tap: Tap | null = null;
/** A text box being moved by its handle. */
let dragging: { page: Page; finish(): void } | null = null;
let penSeen = false;

/** Whether a stroke is being drawn or a text box is being moved. */
export const isDrawing = () => active !== null || dragging !== null;
/** Ends that stroke or move, if there is one, and keeps it. */
export function finishDrawing(): void {
  tap = null;
  active?.finish();
  dragging?.finish();
}
const blurActive = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

/** How soon a second finger must follow the first for both to scroll instead of drawing. */
const TWO_FINGERS_MS = 300;
/** How far a finger may move, in window pixels, and still count as a tap. */
const TAP_DISTANCE = 10;
/** Holding a finger longer than this is a long press, which opens the menu. */
const LONG_PRESS_MS = 500;
/** Where each finger on a page is, in window pixels. */
const fingers = new Map<number, { x: number; y: number }>();
/** The fingers that are scrolling, and the scroll they make. */
const scrollers = new Set<number>();
let scroll: { root: HTMLElement; speed: { x: number; y: number }; time: number } | null = null;
let glideFrame = 0;
function stopGlide() {
  cancelAnimationFrame(glideFrame);
  glideFrame = 0;
}
/** Keeps scrolling after a swipe, slowing down until it stops. */
function glide(root: HTMLElement, speed: { x: number; y: number }) {
  let last = performance.now();
  const step = (now: number) => {
    const dt = now - last;
    last = now;
    root.scrollBy(speed.x * dt, speed.y * dt);
    const slow = Math.pow(0.996, dt);
    speed = { x: speed.x * slow, y: speed.y * slow };
    glideFrame = Math.hypot(speed.x, speed.y) > 0.02 ? requestAnimationFrame(step) : 0;
  };
  glideFrame = requestAnimationFrame(step);
}

/** From the first sign of a pen on, fingers and the resting hand only scroll. */
function sawPen() {
  if (penSeen) return;
  penSeen = true;
  document.body.classList.add("pen-used");
}
// A pen is noticed while it still hovers, before the hand comes down.
addEventListener("pointerover", e => { if (e.pointerType === "pen") sawPen(); }, true);

/** Listens on the window, so a finger or pen is never missed when its page moved or went away meanwhile. */
function released(e: PointerEvent) {
  if (tap?.pointer === e.pointerId) {
    const { add, start } = tap;
    tap = null;
    if (e.type === "pointerup" && performance.now() - start < LONG_PRESS_MS) add();
  }
  fingers.delete(e.pointerId);
  if (scrollers.delete(e.pointerId) && !scrollers.size && scroll) {
    // A quick swipe keeps scrolling for a moment.
    if (e.type === "pointerup" && e.timeStamp - scroll.time < 50) glide(scroll.root, scroll.speed);
    scroll = null;
  }
  if (active?.pointer !== e.pointerId) return;
  // Systems cancel a touch when they find out it was a resting hand.
  if (e.type === "pointercancel" && active.touch) active.cancel();
  else active.finish();
}
addEventListener("pointerup", released, true);
addEventListener("pointercancel", released, true);

/** A text box with a style applied. A spans value of undefined removes the spans. */
function withStyle(text: TextBox, patch: TextStyle): TextBox {
  const next = { ...text, ...patch };
  if (next.spans === undefined) delete next.spans;
  return next;
}

const copyOne = (texts: TextBox[], id: string) => texts.map(t => (t.id === id ? { ...t } : t));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createPageView(o: Options): PageView {
  const { page, settings } = o;
  const element = document.createElement("div");
  element.className = "page";
  const canvas = document.createElement("canvas");
  canvas.dataset.tLabel = "page";
  // Highlighter strokes while they are being drawn. Hidden and empty otherwise: its blend mode makes the
  // graphics card redo the whole page for every change, which made drawing and scrolling slow.
  const live = document.createElement("canvas");
  live.className = "live";
  live.hidden = true;
  live.width = live.height = 0;
  const layer = document.createElement("div");
  layer.className = "texts";
  element.append(canvas, live, layer);
  translatePage(element);

  // An opaque canvas: with "desynchronized" (lower pen delay), some graphics cards show transparent areas as black.
  const ctx = canvas.getContext("2d", { desynchronized: true, alpha: false })!;
  const liveCtx = live.getContext("2d")!;
  let visible = false;
  let editing: { id: string; before: TextBox[] } | null = null;
  let newBox: string | null = null;
  let preview: { id: string; before: TextBox[] } | null = null;
  /** Per text box: the color for the next letters typed, and the selection when it last lost focus. */
  const typing = new Map<string, { color: string; at: number }>();
  const lastSelection = new Map<string, [number, number]>();
  const TYPED_MAX = 200;

  /** What the canvas and the text box elements show, so finishing a stroke doesn't draw the whole page again. */
  let drawnStrokes: Stroke[] | null = null;
  let drawnPaper: Paper | null = null;
  let shownTexts: TextBox[] | null = null;

  const scale = () => canvas.width / PAGE_WIDTH;
  const find = (id: string) => page.texts.find(t => t.id === id);

  function redraw() {
    if (!canvas.width) return;
    ctx.setTransform(scale(), 0, 0, scale(), 0, 0);
    drawPaper(ctx, o.paper());
    for (const s of page.strokes) drawStroke(ctx, s);
    if (active?.page === page && active.line?.tool === "pen") drawStroke(ctx, active.line);
    drawnStrokes = page.strokes;
    drawnPaper = o.paper();
  }

  function startLive() {
    live.width = canvas.width;
    live.height = canvas.height;
    live.hidden = false;
  }
  function endLive() {
    live.hidden = true;
    live.width = live.height = 0;
  }

  /** Redraws the whole highlighter stroke, at most once per frame, since that is all the screen shows. */
  let liveFrame = 0;
  function drawLive(line: Stroke) {
    if (liveFrame) return;
    liveFrame = requestAnimationFrame(() => {
      liveFrame = 0;
      if (live.hidden) return;
      liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      liveCtx.clearRect(0, 0, live.width, live.height);
      liveCtx.setTransform(scale(), 0, 0, scale(), 0, 0);
      drawStroke(liveCtx, line);
    });
  }

  /** Canvases only use memory while the page is on or near the screen. */
  function fit() {
    const cssWidth = element.clientWidth;
    element.style.setProperty("--scale", String(cssWidth / PAGE_WIDTH));
    const width = visible ? Math.round(cssWidth * devicePixelRatio) : 0;
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(width * PAGE_HEIGHT / PAGE_WIDTH);
      if (!live.hidden) startLive();
      redraw();
    }
    for (const area of layer.querySelectorAll("textarea")) fitText(area);
  }
  const resize = new ResizeObserver(fit);
  resize.observe(element);
  canvas.addEventListener("contextrestored", redraw); // The graphics driver restarted and the drawing is gone.
  addEventListener("resize", fit); // Zooming or another screen can change the pixels, but not the page's size.
  const nearScreen = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    fit();
  }, { root: o.scrollRoot, rootMargin: "100% 0px" });
  nearScreen.observe(element);

  function position(e: PointerEvent): [number, number] {
    const box = element.getBoundingClientRect();
    const k = PAGE_WIDTH / box.width;
    return [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
  }

  /* ---------- Ink ---------- */

  function addSamples(input: ActiveInput, e: PointerEvent) {
    const all = e.getCoalescedEvents?.() ?? []; // Every pen sample, not just one per frame. Missing in older Safari.
    let erased = false;
    for (const sample of all.length ? all : [e]) {
      const [x, y] = position(sample);
      if (input.line) {
        // Only pens measure pressure. Mice and fingers draw at the plain size, whatever the browser reports.
        const pressure = sample.pointerType === "pen" ? sample.pressure : 0.5;
        const last = input.line.points.at(-1);
        if (last && Math.hypot(x - last[0], y - last[1]) < MIN_POINT_DISTANCE) continue; // Saves space.
        input.line.points.push([+x.toFixed(1), +y.toFixed(1), +pressure.toFixed(2)]);
        if (input.line.tool === "pen") drawPiece(ctx, input.line, input.line.points.length - 1);
      } else {
        const from = input.last ?? [x, y];
        input.last = [x, y];
        const left = page.strokes.filter(s => !touches(s, from, [x, y]));
        if (left.length !== page.strokes.length) {
          page.strokes = left;
          erased = true;
        }
      }
      input.samples++;
    }
    if (erased) redraw(); // Once for all samples, not once per sample.
    if (input.line?.tool === "highlighter") drawLive(input.line);
    input.delays.push(performance.now() - e.timeStamp);
    o.onReport({ input: e.pointerType, pressure: e.pointerType === "pen" ? e.pressure : null });
  }

  element.addEventListener("pointerdown", e => {
    stopGlide();
    if ((e.target as Element).closest(".textbox")) return;
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Once a pen was used, fingers only scroll. Without a pen, one finger draws and two fingers scroll.
      // This is done here and not with CSS touch-action, because on Windows touch-action applies to pens too:
      // allowing finger scrolling made pen strokes scroll.
      if (penSeen || scrollers.size) {
        e.preventDefault();
        return startScroll(e);
      }
      if (active?.touch) {
        e.preventDefault();
        // A second finger soon after the first means the first one was the start of scrolling, not drawing.
        if (performance.now() - active.start > TWO_FINGERS_MS) return;
        const first = active.pointer;
        active.cancel();
        scrollers.add(first);
        return startScroll(e);
      }
      if (tap) {
        e.preventDefault();
        scrollers.add(tap.pointer);
        tap = null;
        return startScroll(e);
      }
      if (settings.tool === "text" && !active) {
        // Wait and see: this can become a tap or a swipe.
        e.preventDefault();
        element.setPointerCapture(e.pointerId);
        const at = position(e);
        tap = { page, pointer: e.pointerId, x: e.clientX, y: e.clientY, start: performance.now(), add: () => startText(at) };
        return;
      }
    }
    if (e.pointerType === "pen") {
      sawPen();
      tap = null;
      if (active?.touch) active.cancel(); // That was the hand resting on the screen.
    }
    if (active) return;
    blurActive(); // First, because leaving a field can still change the selected text box.
    o.onTextFocus(null);
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    // The eraser end of a pen erases, and so does a pen's side button, so it never opens menus mid-writing.
    const penEraser = e.pointerType === "pen" && (e.buttons & (PEN_ERASER | PEN_SIDE_BUTTON)) !== 0;
    const tool = penEraser ? "eraser" : settings.tool;
    if (tool === "text") return startText(position(e));
    element.setPointerCapture(e.pointerId);
    if (tool === "highlighter") startLive();
    active = {
      page,
      pointer: e.pointerId,
      before: page.strokes,
      line: tool === "eraser" ? null : newStroke(tool, settings.colors[tool], settings.size),
      samples: 0,
      delays: [],
      start: performance.now(),
      touch: e.pointerType === "touch",
      last: null,
      finish: () => finish(e.pointerType),
      cancel() {
        active = null;
        if (this.line?.tool === "highlighter") endLive();
        const erased = page.strokes !== this.before;
        page.strokes = this.before;
        redraw();
        if (erased) o.onEdit(); // The page may have been saved without the erased strokes meanwhile.
      },
    };
    addSamples(active, e);
  });

  element.addEventListener("pointermove", e => {
    if (active?.page === page && active.pointer === e.pointerId) addSamples(active, e);
  });

  function finish(pointerType: string) {
    if (active?.page !== page) return;
    const input = active;
    active = null;
    const seconds = (performance.now() - input.start) / 1000;
    if (input.samples > 5 && seconds > 0) {
      input.delays.sort((a, b) => a - b);
      o.onReport({
        input: pointerType,
        pressure: null,
        speed: { pointsPerSecond: input.samples / seconds, delayMs: input.delays[input.delays.length >> 1] },
      });
    }
    const after = input.line ? [...input.before, input.line] : page.strokes;
    if (input.line) {
      if (input.line.tool === "highlighter") {
        endLive();
        drawStroke(ctx, input.line);
      } else {
        drawEnd(ctx, input.line); // The rest was drawn while writing.
      }
      if (drawnStrokes === input.before) drawnStrokes = after;
    }
    if (after !== input.before) o.commitStrokes(input.before, after);
  }
  /** Lets a finger take part in scrolling. Its moves are handled by the listeners below. */
  function startScroll(e: PointerEvent) {
    element.setPointerCapture(e.pointerId);
    if (!scroll) {
      stopGlide();
      scroll = { root: o.scrollRoot, speed: { x: 0, y: 0 }, time: e.timeStamp };
    }
    scrollers.add(e.pointerId);
  }

  // Fingers: positions are tracked for every touch, so a finger that started drawing can switch to scrolling.
  element.addEventListener("pointermove", e => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tap?.pointer === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_DISTANCE) {
      tap = null;
      startScroll(e);
    }
    if (!scrollers.has(e.pointerId) || !scroll) return;
    // The note follows the middle point of the fingers, so each finger moves it by its share.
    const share = scrollers.size, dt = Math.max(1, e.timeStamp - scroll.time);
    const dx = (before.x - e.clientX) / share, dy = (before.y - e.clientY) / share;
    scroll.root.scrollBy(dx, dy);
    scroll.speed = { x: 0.8 * (dx / dt) + 0.2 * scroll.speed.x, y: 0.8 * (dy / dt) + 0.2 * scroll.speed.y };
    scroll.time = e.timeStamp;
  });
  element.addEventListener("contextmenu", e => {
    e.preventDefault();
    if ((e as PointerEvent).pointerType === "pen" || active) return;
    tap = null; // A long press opens the menu and adds no text box.
    const fromMouse = e.button === 2 && (e.clientX || e.clientY);
    o.onPageMenu(fromMouse ? undefined : { x: element.getBoundingClientRect().left + 16, y: Math.max(80, element.getBoundingClientRect().top + 16) });
  });

  /* ---------- Text boxes ---------- */

  function fitText(area: HTMLTextAreaElement) {
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }

  function startText(at: [number, number]) {
    blurActive();
    o.onTextFocus(null);
    addText(at);
  }
  function addText([x, y]: [number, number]) {
    const box = newTextBox(x, y - settings.textSize * 0.75, settings.colors.text, settings.textSize);
    newBox = box.id;
    page.texts = [...page.texts, box];
    syncTexts();
    areaOf(box.id)?.focus();
  }

  /** Records one undo step for everything typed since the box got focus. Empty boxes are removed. */
  function finishEditing(id: string) {
    const started = editing;
    editing = null;
    if (started?.id !== id || !find(id)) return;
    const after = find(id)!.text.trim() ? copyOne(page.texts, id) : page.texts.filter(t => t.id !== id);
    if (same(after, started.before)) {
      page.texts = after;
      syncTexts();
    } else {
      o.commitTexts(started.before, after);
    }
  }

  function createTextElement(id: string): HTMLElement {
    const box = document.createElement("div");
    box.className = "textbox";
    box.dataset.id = id;
    const handle = document.createElement("div");
    handle.className = "handle";
    handle.dataset.tTitle = "dragToMove";
    const remove = document.createElement("button");
    remove.className = "remove";
    remove.textContent = "×";
    remove.dataset.tTitle = remove.dataset.tLabel = "deleteTextBox";
    // The textarea's own letters are invisible. The colored letters are drawn by `shown` underneath it.
    const shown = document.createElement("div");
    shown.className = "shown";
    shown.setAttribute("aria-hidden", "true");
    const area = document.createElement("textarea");
    area.rows = 1;
    area.spellcheck = true;
    area.dataset.tLabel = "textBox";
    box.append(handle, remove, shown, area);
    translatePage(box);

    /** The colors each text had while it was typed, because the field's own undo only brings back the letters. */
    const typed = new Map<string, TextBox["spans"]>();
    area.addEventListener("focus", () => {
      const isNew = newBox === id;
      newBox = null;
      editing = { id, before: isNew ? page.texts.filter(t => t.id !== id) : copyOne(page.texts, id) };
      // Typing changes the box in place, so give it a fresh copy. Undo steps keep the old one unchanged.
      page.texts = copyOne(page.texts, id);
      o.onTextFocus(id);
    });
    area.addEventListener("blur", () => {
      lastSelection.set(id, [area.selectionStart, area.selectionEnd]);
      finishEditing(id);
    });
    area.addEventListener("input", e => {
      const text = find(id);
      if (!text) return;
      const chosen = typing.get(id);
      typed.delete(text.text);
      typed.set(text.text, text.spans);
      if (typed.size > TYPED_MAX) typed.delete(typed.keys().next().value!);
      const undone = (e as InputEvent).inputType?.startsWith("history") && typed.has(area.value);
      const spans = undone ? typed.get(area.value) : edit(text, area.value, chosen?.color ?? null, area.selectionEnd);
      if (chosen) chosen.at = area.selectionEnd; // Keep typing in that color.
      if (spans) text.spans = spans;
      else delete text.spans;
      text.text = area.value;
      fitText(area);
      showText(el(id), text);
      o.onEdit();
    });
    // A color chosen for the next letters belongs to the cursor position it was chosen at.
    area.addEventListener("beforeinput", () => {
      if (typing.get(id)?.at !== area.selectionStart) typing.delete(id);
    });
    area.addEventListener("selectionchange", () => {
      const chosen = typing.get(id);
      if (chosen && (chosen.at !== area.selectionStart || area.selectionStart !== area.selectionEnd)) typing.delete(id);
      const text = find(id);
      if (text) showText(box, text);
    });

    const removeBox = () => {
      if (editing?.id === id) editing = null;
      if (find(id)) o.commitTexts(page.texts, page.texts.filter(t => t.id !== id));
    };
    remove.addEventListener("click", removeBox);
    box.addEventListener("contextmenu", e => {
      e.preventDefault();
      e.stopPropagation();
      o.onTextMenu({ remove: removeBox, change: patch => changeText(id, patch) }, e.button === 2 && (e.clientX || e.clientY) ? undefined : { x: box.getBoundingClientRect().left, y: box.getBoundingClientRect().bottom });
    });

    handle.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      dragging?.finish();
      blurActive(); // Finish typing first.
      const text = find(id);
      if (!text) return;
      handle.setPointerCapture(e.pointerId);
      const before = copyOne(page.texts, id);
      page.texts = copyOne(page.texts, id); // Moved in place below, so undo steps keep the old copy.
      const [startX, startY] = position(e);
      const [fromX, fromY] = [text.x, text.y];
      const move = (m: PointerEvent) => {
        const current = find(id);
        if (!current) return;
        const [x, y] = position(m);
        current.x = clamp(fromX + x - startX, 0, PAGE_WIDTH - current.width);
        current.y = clamp(fromY + y - startY, 0, PAGE_HEIGHT - current.size * 1.5);
        place(box, current);
      };
      const end = () => {
        dragging = null;
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        const after = copyOne(page.texts, id);
        if (!same(after, before)) o.commitTexts(before, after);
      };
      dragging = { page, finish: end };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
    return box;
  }

  const el = (id: string) => layer.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)!;
  const areaOf = (id: string) => layer.querySelector<HTMLTextAreaElement>(`[data-id="${CSS.escape(id)}"] textarea`);

  /** Draws the colored letters and sets the cursor to the color the next letter will get. */
  function showText(box: HTMLElement | null, text: TextBox) {
    if (!box) return;
    const shown = box.querySelector<HTMLElement>(".shown")!;
    const area = box.querySelector("textarea")!;
    shown.replaceChildren(...runs(text).map(r => {
      const part = document.createElement("span");
      part.style.color = r.color;
      part.textContent = r.text;
      return part;
    }));
    shown.append("\u200b"); // Keeps an empty last line as tall as in the textarea.
    area.style.caretColor = typing.get(text.id)?.color ?? colorBefore(text, area.selectionStart);
  }

  function styleText(id: string, patch: { color?: string; size?: number }, mode: "apply" | "preview"): boolean {
    const text = find(id);
    if (!text) return false;
    const set = (style: TextStyle) => (mode === "apply" ? changeText(id, style) : previewText(id, style));
    if (patch.size !== undefined) return set({ size: patch.size });
    if (patch.color === undefined) return true;
    const area = areaOf(id);
    const [from, to] = area && document.activeElement === area
      ? [area.selectionStart, area.selectionEnd]
      : lastSelection.get(id) ?? [text.text.length, text.text.length];
    if (from === to) {
      typing.set(id, { color: patch.color, at: from });
      showText(el(id), text);
      return true;
    }
    // Recolor from the text as it was before this preview started, so previews don't pile up.
    const base = preview?.id === id ? preview.before.find(t => t.id === id) ?? text : text;
    return set({ spans: recolor(base, from, to, patch.color) });
  }

  function changeText(id: string, patch: TextStyle): boolean {
    const focused = document.activeElement === areaOf(id);
    finishEditing(id); // Typing so far becomes its own undo step.
    if (!find(id)) return false;
    const before = preview?.id === id ? preview.before : copyOne(page.texts, id);
    preview = null;
    o.commitTexts(before, page.texts.map(t => (t.id === id ? withStyle(t, patch) : t)));
    if (focused) {
      editing = { id, before: copyOne(page.texts, id) };
      page.texts = copyOne(page.texts, id);
    }
    return true;
  }

  function previewText(id: string, patch: TextStyle): boolean {
    if (!find(id)) return false;
    if (preview?.id !== id) {
      endPreview();
      finishEditing(id);
      preview = { id, before: copyOne(page.texts, id) };
      page.texts = copyOne(page.texts, id); // Changed in place below, so undo steps keep the old copy.
    }
    const index = page.texts.findIndex(t => t.id === id);
    page.texts[index] = withStyle(page.texts[index], patch);
    syncTexts();
    return true;
  }

  function endPreview() {
    const started = preview;
    preview = null;
    if (!started || !find(started.id)) return;
    const after = copyOne(page.texts, started.id);
    if (!same(after, started.before)) o.commitTexts(started.before, after);
  }

  function focusText(id: string) {
    const area = areaOf(id);
    if (!area) return;
    area.focus();
    const [from, to] = lastSelection.get(id) ?? [area.value.length, area.value.length];
    area.setSelectionRange(from, to);
    const text = find(id);
    if (text) showText(el(id), text);
  }

  function place(el: HTMLElement, text: TextBox) {
    el.style.left = `${(text.x / PAGE_WIDTH) * 100}%`;
    el.style.top = `${(text.y / PAGE_HEIGHT) * 100}%`;
    el.style.width = `${(text.width / PAGE_WIDTH) * 100}%`;
  }

  /** Matches the text box elements to the page data, keeping focused boxes in place. */
  function syncTexts() {
    const existing = new Map([...layer.children].map(el => [(el as HTMLElement).dataset.id!, el as HTMLElement]));
    for (const text of page.texts) {
      let el = existing.get(text.id);
      existing.delete(text.id);
      if (!el) {
        el = createTextElement(text.id);
        layer.append(el);
      }
      place(el, text);
      const area = el.querySelector("textarea")!;
      el.style.fontSize = `calc(var(--scale) * ${text.size}px)`;
      if (area.value !== text.text) area.value = text.text;
      showText(el, text);
      fitText(area);
    }
    for (const el of existing.values()) el.remove();
    shownTexts = page.texts;
  }

  syncTexts();
  return {
    element,
    refresh() {
      if (drawnStrokes !== page.strokes || drawnPaper !== o.paper()) redraw();
      if (shownTexts !== page.texts) syncTexts();
    },
    styleText,
    endPreview,
    focusText,
    destroy() {
      resize.disconnect();
      nearScreen.disconnect();
      removeEventListener("resize", fit);
      if (active?.page === page) active = null; // Never block drawing on the next note.
      if (tap?.page === page) tap = null;
      if (dragging?.page === page) dragging = null;
    },
  };
}
