// Shows one note and handles edits to it.
import { createDrawing, isDrawing, type PenReport, type PenSettings } from "./drawing.ts";
import { History } from "./history.ts";
import { MAX_HEIGHT, newDrawing, newText, type Block, type DrawingBlock, type Note, type TextBlock } from "./note.ts";

interface Options {
  title: HTMLInputElement;
  blocks: HTMLElement;
  settings: PenSettings;
  onChange(): void;
  onReport(report: PenReport): void;
}

export class Editor {
  note: Note;
  private history = new History();
  private activeBlock: string | null = null;
  private redrawers = new Map<string, () => void>();
  private options: Options;

  constructor(note: Note, options: Options) {
    this.note = note;
    this.options = options;
    options.title.addEventListener("input", () => {
      this.note.title = options.title.value;
      options.onChange();
    });
    this.render();
  }

  get canUndo() { return this.history.canUndo; }
  get canRedo() { return this.history.canRedo; }

  show(note: Note): void {
    this.note = note;
    this.history = new History();
    this.activeBlock = null;
    this.render();
  }
  undo(): void {
    if (!isDrawing() && this.history.undo()) this.options.onChange();
  }
  redo(): void {
    if (!isDrawing() && this.history.redo()) this.options.onChange();
  }

  /** Adds a drawing below the block that was used last, or at the end. */
  addDrawing(): void {
    const blocks = this.note.blocks;
    const at = blocks.findIndex(b => b.id === this.activeBlock);
    const index = at < 0 ? blocks.length : at + 1;
    const added: Block[] = [newDrawing()];
    if (blocks[index]?.type !== "text") added.push(newText());
    this.setBlocks(blocks.toSpliced(index, 0, ...added));
  }

  private change(apply: (value: "before" | "after") => void): void {
    this.history.run({ undo: () => apply("before"), redo: () => apply("after") });
    this.options.onChange();
  }
  private setBlocks(after: Block[]): void {
    const note = this.note;
    const values = { before: note.blocks, after };
    this.change(v => { note.blocks = values[v]; this.render(); });
  }
  private setHeight(block: DrawingBlock, after: number): void {
    const values = { before: block.height, after };
    this.change(v => { block.height = values[v]; this.render(); });
  }

  private render(): void {
    this.redrawers.clear();
    this.options.title.value = this.note.title;
    this.options.blocks.replaceChildren(
      ...this.note.blocks.map(b => b.type === "text" ? this.renderText(b) : this.renderDrawing(b)));
  }

  private renderText(block: TextBlock): HTMLElement {
    const area = document.createElement("textarea");
    const fit = () => {
      area.style.height = "auto";
      area.style.height = `${area.scrollHeight}px`;
    };
    area.rows = 1;
    area.value = block.text;
    area.placeholder = "Type here";
    area.setAttribute("aria-label", "Note text");
    area.addEventListener("focus", () => { this.activeBlock = block.id; });
    area.addEventListener("input", () => {
      block.text = area.value;
      fit();
      this.options.onChange();
    });
    let width = 0;
    new ResizeObserver(() => {
      if (area.clientWidth === width) return;
      width = area.clientWidth;
      fit();
    }).observe(area);
    return area;
  }

  private renderDrawing(block: DrawingBlock): HTMLElement {
    const { canvas, redraw } = createDrawing({
      block,
      settings: this.options.settings,
      onStart: () => { this.activeBlock = block.id; },
      onStrokes: (before, after) => {
        const values = { before, after };
        this.change(v => { block.strokes = values[v]; this.redrawers.get(block.id)?.(); });
      },
      onReport: this.options.onReport,
    });
    this.redrawers.set(block.id, redraw);

    const taller = document.createElement("button");
    taller.textContent = "Make taller";
    taller.disabled = block.height >= MAX_HEIGHT;
    taller.addEventListener("click", () => this.setHeight(block, Math.min(MAX_HEIGHT, block.height + 200)));
    const remove = document.createElement("button");
    remove.textContent = "Remove drawing";
    remove.addEventListener("click", () => this.setBlocks(this.note.blocks.filter(b => b !== block)));

    const buttons = document.createElement("div");
    buttons.className = "group";
    buttons.append(taller, remove);
    const box = document.createElement("div");
    box.className = "drawing";
    box.append(canvas, buttons);
    return box;
  }
}
