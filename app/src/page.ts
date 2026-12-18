// One paper page: ink on a canvas, with text boxes placed on top.
import { colorBefore, edit, recolor, runs } from "./textStyle.ts";
import { drawPaper, drawPiece, drawStroke, touches } from "./ink.ts";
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
}

// Bits in PointerEvent.buttons: the eraser end of a pen, and a pen's side button.
const PEN_ERASER = 32;
const PEN_SIDE_BUTTON = 2;

let active: ActiveInput | null = null;
let penSeen = false;

export const isDrawing = () => active !== null;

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
  canvas.setAttribute("aria-label", "Page");
  const live = document.createElement("canvas"); // Highlighter strokes while they are being drawn.
  live.className = "live";
  const layer = document.createElement("div");
  layer.className = "texts";
  element.append(canvas, live, layer);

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

  const scale = () => canvas.width / PAGE_WIDTH;
  const find = (id: string) => page.texts.find(t => t.id === id);

  function redraw() {
    if (!canvas.width) return;
    ctx.setTransform(scale(), 0, 0, scale(), 0, 0);
    drawPaper(ctx, o.paper());
    for (const s of page.strokes) drawStroke(ctx, s);
    if (active?.page === page && active.line?.tool === "pen") drawStroke(ctx, active.line);
  }

  function drawLive(line: Stroke) {
    liveCtx.setTransform(1, 0, 0, 1, 0, 0);
    liveCtx.clearRect(0, 0, live.width, live.height);
    liveCtx.setTransform(scale(), 0, 0, scale(), 0, 0);
    drawStroke(liveCtx, line);
  }

  /** Canvases only use memory while the page is on or near the screen. */
  function fit() {
    const cssWidth = element.clientWidth;
    element.style.setProperty("--scale", String(cssWidth / PAGE_WIDTH));
    const width = visible ? Math.round(cssWidth * devicePixelRatio) : 0;
    if (canvas.width !== width) {
      canvas.width = live.width = width;
      canvas.height = live.height = Math.round(width * PAGE_HEIGHT / PAGE_WIDTH);
      redraw();
    }
    for (const area of layer.querySelectorAll("textarea")) fitText(area);
  }
  const resize = new ResizeObserver(fit);
  resize.observe(element);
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
    const all = e.getCoalescedEvents(); // Every pen sample, not just one per frame.
    for (const sample of all.length ? all : [e]) {
      const [x, y] = position(sample);
      if (input.line) {
        const pressure = sample.pointerType === "touch" ? 0.5 : sample.pressure;
        const last = input.line.points.at(-1);
        if (last && Math.hypot(x - last[0], y - last[1]) < MIN_POINT_DISTANCE) continue; // Saves space.
        input.line.points.push([+x.toFixed(1), +y.toFixed(1), +pressure.toFixed(2)]);
        if (input.line.tool === "pen") drawPiece(ctx, input.line, input.line.points.length - 1);
      } else {
        const left = page.strokes.filter(s => !touches(s, x, y));
        if (left.length !== page.strokes.length) {
          page.strokes = left;
          redraw();
        }
      }
      input.samples++;
    }
    if (input.line?.tool === "highlighter") drawLive(input.line);
    input.delays.push(performance.now() - e.timeStamp);
    o.onReport({ input: e.pointerType, pressure: e.pointerType === "pen" ? e.pressure : null });
  }

  element.addEventListener("pointerdown", e => {
    if (active || (e.target as Element).closest(".textbox")) return;
    o.onTextFocus(null);
    if (e.pointerType === "pen" && !penSeen) {
      penSeen = true;
      document.body.classList.add("pen-used"); // From now on, fingers scroll instead of drawing.
    }
    if (e.pointerType === "touch" && penSeen) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    // The eraser end of a pen erases, and so does a pen's side button, so it never opens menus mid-writing.
    const penEraser = e.pointerType === "pen" && (e.buttons & (PEN_ERASER | PEN_SIDE_BUTTON)) !== 0;
    const tool = penEraser ? "eraser" : settings.tool;
    if (tool === "text") return addText(position(e));
    element.setPointerCapture(e.pointerId);
    active = {
      page,
      pointer: e.pointerId,
      before: page.strokes,
      line: tool === "eraser" ? null : newStroke(tool, settings.colors[tool], settings.size),
      samples: 0,
      delays: [],
      start: performance.now(),
    };
    addSamples(active, e);
  });

  element.addEventListener("pointermove", e => {
    if (active?.page === page && active.pointer === e.pointerId) addSamples(active, e);
  });

  function finish(e: PointerEvent) {
    if (active?.page !== page || active.pointer !== e.pointerId) return;
    const input = active;
    active = null;
    const seconds = (performance.now() - input.start) / 1000;
    if (input.samples > 5 && seconds > 0) {
      input.delays.sort((a, b) => a - b);
      o.onReport({
        input: e.pointerType,
        pressure: null,
        speed: { pointsPerSecond: input.samples / seconds, delayMs: input.delays[input.delays.length >> 1] },
      });
    }
    if (input.line?.tool === "highlighter") {
      liveCtx.clearRect(0, 0, live.width, live.height);
      drawStroke(ctx, input.line);
    }
    const after = input.line ? [...input.before, input.line] : page.strokes;
    if (after !== input.before) o.commitStrokes(input.before, after);
  }
  element.addEventListener("pointerup", finish);
  element.addEventListener("pointercancel", finish);
  element.addEventListener("contextmenu", e => {
    e.preventDefault();
    if ((e as PointerEvent).pointerType === "pen" || active) return;
    const fromMouse = e.button === 2 && (e.clientX || e.clientY);
    o.onPageMenu(fromMouse ? undefined : { x: element.getBoundingClientRect().left + 16, y: Math.max(80, element.getBoundingClientRect().top + 16) });
  });

  /* ---------- Text boxes ---------- */

  function fitText(area: HTMLTextAreaElement) {
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }

  function addText([x, y]: [number, number]) {
    const box = newTextBox(x, y - settings.textSize * 0.75, settings.colors.text, settings.textSize);
    newBox = box.id;
    page.texts = [...page.texts, box];
    syncTexts();
    layer.querySelector<HTMLTextAreaElement>(`[data-id="${box.id}"] textarea`)?.focus();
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
    handle.title = "Drag to move";
    const remove = document.createElement("button");
    remove.className = "remove";
    remove.textContent = "×";
    remove.title = "Delete text box";
    remove.setAttribute("aria-label", "Delete text box");
    // The textarea's own letters are invisible. The colored letters are drawn by `shown` underneath it.
    const shown = document.createElement("div");
    shown.className = "shown";
    shown.setAttribute("aria-hidden", "true");
    const area = document.createElement("textarea");
    area.rows = 1;
    area.spellcheck = true;
    area.setAttribute("aria-label", "Text box");
    box.append(handle, remove, shown, area);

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
    area.addEventListener("input", () => {
      const text = find(id);
      if (!text) return;
      const chosen = typing.get(id);
      const spans = edit(text, area.value, chosen?.color ?? null, area.selectionEnd);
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
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // Finish typing first.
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
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        const after = copyOne(page.texts, id);
        if (!same(after, before)) o.commitTexts(before, after);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
    return box;
  }

  const el = (id: string) => layer.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  const areaOf = (id: string) => layer.querySelector<HTMLTextAreaElement>(`[data-id="${id}"] textarea`);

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
  }

  syncTexts();
  return {
    element,
    refresh() {
      redraw();
      syncTexts();
    },
    styleText,
    endPreview,
    focusText,
    destroy() {
      resize.disconnect();
      nearScreen.disconnect();
    },
  };
}
