// Connects the toolbar, the note list, the editor and saving.
import { IS_WEB, appVersion, invoke, onWindowClose, saveNoteFile, setWindowTheme } from "./platform.ts";
import { setupUpdates } from "./updates.ts";
import { createColorPicker } from "./color.ts";
import { inkCursor } from "./cursor.ts";
import { readStore, writeStore } from "./browserStore.ts";
import { ask, askText } from "./dialog.ts";
import { Editor, type Changes } from "./editor.ts";
import { menuPoint, showMenu } from "./menu.ts";
import { PAGE_WIDTH, PAPERS, PEN_SIZES, TEXT_SIZES, clamp, newNote, type Note, type Paper } from "./note.ts";
import {
  DamagedNoteError, NOTE_FILE_EXTENSION, NewerFormatError, NotANoteFileError, copyNote, fromNoteFile, noteFileName,
  toNoteFile, upgradeOld,
} from "./noteFile.ts";
import { LANGUAGES, setLanguage, t, translatePage, type Language } from "./i18n.ts";
import { THEMES, readPrefs, writePrefs, type Prefs, type StoredPrefs, type Theme } from "./prefs.ts";
import { SaveQueue } from "./saveQueue.ts";
import type { PenReport, Settings, Tool } from "./page.ts";
import {
  listNotes, loadLegacy, loadMeta, loadNote, retireLegacy, saveMeta, saveNote, trashNote, type NoteSummary,
  noteExists,
} from "./storage.ts";

const PRESETS = { black: "#1d2433", blue: "#2257c4", red: "#c62828", green: "#2e7d32", yellow: "#ffd400" } as const;
const SAVE_DELAY_MS = 500;
const SAVE_RETRY_MS = 5000;

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings: Settings = {
  tool: "pen",
  colors: { pen: PRESETS.black, highlighter: "#ffe066", text: PRESETS.black },
  size: 3,
  textSize: 20,
};
let notes: NoteSummary[] = [];
const errorText = (error: unknown) =>
  error instanceof NewerFormatError ? t.newerFormat
  : error instanceof DamagedNoteError ? t.damaged
  : error instanceof NotANoteFileError ? t.notANoteFile
  : `${error}`.replace(/^Error: /, "");

/* ---------- Settings: language and theme ---------- */

// The last choice is also kept in the browser storage, so the first frame already has the right language
// and colors. settings.json stays the real copy.
const PREFS_HINT = "notetake-prefs";
let prefs: Prefs = readPrefs(readStore(PREFS_HINT), navigator.languages).prefs;
let storedPrefs: StoredPrefs | null = null; // null until settings.json was read.
const darkSystem = matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && darkSystem.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // The title bar and right-click menus are drawn by Windows. null follows the Windows setting.
  setWindowTheme(prefs.theme === "system" ? null : prefs.theme);
}
darkSystem.addEventListener("change", applyTheme);

/** Also shows text made by code (note list, pages, toolbar titles) in the new language. */
function applyLanguage() {
  setLanguage(prefs.language);
  document.documentElement.lang = prefs.language;
  translatePage();
  for (const b of document.querySelectorAll<HTMLElement>("#colors [data-preset]")) {
    const name = t[b.dataset.preset as keyof typeof PRESETS];
    b.title = name;
    b.setAttribute("aria-label", name);
  }
}

// The web editor keeps nothing, so some text differs. data-t-web names the web editor's text.
document.documentElement.dataset.platform = IS_WEB ? "web" : "app";
if (IS_WEB) for (const el of document.querySelectorAll<HTMLElement>("[data-t-web]")) el.dataset.t = el.dataset.tWeb;
/** What the status shows while nothing is wrong. */
const savedText = () => (IS_WEB ? t.webStatus : t.saved);

function applyPrefs() {
  applyTheme();
  applyLanguage();
  writeStore(PREFS_HINT, JSON.stringify(prefs));
}
applyPrefs();

/** Changes a setting, shows it right away and saves it. */
async function changePrefs(patch: Partial<Prefs>) {
  const languageChanged = patch.language !== undefined && patch.language !== prefs.language;
  const showedSaved = get("status").textContent === savedText();
  prefs = { ...prefs, ...patch };
  applyPrefs();
  if (languageChanged) {
    renderList();
    editor.refreshText();
    updateColors();
    if (showedSaved) setStatus(savedText());
  }
  try {
    // If reading failed at the start, read again first. Writing without it would lose settings this version
    // doesn't know.
    storedPrefs ??= readPrefs(await invoke<string | null>("load_settings"), navigator.languages).stored;
    const content = writePrefs(storedPrefs, prefs);
    await invoke("save_settings", { content });
    storedPrefs = JSON.parse(content);
    get("settings-status").textContent = "";
  } catch (error) {
    get("settings-status").textContent = t.couldNotSaveSettings(errorText(error));
  }
}

async function loadPrefs() {
  try {
    const loaded = readPrefs(await invoke<string | null>("load_settings"), navigator.languages);
    storedPrefs = loaded.stored;
    if (JSON.stringify(loaded.prefs) !== JSON.stringify(prefs)) {
      prefs = loaded.prefs;
      applyPrefs();
    }
  } catch {
    // Settings that can't be read are not worth stopping for. The defaults are used.
  }
}

function setupSettings() {
  const language = get<HTMLSelectElement>("language");
  // Each language is named in itself, so it can be found whatever the current language is.
  language.replaceChildren(...LANGUAGES.map(code => {
    setLanguage(code);
    const option = new Option(t.languageName, code);
    option.lang = code;
    return option;
  }));
  setLanguage(prefs.language);
  const theme = get<HTMLSelectElement>("theme");
  const show = () => {
    language.value = prefs.language;
    theme.value = prefs.theme;
  };
  language.addEventListener("change", () => {
    if (LANGUAGES.includes(language.value as Language)) void changePrefs({ language: language.value as Language });
  });
  theme.addEventListener("change", () => {
    if (THEMES.includes(theme.value as Theme)) void changePrefs({ theme: theme.value as Theme });
  });
  get("settings").addEventListener("click", () => {
    show();
    get<HTMLDialogElement>("settings-box").showModal();
  });
}

/* ---------- Saving ---------- */

function setStatus(text: string, isError = false) {
  get("status").textContent = text;
  get("status").classList.toggle("error", isError);
}

function noteChanged() {
  notDownloaded.add(editor.note.id);
  setStatus(IS_WEB ? t.webStatus : t.saving);
  updateControls();
  saver.changed();
}

const saver = new SaveQueue<Changes>({
  take: () => editor.takeChanges(),
  save: changes => saveNote(changes.note, changes.pages),
  saved(changes) {
    editor.saved(changes);
    remember(changes.note);
    if (!saver.unsaved) setStatus(savedText());
  },
  failed(changes, error) {
    editor.saveFailed(changes);
    setStatus(t.notSaved(errorText(error)), true);
  },
  delayMs: SAVE_DELAY_MS,
  retryMs: SAVE_RETRY_MS,
});

/** Saves now, including a stroke or text that is not finished yet. Returns false if something is not saved. */
async function flush(): Promise<boolean> {
  do {
    editor.finishInput();
    if (!(await saver.flush())) return false;
  } while (editor.hasOpenInput); // A new stroke was started while saving.
  return true;
}

/** Blocks editing for a moment, while there is no note that edits could belong to. */
function setLocked(locked: boolean) {
  if (locked) editor.finishInput();
  editor.locked = locked;
  for (const el of document.querySelectorAll<HTMLElement>("aside, header, #workspace")) el.inert = locked;
}

/* ---------- Note list ---------- */

function remember(note: Note) {
  const entry = { id: note.id, title: note.title, pinned: note.pinned, modified: Date.now(), legacy: false };
  notes = [entry, ...notes.filter(n => n.id !== note.id)];
  renderList();
}
const summary = (id: string) => notes.find(n => n.id === id);
const nameOf = (n: { title: string }) => n.title || t.untitled;

let shownList = "";
function renderList() {
  // Saving calls this often. Replacing rows that didn't change would swallow a click that is just happening.
  const list = JSON.stringify([prefs.language, editor.note.id, notes.map(n => [n.id, n.title, n.pinned])]);
  if (list === shownList) return;
  shownList = list;
  const item = (n: NoteSummary) => {
    const row = document.createElement("div");
    row.className = "note-item";
    if (n.id === editor.note.id) row.setAttribute("aria-current", "true");
    const open = document.createElement("button");
    open.className = "open";
    open.textContent = nameOf(n);
    open.addEventListener("click", () => {
      if (narrow.matches) setSidebar(false);
      void openNote(n.id);
    });
    const more = document.createElement("button");
    more.className = "more";
    more.textContent = "⋯";
    more.title = t.moreOptions;
    more.setAttribute("aria-label", t.moreOptionsFor(nameOf(n)));
    more.addEventListener("click", () => noteMenu(n.id, more));
    row.addEventListener("contextmenu", e => {
      e.preventDefault();
      noteMenu(n.id, more, e);
    });
    row.append(open, more);
    return row;
  };
  const heading = (text: string) => {
    const h = document.createElement("h2");
    h.textContent = text;
    return h;
  };
  const pinned = notes.filter(n => n.pinned);
  const others = notes.filter(n => !n.pinned);
  get("notes").replaceChildren(
    ...(pinned.length ? [heading(t.pinned), ...pinned.map(item)] : []),
    ...(pinned.length && others.length ? [heading(t.notes)] : []),
    ...others.map(item),
  );
}

function noteMenu(id: string, anchor: Element, e?: MouseEvent) {
  const n = summary(id);
  if (!n) return;
  void showMenu([
    { text: n.pinned ? t.unpin : t.pin, action: () => void setPinned(id, !n.pinned) },
    { text: t.renameMenu, action: () => void renameNote(id) },
    { text: t.duplicate, action: () => void duplicateNote(id) },
    { text: IS_WEB ? t.download : t.exportMenu, action: () => void downloadNote(id) },
    "separator",
    { text: t.deleteMenu, action: () => void deleteNote(id) },
  ], e ? menuPoint(e, anchor) : { x: anchor.getBoundingClientRect().left, y: anchor.getBoundingClientRect().bottom });
}

/** Changes the title or pin of any note. The open note goes through the editor, others are changed on disk. */
async function changeNote(id: string, patch: { title?: string; pinned?: boolean }) {
  try {
    if (id === editor.note.id) {
      if (patch.title !== undefined) editor.setTitle(patch.title);
      if (patch.pinned !== undefined) editor.setPinned(patch.pinned);
      if (!(await flush())) return;
    } else {
      const meta = { ...(await loadMeta(id)), ...patch };
      await saveMeta(meta);
      notDownloaded.add(id);
    }
    notes = notes.map(n => (n.id === id ? { ...n, ...patch } : n));
    renderList();
  } catch (error) {
    setStatus(t.couldNotChange(errorText(error)), true);
  }
}
const setPinned = (id: string, pinned: boolean) => changeNote(id, { pinned });

async function renameNote(id: string) {
  const n = summary(id);
  if (!n) return;
  const title = await askText({ title: t.renameTitle, label: t.name, value: n.title, confirm: t.rename });
  if (title !== null) await changeNote(id, { title });
}

async function duplicateNote(id: string) {
  const request = ++lastRequest;
  if (!(await flush())) return;
  try {
    const source = id === editor.note.id ? editor.note : await loadNote(id);
    const copy = copyNote(source, t.copyName(nameOf(source)));
    await saveNote(copy, copy.pages);
    notDownloaded.add(copy.id);
    remember(copy);
    if (!(await replaceNote(request, copy))) return;
    setStatus(t.copyMade);
  } catch (error) {
    setStatus(t.couldNotCopy(errorText(error)), true);
  }
}

async function deleteNote(id: string) {
  const n = id === editor.note.id ? editor.note : summary(id);
  if (!n) return;
  const confirmed = await ask({
    title: t.deleteTitle(nameOf(n)),
    message: IS_WEB ? t.deleteMessageWeb : t.deleteMessage,
    confirm: t.delete,
    danger: true,
  });
  if (!confirmed) return;
  const request = ++lastRequest; // A note that is still loading must not appear after this.
  const isOpen = id === editor.note.id;
  // Nothing can be drawn into a note that is being deleted: the next save would bring it back.
  if (isOpen) setLocked(true);
  try {
    if (isOpen && !(await flush())) return;
    if (summary(id)) await trashNote(id);
    notes = notes.filter(other => other.id !== id);
    notDownloaded.delete(id);
    if (isOpen) await openFirst(request);
    renderList();
    setStatus(t.noteDeleted);
  } catch (error) {
    // Never leave a deleted note on screen, because the next edit would save it again.
    if (isOpen && !summary(id)) show(newNote(), false);
    setStatus(errorText(error), true);
  } finally {
    if (isOpen) setLocked(false);
  }
}

/* ---------- Note list: shown or hidden ---------- */

/** Below this width the note list slides over the note instead of sitting next to it (see styles.css). */
const narrow = matchMedia("(max-width: 900px)");
function setSidebar(open: boolean) {
  document.body.classList.toggle("sidebar-closed", !open);
  get("toggle-sidebar").setAttribute("aria-expanded", String(open));
}
setSidebar(!narrow.matches);
narrow.addEventListener("change", () => setSidebar(!narrow.matches));
get("toggle-sidebar").addEventListener("click", () => setSidebar(document.body.classList.contains("sidebar-closed")));
get("scrim").addEventListener("click", () => setSidebar(false));
addEventListener("keydown", e => {
  if (e.key === "Escape" && narrow.matches && !document.body.classList.contains("sidebar-closed") && !document.querySelector("dialog[open], .web-menu")) setSidebar(false);
});

/* ---------- Opening notes ---------- */

function show(note: Note, saved: boolean) {
  if (narrow.matches) setSidebar(false); // On small screens the list covers the note, so get it out of the way.
  editor.show(note, saved);
  renderList();
  updateControls();
  updateCursor();
}
/** Counts requests to show another note. Only the newest one may do it, so a slow note can't replace a later choice. */
let lastRequest = 0;

/**
 * Shows a note that was just loaded or made. The old note could be edited until now, so it is saved again
 * first. Nothing may wait between that and show(). Returns false if the old note has to stay.
 */
async function replaceNote(request: number, note: Note): Promise<boolean> {
  if (request !== lastRequest || !(await flush()) || request !== lastRequest) return false;
  show(note, true);
  return true;
}
async function openNote(id: string) {
  const request = ++lastRequest;
  if (id === editor.note.id || !(await flush())) return;
  try {
    if (await replaceNote(request, await loadNote(id))) setStatus(savedText());
  } catch (error) {
    if (request !== lastRequest) return;
    setStatus(error instanceof NewerFormatError ? t.newerFormat : t.couldNotOpen(errorText(error)), true);
  }
}
/** Opens the first pinned note, else the newest. Notes that can't be opened are skipped. */
async function openFirst(request: number) {
  const candidates = [...notes.filter(n => n.pinned), ...notes.filter(n => !n.pinned)].filter(n => !n.legacy);
  for (const n of candidates) {
    try {
      await replaceNote(request, await loadNote(n.id));
      return;
    } catch {
      // Try the next one. The note stays in the list, and opening it shows why it failed.
    }
  }
  show(newNote(), false);
}
async function createNote() {
  const request = ++lastRequest;
  if (!(await flush()) || request !== lastRequest) return;
  show(newNote(), false);
  setStatus(IS_WEB ? t.webStatus : t.newNoteStatus);
}

/* ---------- Note files: export or download, and import ---------- */

/** Notes changed since they were last downloaded. The web editor warns before they are lost. */
const notDownloaded = new Set<string>();

async function downloadNote(id: string) {
  // The open note is exported from memory, so it can still be rescued when saving fails (a full disk).
  if (id === editor.note.id) await flush();
  try {
    const note = id === editor.note.id ? editor.note : await loadNote(id);
    if (!(await saveNoteFile(noteFileName(note.title, t.untitled), t.noteFileType, toNoteFile(note)))) return;
    notDownloaded.delete(id);
    setStatus(IS_WEB ? t.downloaded : t.exported);
  } catch (error) {
    setStatus(t.couldNotDownload(errorText(error)), true);
  }
}

/** Opens a .notetake file as a new note. It gets new ids, so importing never replaces an existing note. */
function importNote() {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = `${NOTE_FILE_EXTENSION},application/json`;
  picker.addEventListener("change", async () => {
    const file = picker.files?.[0];
    if (!file) return;
    const request = ++lastRequest;
    if (!(await flush())) return;
    try {
      const source = fromNoteFile(await file.text());
      const note = copyNote(source, source.title);
      await saveNote(note, note.pages);
      remember(note);
      if (!(await replaceNote(request, note))) return;
      setStatus(t.imported(nameOf(note)));
    } catch (error) {
      setStatus(t.couldNotImport(errorText(error)), true);
    }
  });
  picker.click();
}

/** Converts notes saved by 0.1.x and 0.2.0. The old file is kept in the trash folder as a backup. */
async function convertOldNotes(): Promise<string[]> {
  const failed: string[] = [];
  for (const n of notes.filter(n => n.legacy)) {
    try {
      // Already converted, but the old file could not be moved away then. The converted note may have newer
      // edits, so never convert over it.
      const converted = notes.some(other => other.id === n.id && !other.legacy);
      if (converted) {
        notes = notes.filter(other => other !== n);
      } else {
        if (await noteExists(n.id)) throw new Error("the converted note can't be read");
        const note = upgradeOld(JSON.parse(await loadLegacy(n.id)));
        if (!note) throw new Error("unknown format");
        await saveNote(note, note.pages);
        n.legacy = false;
      }
    } catch {
      failed.push(nameOf(n));
      continue;
    }
    await retireLegacy(n.id).catch(() => {}); // Tried again the next time NoteTake starts.
  }
  return failed;
}

/* ---------- Toolbar ---------- */

const colorTarget = () => (settings.tool === "highlighter" ? "highlighter" : settings.tool === "text" ? "text" : "pen");
const currentColor = () => settings.colors[colorTarget()];

function updateControls() {
  get<HTMLButtonElement>("undo").disabled = !editor.canUndo;
  get<HTMLButtonElement>("redo").disabled = !editor.canRedo;
  get<HTMLSelectElement>("paper").value = editor.note.paper;
}
function updateCursor() {
  const page = document.querySelector(".page");
  const scale = page ? page.clientWidth / PAGE_WIDTH : 1;
  document.body.style.setProperty("--ink-cursor", inkCursor(settings, scale));
}
function setTool(tool: Tool) {
  settings.tool = tool;
  if (tool !== "text") editor.clearTextSelection();
  document.body.dataset.tool = tool;
  for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) {
    b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
  }
  updateColors();
}
/** Also restyles the text box being worked on, when the Text tool is in use. */
function setColor(color: string, mode: "apply" | "preview" = "apply") {
  const target = colorTarget();
  settings.colors[target] = color;
  if (target === "text") editor.styleText({ color }, mode);
  updateColors();
}
function updateColors() {
  const color = currentColor();
  let matched = false;
  for (const b of get("colors").querySelectorAll<HTMLElement>("[data-color]")) {
    const on = b.dataset.color === color;
    matched ||= on;
    b.setAttribute("aria-pressed", String(on));
  }
  const custom = get("custom-color");
  custom.style.setProperty("--current", color);
  custom.setAttribute("aria-pressed", String(!matched));
  custom.title = t.moreColorsNow(color);
  updateCursor();
}
function showReport({ input, pressure, speed }: PenReport) {
  // Pens report hundreds of times a second. Changing the page that often slows drawing down, so the
  // numbers are shown at most once per frame.
  shownReport.type = input || t.unknown;
  if (speed) {
    shownReport.rate = speed.pointsPerSecond.toFixed(0);
    shownReport.delay = `${speed.delayMs.toFixed(1)} ms`;
  } else {
    shownReport.pressure = pressure === null ? t.notAPen : pressure.toFixed(2);
  }
  if (reportFrame) return;
  reportFrame = requestAnimationFrame(() => {
    reportFrame = 0;
    for (const [key, id] of [["type", "m-type"], ["rate", "m-rate"], ["delay", "m-delay"], ["pressure", "m-pressure"]] as const) {
      const value = shownReport[key];
      const el = get(id);
      if (value !== undefined && el.textContent !== value) {
        el.removeAttribute("data-t");
        el.textContent = value;
      }
    }
  });
}
const shownReport: { type?: string; rate?: string; delay?: string; pressure?: string } = {};
let reportFrame = 0;

/** A slider and a number field that stay in step. Invalid numbers are put back when the field is left. */
function sizeControl(slider: HTMLInputElement | null, field: HTMLInputElement, range: { min: number; max: number },
  step: number, value: () => number, set: (v: number) => void) {
  const apply = (raw: number, from: HTMLInputElement) => {
    if (!Number.isFinite(raw)) return;
    const v = clamp(Math.round(raw / step) * step, range.min, range.max);
    set(v);
    if (slider && from !== slider) slider.value = String(v);
    if (from !== field) field.value = String(v);
    updateCursor();
  };
  slider?.addEventListener("input", () => apply(slider.valueAsNumber, slider));
  field.addEventListener("input", () => {
    if (field.validity.valid) apply(field.valueAsNumber, field);
  });
  field.addEventListener("change", () => { field.value = String(value()); });
}

const editor = new Editor(newNote(), {
  title: get<HTMLInputElement>("title"),
  pages: get("pages"),
  scrollRoot: get("workspace"),
  settings,
  onChange: noteChanged,
  onReport: showReport,
});

for (const [name, color] of Object.entries(PRESETS)) {
  const button = document.createElement("button");
  button.className = "swatch";
  button.dataset.color = color;
  button.dataset.preset = name;
  button.style.background = color;
  button.title = t[name as keyof typeof PRESETS];
  button.setAttribute("aria-label", button.title);
  button.addEventListener("click", () => setColor(color));
  button.addEventListener("pointerdown", e => e.preventDefault()); // Keeps the cursor in the text box.
  get("colors").insertBefore(button, get("custom-color"));
}
createColorPicker(get<HTMLButtonElement>("custom-color"), currentColor, color => setColor(color, "preview"), () => {
  if (editor.styleText({}, "end")) editor.focusSelectedText();
});
for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) {
  b.addEventListener("click", () => setTool(b.dataset.tool as Tool));
}
sizeControl(get("size"), get("size-number"), PEN_SIZES, 0.5, () => settings.size, v => { settings.size = v; });
sizeControl(null, get("text-size"), TEXT_SIZES, 1, () => settings.textSize, v => { settings.textSize = v; });
get("text-size").addEventListener("change", () => {
  if (settings.tool === "text") editor.styleText({ size: settings.textSize }, "apply");
});
get("text-size").addEventListener("keydown", e => {
  // Enter goes back to the text. The "change" event with the new size comes right after this one.
  if (e.key === "Enter" && settings.tool === "text") setTimeout(() => editor.focusSelectedText());
});
setTool("pen");
updateControls();
new ResizeObserver(updateCursor).observe(get("pages"));

get("paper").addEventListener("change", () => {
  const paper = get<HTMLSelectElement>("paper").value as Paper;
  if (PAPERS.includes(paper) && paper !== editor.note.paper) editor.setPaper(paper);
});
get("undo").addEventListener("click", () => editor.undo());
get("redo").addEventListener("click", () => editor.redo());
get("new-note").addEventListener("click", () => void createNote());
get("import-note").addEventListener("click", importNote);
if (IS_WEB) {
  // Browsers show their own "Leave site?" question. They don't allow custom text.
  addEventListener("beforeunload", e => {
    if (notDownloaded.size) e.preventDefault();
  });
}
get("about").addEventListener("click", () => get<HTMLDialogElement>("about-box").showModal());

const checkForUpdates = setupUpdates({
  automatic: !IS_WEB && !(await invoke<boolean>("test_mode").catch(() => false)),
  saveAll: flush,
  report: text => setStatus(text, true),
});
get("check-updates").addEventListener("click", async () => {
  const button = get<HTMLButtonElement>("check-updates");
  button.disabled = true;
  get("update-status").textContent = t.checking;
  get("update-status").textContent = await checkForUpdates();
  button.disabled = false;
});
void appVersion().then(version => { get("version").textContent = version; });

addEventListener("keydown", e => {
  // Text fields keep their own undo.
  if (!(e.ctrlKey || e.metaKey) || (e.target as Element).matches("textarea, input:not([type=range])")) return;
  const key = e.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  e.preventDefault();
  if (key === "z" && !e.shiftKey) editor.undo(); else editor.redo();
});

/* ---------- Start and close ---------- */

onWindowClose(async cancel => {
  if (await flush()) return;
  const close = await ask({
    title: t.closeUnsavedTitle,
    message: t.closeUnsavedMessage,
    confirm: t.closeAnyway,
    danger: true,
  });
  if (!close) cancel();
});

setupSettings();
setLocked(true); // Until a note is open, there is nothing to draw on.
try {
  await loadPrefs();
  const list = await listNotes();
  notes = list.notes;
  const failed = await convertOldNotes();
  await openFirst(lastRequest);
  renderList();
  if (IS_WEB) setStatus(t.webStatus); // Says from the start that nothing is kept.
  if (failed.length) setStatus(t.couldNotConvert(failed.join(", ")), true);
  else if (list.unreadable.length) setStatus(t.couldNotRead(list.unreadable.join(", ")), true);
} catch (error) {
  setStatus(t.couldNotOpenNotes(errorText(error)), true);
} finally {
  setLocked(false);
}
