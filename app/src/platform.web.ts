// The web editor's version of platform.ts. Notes live in memory only and are gone when the tab closes; people
// keep a note by downloading it. Settings (language, theme) are kept in the browser.
import { readStore, writeStore } from "./browserStore.ts";
import type { MenuEntry } from "./menu.ts";

export const IS_WEB: boolean = true;

/* ---------- Notes in memory, answering the same commands as the Rust side ---------- */

interface Stored {
  meta: string;
  pages: Map<string, string>;
  modified: number;
}
const notes = new Map<string, Stored>();
const SETTINGS_KEY = "notetake-settings";

const missing = () => new Error("The note is not open in this tab any more.");
const metaOf = (stored: Stored) => JSON.parse(stored.meta) as { id: string; title: string; pinned?: boolean; pages: string[] };

const commands: Record<string, (args: Record<string, unknown>) => unknown> = {
  list_notes: () => ({
    notes: [...notes.values()]
      .sort((a, b) => b.modified - a.modified)
      .map(n => {
        const meta = metaOf(n);
        return { id: meta.id, title: meta.title, pinned: !!meta.pinned, modified: n.modified, legacy: false };
      }),
    unreadable: [],
  }),
  load_note: ({ id }) => {
    const n = notes.get(id as string);
    if (!n) throw missing();
    return { meta: n.meta, pages: metaOf(n).pages.map(p => n.pages.get(p) ?? "null") };
  },
  load_meta: ({ id }) => {
    const n = notes.get(id as string);
    if (!n) throw missing();
    return n.meta;
  },
  note_exists: ({ id }) => notes.has(id as string),
  save_note: ({ id, meta, pages }) => {
    const n = notes.get(id as string) ?? { meta: "", pages: new Map(), modified: 0 };
    for (const page of pages as { id: string; content: string }[]) n.pages.set(page.id, page.content);
    n.meta = meta as string;
    const listed = new Set(metaOf(n).pages);
    for (const page of n.pages.keys()) if (!listed.has(page)) n.pages.delete(page);
    n.modified = Date.now();
    notes.set(id as string, n);
  },
  trash_note: ({ id }) => { notes.delete(id as string); },
  load_legacy: () => { throw missing(); },
  retire_legacy: () => {},
  load_settings: () => readStore(SETTINGS_KEY),
  save_settings: ({ content }) => { writeStore(SETTINGS_KEY, content as string); },
  test_mode: () => false,
  screen_color_at_cursor: () => null,
  pick_screen_color: async () => {
    try {
      return (await new (window as unknown as { EyeDropper: new () => EyeDropper }).EyeDropper().open()).sRGBHex;
    } catch {
      return null; // Cancelled with Esc.
    }
  },
};
interface EyeDropper {
  open(): Promise<{ sRGBHex: string }>;
}

export async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const run = commands[command];
  if (!run) throw new Error(`${command} is not available in the web editor.`);
  return (await run(args)) as T;
}

export const appVersion = async () => __APP_VERSION__;
export function setWindowTheme(_theme: "light" | "dark" | null): void {}
/** Browsers don't allow waiting before a tab closes. main.ts warns about unsaved notes with beforeunload. */
export function onWindowClose(_handler: (cancel: () => void) => Promise<void>): void {}

/** Downloads a note file. Browsers decide where it goes, so this always resolves true. */
export async function saveNoteFile(name: string, _kind: string, content: string): Promise<boolean> {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}

/** Chrome and Edge can pick a color from the screen. Firefox and Safari can't yet. */
export const canPickFromScreen = "EyeDropper" in window;

/* ---------- Menus drawn by the page ---------- */

let mouse = { x: 0, y: 0 };
addEventListener("pointerdown", e => { mouse = { x: e.clientX, y: e.clientY }; }, true);
addEventListener("contextmenu", e => { mouse = { x: e.clientX, y: e.clientY }; }, true);

/** Shows a menu and returns once it is closed. No point means "at the mouse". */
export function popupMenu(entries: MenuEntry[], at?: { x: number; y: number }): Promise<void> {
  return new Promise(resolve => {
    const opened: HTMLElement[] = [];
    const focusedBefore = document.activeElement;
    const closeAll = () => {
      // Back to the button that opened the menu, for people who use the keyboard.
      const back = opened.some(menu => menu.contains(document.activeElement)) && focusedBefore instanceof HTMLButtonElement;
      if (back) focusedBefore.focus();
      for (const menu of opened) menu.remove();
      removeEventListener("pointerdown", outside, true);
      removeEventListener("keydown", keys, true);
      removeEventListener("blur", closeAll);
      resolve();
    };
    const outside = (e: Event) => {
      if (!opened.some(menu => menu.contains(e.target as Node))) closeAll();
    };
    const back = () => {
      opened.pop()!.remove();
      opened.at(-1)?.querySelector<HTMLElement>("[aria-expanded=true]")?.focus();
    };
    const keys = (e: KeyboardEvent) => {
      const menu = opened.at(-1)!;
      const items = [...menu.querySelectorAll<HTMLButtonElement>(":scope > button:not(:disabled)")];
      const focused = document.activeElement as HTMLElement | null;
      const index = items.indexOf(focused as HTMLButtonElement);
      if (e.key === "Escape" || (e.key === "ArrowLeft" && opened.length > 1)) {
        if (opened.length > 1) back();
        else closeAll();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const step = e.key === "ArrowDown" ? 1 : -1;
        items[(index + step + items.length) % items.length]?.focus();
      } else if (e.key === "ArrowRight" && focused?.getAttribute("aria-haspopup")) {
        focused.click();
      } else if (e.key === "Tab") {
        closeAll();
      } else {
        return; // Enter and Space press the focused item as usual.
      }
      e.preventDefault();
      e.stopPropagation();
    };

    function open(list: MenuEntry[], x: number, y: number, level: number): HTMLElement {
      while (opened.length > level) opened.pop()!.remove();
      const menu = document.createElement("div");
      menu.className = "web-menu";
      menu.setAttribute("role", "menu");
      for (const entry of list) {
        if (entry === "separator") {
          menu.append(Object.assign(document.createElement("hr"), { role: "separator" }));
          continue;
        }
        const item = document.createElement("button");
        item.type = "button";
        item.disabled = entry.enabled === false;
        item.setAttribute("role", entry.checked === undefined ? "menuitem" : "menuitemradio");
        if (entry.checked !== undefined) item.setAttribute("aria-checked", String(entry.checked));
        item.textContent = entry.text;
        if (entry.items) {
          item.setAttribute("aria-haspopup", "menu");
          item.setAttribute("aria-expanded", "false");
          const show = () => {
            for (const other of menu.querySelectorAll("[aria-expanded]")) other.setAttribute("aria-expanded", "false");
            item.setAttribute("aria-expanded", "true");
            const box = item.getBoundingClientRect();
            open(entry.items!, box.right - 4, box.top - 5, level + 1).querySelector("button")?.focus();
          };
          item.addEventListener("click", show);
          item.addEventListener("pointerenter", show);
        } else {
          item.addEventListener("pointerenter", () => {
            while (opened.length > level + 1) opened.pop()!.remove();
            item.focus();
          });
          item.addEventListener("click", () => {
            closeAll();
            entry.action?.();
          });
        }
        menu.append(item);
      }
      document.body.append(menu);
      opened.push(menu);
      // Keep the menu inside the window.
      const box = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(4, Math.min(x, innerWidth - box.width - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, innerHeight - box.height - 4))}px`;
      return menu;
    }

    const first = open(entries, (at ?? mouse).x, (at ?? mouse).y, 0);
    first.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    addEventListener("pointerdown", outside, true);
    addEventListener("keydown", keys, true);
    addEventListener("blur", closeAll);
  });
}
