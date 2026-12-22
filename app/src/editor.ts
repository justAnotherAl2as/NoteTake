// Shows one note as a column of pages and handles edits to it. Also tracks which pages need saving.
import { ask } from "./dialog.ts";
import { t } from "./i18n.ts";
import { History } from "./history.ts";
import { showMenu, type MenuEntry } from "./menu.ts";
import { newPage, type Note, type Page, type Paper } from "./note.ts";
import {
  createPageView, finishDrawing, isDrawing, type MenuPoint, type PageView, type PenReport, type Settings, type TextStyle,
} from "./page.ts";

interface Options {
  title: HTMLInputElement;
  pages: HTMLElement;
  scrollRoot: HTMLElement;
  settings: Settings;
  onChange(): void;
  onReport(report: PenReport): void;
}
type Side = "before" | "after";

/** What one save writes. */
export interface Changes {
  note: Note;
  pages: Page[];
  pageIds: string[];
}


const blurActive = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};
const isEmpty = (page: Page) => !page.strokes.length && !page.texts.length;

export class Editor {
  note: Note;
  /** While true, nothing can be edited. */
  locked = false;
  private history = new History();
  private views = new Map<string, PageView>();
  private options: Options;
  /** Pages changed since they were last saved. */
  private dirty = new Set<string>();
  /** Pages that have a file on disk. */
  private onDisk = new Set<string>();
  /** The text box being worked on. It stays selected while the toolbar is used, so styles apply to it. */
  private selectedText: { pageId: string; id: string } | null = null;
  private previewPage: string | null = null;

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

  /** Ends a stroke, typing and a color preview, so they become part of the note. */
  finishInput(): void {
    finishDrawing();
    const focused = document.activeElement;
    if (focused === this.options.title || this.options.pages.contains(focused)) blurActive();
    this.styleText({}, "end");
  }
  /** Whether a stroke is being drawn right now. */
  get hasOpenInput(): boolean { return isDrawing(); }

  /** Shows a note. Edits to the old one that were not saved are lost, so save first. Pass saved = true if it was loaded from disk. */
  show(note: Note, saved: boolean): void {
    blurActive();
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    this.note = note;
    this.history = new History();
    this.dirty.clear();
    this.onDisk = new Set(saved ? note.pages.map(p => p.id) : []);
    this.selectedText = null;
    this.previewPage = null;
    this.render();
    this.options.scrollRoot.scrollTop = 0;
  }

  /* ---------- Saving ---------- */

  /** The pages to write now: changed ones, and ones that have no file yet. */
  takeChanges(): Changes {
    const pages = this.note.pages.filter(p => this.dirty.has(p.id) || !this.onDisk.has(p.id));
    this.dirty.clear();
    return { note: this.note, pages, pageIds: this.note.pages.map(p => p.id) };
  }
  /** After a save, the note's page files are exactly the pages it listed. */
  saved(changes: Changes): void {
    if (changes.note === this.note) this.onDisk = new Set(changes.pageIds);
  }
  saveFailed(changes: Changes): void {
    if (changes.note !== this.note) return;
    for (const p of changes.pages) this.dirty.add(p.id);
    // Files of pages the note no longer lists may be gone. If undo brings such a page back, write it again.
    this.onDisk = new Set(changes.pageIds.filter(id => this.onDisk.has(id)));
  }

  /* ---------- Text style from the toolbar ---------- */

  /**
   * Applies a color or size to the selected text box. "preview" shows it without an undo step (color wheel),
   * "end" turns the preview into one undo step. Returns false if no text box is selected.
   */
  styleText(patch: TextStyle, mode: "apply" | "preview" | "end"): boolean {
    if (mode === "end") {
      const page = this.previewPage;
      this.previewPage = null;
      if (page) this.views.get(page)?.endPreview();
      return page !== null;
    }
    const selected = this.selectedText;
    const view = selected && this.views.get(selected.pageId);
    if (!selected || !view) return false;
    if (mode === "preview") {
      if (this.previewPage && this.previewPage !== selected.pageId) this.styleText({}, "end");
      this.previewPage = selected.pageId;
    }
    return view.styleText(selected.id, patch, mode);
  }
  focusSelectedText(): void {
    if (this.selectedText) this.views.get(this.selectedText.pageId)?.focusText(this.selectedText.id);
  }
  clearTextSelection(): void {
    this.styleText({}, "end");
    this.selectedText = null;
  }

  /* ---------- Edits ---------- */

  undo(): void {
    blurActive(); // Text being typed becomes its own undo step first.
    if (!this.locked && !isDrawing() && this.history.undo()) this.options.onChange();
  }
  redo(): void {
    blurActive();
    if (!this.locked && !isDrawing() && this.history.redo()) this.options.onChange();
  }
  setTitle(title: string): void {
    this.note.title = title;
    this.options.title.value = title;
    this.options.onChange();
  }
  setPinned(pinned: boolean): void {
    this.note.pinned = pinned;
    this.options.onChange();
  }
  setPaper(paper: Paper): void {
    const note = this.note;
    const values = { before: note.paper, after: paper };
    this.change(side => {
      note.paper = values[side];
      for (const view of this.views.values()) view.refresh();
    });
  }
  addPage(after?: Page): void {
    const page = newPage();
    const pages = [...this.note.pages];
    pages.splice(after ? pages.indexOf(after) + 1 : pages.length, 0, page);
    this.setPages(pages);
    this.views.get(page.id)?.element.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async removePage(page: Page): Promise<void> {
    if (this.note.pages.length === 1) return;
    if (!isEmpty(page) && !(await ask({
      title: t.removePageTitle,
      message: t.removePageMessage,
      confirm: t.removePage,
      danger: true,
    }))) return;
    if (this.note.pages.includes(page)) this.setPages(this.note.pages.filter(p => p !== page));
  }

  private change(apply: (side: Side) => void): void {
    this.history.run({ undo: () => apply("before"), redo: () => apply("after") });
    this.options.onChange();
  }
  private setPages(after: Page[]): void {
    finishDrawing(); // Rebuilding the page list would cut off a stroke in progress.
    const note = this.note;
    const values = { before: note.pages, after };
    this.change(side => {
      note.pages = values[side];
      this.render();
    });
  }
  /** A change to one page. The page is marked for saving whenever the change is done, undone or redone. */
  private commit(page: Page, apply: (side: Side) => void): void {
    this.change(side => {
      apply(side);
      this.dirty.add(page.id);
      this.views.get(page.id)?.refresh();
    });
  }

  /* ---------- Menus ---------- */

  private pageMenu(page: Page, at?: MenuPoint): void {
    const entries: MenuEntry[] = [
      { text: t.addPageAfter, action: () => this.addPage(page) },
      { text: t.removePage, enabled: this.note.pages.length > 1, action: () => void this.removePage(page) },
      "separator",
      {
        text: t.paper,
        items: (["blank", "lined", "grid"] as const satisfies Paper[]).map(paper => ({
          text: t[paper],
          checked: this.note.paper === paper,
          action: () => { if (paper !== this.note.paper) this.setPaper(paper); },
        })),
      },
    ];
    void showMenu(entries, at);
  }

  /* ---------- Display ---------- */

  /** Shows the page bars in the current language. Other fixed text is changed by translatePage(). */
  refreshText(): void {
    finishDrawing();
    this.render();
  }

  private view(page: Page): PageView {
    let view = this.views.get(page.id);
    if (!view) {
      const { settings } = this.options;
      view = createPageView({
        page,
        paper: () => this.note.paper,
        settings,
        scrollRoot: this.options.scrollRoot,
        commitStrokes: (before, after) => this.commit(page, side => { page.strokes = side === "before" ? before : after; }),
        commitTexts: (before, after) => this.commit(page, side => { page.texts = side === "before" ? before : after; }),
        onEdit: () => {
          this.dirty.add(page.id);
          this.options.onChange();
        },
        onReport: this.options.onReport,
        onPageMenu: at => this.pageMenu(page, at),
        onTextFocus: id => {
          if (id) this.selectedText = { pageId: page.id, id };
          else if (this.selectedText?.pageId === page.id) this.selectedText = null;
        },
        onTextMenu: (text, at) => void showMenu([
          { text: t.allTextCurrentColor, action: () => text.change({ color: settings.colors.text, spans: undefined }) },
          { text: t.useTextSize(settings.textSize), action: () => text.change({ size: settings.textSize }) },
          "separator",
          { text: t.deleteTextBox, action: () => text.remove() },
        ], at),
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
      label.textContent = t.pageOf(i + 1, pages.length);
      const remove = document.createElement("button");
      remove.textContent = t.removePage;
      remove.disabled = pages.length === 1;
      remove.addEventListener("click", () => void this.removePage(page));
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
    add.textContent = t.addPage;
    add.addEventListener("click", () => this.addPage());
    this.options.pages.replaceChildren(...items, add);
  }
}
