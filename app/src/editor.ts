// Shows one note as a column of pages and handles edits to it.
import { History } from "./history.ts";
import { newPage, type Note, type Page, type Paper } from "./note.ts";
import { createPageView, isDrawing, type PageView, type PenReport, type Settings } from "./page.ts";

interface Options {
  title: HTMLInputElement;
  pages: HTMLElement;
  scrollRoot: HTMLElement;
  settings: Settings;
  onChange(): void;
  onReport(report: PenReport): void;
}
type Side = "before" | "after";

const blurActive = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};
const isEmpty = (page: Page) => !page.strokes.length && !page.texts.length;

export class Editor {
  note: Note;
  private history = new History();
  private views = new Map<string, PageView>();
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
    blurActive();
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    this.note = note;
    this.history = new History();
    this.render();
    this.options.scrollRoot.scrollTop = 0;
  }
  undo(): void {
    blurActive(); // Text being typed becomes its own undo step first.
    if (!isDrawing() && this.history.undo()) this.options.onChange();
  }
  redo(): void {
    blurActive();
    if (!isDrawing() && this.history.redo()) this.options.onChange();
  }

  setPaper(paper: Paper): void {
    const note = this.note;
    const values = { before: note.paper, after: paper };
    this.change(side => {
      note.paper = values[side];
      for (const view of this.views.values()) view.refresh();
    });
  }
  addPage(): void {
    const page = newPage();
    this.setPages([...this.note.pages, page]);
    this.views.get(page.id)?.element.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  removePage(page: Page): void {
    if (this.note.pages.length === 1) return;
    if (!isEmpty(page) && !confirm("Remove this page and everything on it? You can undo this.")) return;
    this.setPages(this.note.pages.filter(p => p !== page));
  }

  private change(apply: (side: Side) => void): void {
    this.history.run({ undo: () => apply("before"), redo: () => apply("after") });
    this.options.onChange();
  }
  private setPages(after: Page[]): void {
    const note = this.note;
    const values = { before: note.pages, after };
    this.change(side => {
      note.pages = values[side];
      this.render();
    });
  }
  private commit(page: Page, apply: (side: Side) => void): void {
    this.change(side => {
      apply(side);
      this.views.get(page.id)?.refresh();
    });
  }

  private view(page: Page): PageView {
    let view = this.views.get(page.id);
    if (!view) {
      view = createPageView({
        page,
        paper: () => this.note.paper,
        settings: this.options.settings,
        scrollRoot: this.options.scrollRoot,
        commitStrokes: (before, after) => this.commit(page, side => { page.strokes = side === "before" ? before : after; }),
        commitTexts: (before, after) => this.commit(page, side => { page.texts = side === "before" ? before : after; }),
        onEdit: this.options.onChange,
        onReport: this.options.onReport,
      });
      this.views.set(page.id, view);
    }
    return view;
  }

  private render(): void {
    const { pages } = this.note;
    const ids = new Set(pages.map(p => p.id));
    for (const [id, view] of this.views) {
      if (ids.has(id)) continue;
      view.destroy();
      this.views.delete(id);
    }
    this.options.title.value = this.note.title;

    const items = pages.map((page, i) => {
      const label = document.createElement("span");
      label.textContent = `Page ${i + 1} of ${pages.length}`;
      const remove = document.createElement("button");
      remove.textContent = "Remove page";
      remove.disabled = pages.length === 1;
      remove.addEventListener("click", () => this.removePage(page));
      const bar = document.createElement("div");
      bar.className = "page-bar";
      bar.append(label, remove);
      const item = document.createElement("section");
      item.setAttribute("aria-label", label.textContent);
      item.append(this.view(page).element, bar);
      return item;
    });
    const add = document.createElement("button");
    add.id = "add-page";
    add.textContent = "Add page";
    add.addEventListener("click", () => this.addPage());
    this.options.pages.replaceChildren(...items, add);
  }
}
