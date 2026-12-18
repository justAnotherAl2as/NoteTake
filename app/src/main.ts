// Connects the toolbar, the note list, the editor and saving.
import { invoke } from "@tauri-apps/api/core";
import { setupUpdates } from "./updates.ts";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createColorPicker } from "./color.ts";
import { inkCursor } from "./cursor.ts";
import { ask, askText } from "./dialog.ts";
import { Editor } from "./editor.ts";
import { menuPoint, showMenu } from "./menu.ts";
import { PAGE_WIDTH, PAPERS, PEN_SIZES, TEXT_SIZES, clamp, newNote, type Note, type Paper } from "./note.ts";
import { NewerFormatError, copyNote, upgradeOld } from "./noteFile.ts";
import type { PenReport, Settings, Tool } from "./page.ts";
import {
  listNotes, loadLegacy, loadMeta, loadNote, retireLegacy, saveMeta, saveNote, trashNote, type NoteSummary,
  noteExists,
} from "./storage.ts";

const PRESETS = { Black: "#1d2433", Blue: "#2257c4", Red: "#c62828", Green: "#2e7d32", Yellow: "#ffd400" };
const SAVE_DELAY_MS = 500;

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings: Settings = {
  tool: "pen",
  colors: { pen: PRESETS.Black, highlighter: "#ffe066", text: PRESETS.Black },
  size: 3,
  textSize: 20,
};
let notes: NoteSummary[] = [];
const errorText = (error: unknown) => `${error}`.replace(/^Error: /, "");

/* ---------- Saving ---------- */

let unsaved = false;
let saveTimer: number | undefined;
let saving: Promise<void> = Promise.resolve();

function setStatus(text: string, isError = false) {
  get("status").textContent = text;
  get("status").classList.toggle("error", isError);
}

function noteChanged() {
  unsaved = true;
  setStatus("Saving...");
  updateControls();
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
}

/** Saves now if needed. Returns false if the latest changes are not on disk. */
async function flush(): Promise<boolean> {
  clearTimeout(saveTimer);
  saving = saving.then(async () => {
    if (!unsaved) return;
    unsaved = false;
    const changes = editor.takeChanges();
    try {
      await saveNote(changes.note, changes.pages);
      editor.saved(changes);
      remember(changes.note);
      if (!unsaved) setStatus("Saved on this device");
    } catch (error) {
      editor.saveFailed(changes);
      unsaved = true;
      setStatus(`Not saved: ${errorText(error)}`, true);
    }
  });
  await saving;
  return !unsaved;
}

/* ---------- Note list ---------- */

function remember(note: Note) {
  const summary = { id: note.id, title: note.title, pinned: note.pinned, modified: Date.now(), legacy: false };
  notes = [summary, ...notes.filter(n => n.id !== note.id)];
  renderList();
}
const summary = (id: string) => notes.find(n => n.id === id);
const nameOf = (n: { title: string }) => n.title || "Untitled note";

function renderList() {
  const item = (n: NoteSummary) => {
    const row = document.createElement("div");
    row.className = "note-item";
    if (n.id === editor.note.id) row.setAttribute("aria-current", "true");
    const open = document.createElement("button");
    open.className = "open";
    open.textContent = nameOf(n);
    open.addEventListener("click", () => void openNote(n.id));
    const more = document.createElement("button");
    more.className = "more";
    more.textContent = "⋯";
    more.title = "More options";
    more.setAttribute("aria-label", `More options for ${nameOf(n)}`);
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
    ...(pinned.length ? [heading("Pinned"), ...pinned.map(item)] : []),
    ...(pinned.length && others.length ? [heading("Notes")] : []),
    ...others.map(item),
  );
}

function noteMenu(id: string, anchor: Element, e?: MouseEvent) {
  const n = summary(id);
  if (!n) return;
  void showMenu([
    { text: n.pinned ? "Unpin" : "Pin to top", action: () => void setPinned(id, !n.pinned) },
    { text: "Rename…", action: () => void renameNote(id) },
    { text: "Duplicate", action: () => void duplicateNote(id) },
    "separator",
    { text: "Delete…", action: () => void deleteNote(id) },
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
    }
    notes = notes.map(n => (n.id === id ? { ...n, ...patch } : n));
    renderList();
  } catch (error) {
    setStatus(`Could not change the note: ${errorText(error)}`, true);
  }
}
const setPinned = (id: string, pinned: boolean) => changeNote(id, { pinned });

async function renameNote(id: string) {
  const n = summary(id);
  if (!n) return;
  const title = await askText({ title: "Rename note", label: "Name", value: n.title, confirm: "Rename" });
  if (title !== null) await changeNote(id, { title });
}

async function duplicateNote(id: string) {
  if (!(await flush())) return;
  try {
    const source = id === editor.note.id ? editor.note : await loadNote(id);
    const copy = copyNote(source, `${nameOf(source)} (copy)`);
    await saveNote(copy, copy.pages);
    show(copy, true);
    remember(copy);
    setStatus("Copy made");
  } catch (error) {
    setStatus(`Could not copy the note: ${errorText(error)}`, true);
  }
}

async function deleteNote(id: string) {
  const n = id === editor.note.id ? editor.note : summary(id);
  if (!n) return;
  const confirmed = await ask({
    title: `Delete "${nameOf(n)}"?`,
    message: "The note moves to NoteTake's trash folder.",
    confirm: "Delete",
    danger: true,
  });
  if (!confirmed || !(await flush())) return;
  const isOpen = id === editor.note.id;
  try {
    if (summary(id)) await trashNote(id);
    notes = notes.filter(other => other.id !== id);
    if (isOpen) await openFirst();
    renderList();
    setStatus("Note deleted");
  } catch (error) {
    // Never leave a deleted note on screen, because the next edit would save it again.
    if (isOpen && !summary(id)) show(newNote(), false);
    setStatus(errorText(error), true);
  }
}

/* ---------- Opening notes ---------- */

function show(note: Note, saved: boolean) {
  editor.show(note, saved);
  renderList();
  updateControls();
  updateCursor();
}
async function openNote(id: string) {
  if (id === editor.note.id || !(await flush())) return;
  try {
    show(await loadNote(id), true);
    setStatus("Saved on this device");
  } catch (error) {
    setStatus(error instanceof NewerFormatError ? error.message : `Could not open the note: ${errorText(error)}`, true);
  }
}
/** Opens the first pinned note, else the newest. Notes that can't be opened are skipped. */
async function openFirst() {
  const candidates = [...notes.filter(n => n.pinned), ...notes.filter(n => !n.pinned)].filter(n => !n.legacy);
  for (const n of candidates) {
    try {
      show(await loadNote(n.id), true);
      return;
    } catch {
      // Try the next one. The note stays in the list, and opening it shows why it failed.
    }
  }
  show(newNote(), false);
}
async function createNote() {
  if (!(await flush())) return;
  show(newNote(), false);
  setStatus("New note, saved once you change it");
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
  custom.title = `More colors (now ${color})`;
  updateCursor();
}
function showReport({ input, pressure, speed }: PenReport) {
  get("m-type").textContent = input || "unknown";
  if (speed) {
    get("m-rate").textContent = speed.pointsPerSecond.toFixed(0);
    get("m-delay").textContent = `${speed.delayMs.toFixed(1)} ms`;
  } else {
    get("m-pressure").textContent = pressure === null ? "not a pen" : pressure.toFixed(2);
  }
}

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
  button.style.background = color;
  button.title = name;
  button.setAttribute("aria-label", name);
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
  if (settings.tool === "text" && editor.styleText({ size: settings.textSize }, "apply")) editor.focusSelectedText();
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
get("delete-note").addEventListener("click", () => void deleteNote(editor.note.id));
get("about").addEventListener("click", () => get<HTMLDialogElement>("about-box").showModal());

const checkForUpdates = setupUpdates({
  automatic: !(await invoke<boolean>("test_mode").catch(() => false)),
  async saveAll() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return flush();
  },
});
get("check-updates").addEventListener("click", async () => {
  const button = get<HTMLButtonElement>("check-updates");
  button.disabled = true;
  get("update-status").textContent = "Checking…";
  get("update-status").textContent = await checkForUpdates();
  button.disabled = false;
});
void getVersion().then(version => { get("version").textContent = version; });

addEventListener("keydown", e => {
  // Text fields keep their own undo.
  if (!e.ctrlKey || (e.target as Element).matches("textarea, input:not([type=range])")) return;
  const key = e.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  e.preventDefault();
  if (key === "z" && !e.shiftKey) editor.undo(); else editor.redo();
});

/* ---------- Start and close ---------- */

void getCurrentWindow().onCloseRequested(async event => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (await flush()) return;
  const close = await ask({
    title: "Close without saving?",
    message: "The latest changes could not be saved.",
    confirm: "Close anyway",
    danger: true,
  });
  if (!close) event.preventDefault();
});

try {
  const list = await listNotes();
  notes = list.notes;
  const failed = await convertOldNotes();
  if (!unsaved) await openFirst();
  renderList();
  if (failed.length) setStatus(`Could not convert: ${failed.join(", ")}`, true);
  else if (list.unreadable.length) setStatus(`Could not read: ${list.unreadable.join(", ")}`, true);
} catch (error) {
  setStatus(`Could not open your notes: ${errorText(error)}`, true);
}
