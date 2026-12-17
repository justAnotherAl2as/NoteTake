// Connects the toolbar, the note list, the editor and saving.
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createColorPicker } from "./color.ts";
import { Editor } from "./editor.ts";
import { PAPERS, newNote, type Note, type Paper } from "./note.ts";
import type { PenReport, Settings, Tool } from "./page.ts";
import { listNotes, loadNote, saveNote, trashNote, type NoteSummary } from "./storage.ts";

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
    const note = editor.note;
    try {
      await saveNote(note);
      notes = [{ id: note.id, title: note.title, modified: Date.now() }, ...notes.filter(n => n.id !== note.id)];
      renderList();
      if (!unsaved) setStatus("Saved on this device");
    } catch (error) {
      unsaved = true;
      setStatus(`Not saved: ${error}`, true);
    }
  });
  await saving;
  return !unsaved;
}

/* ---------- Notes ---------- */

function renderList() {
  get("notes").replaceChildren(...notes.map(n => {
    const button = document.createElement("button");
    button.textContent = n.title || "Untitled note";
    if (n.id === editor.note.id) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => void openNote(n.id));
    return button;
  }));
}
function show(note: Note) {
  editor.show(note);
  renderList();
  updateControls();
}
async function openNote(id: string) {
  if (id === editor.note.id || !(await flush())) return;
  try {
    show(await loadNote(id));
    setStatus("Saved on this device");
  } catch (error) {
    setStatus(`${error}`.replace(/^Error: /, ""), true);
  }
}
async function createNote() {
  if (!(await flush())) return;
  show(newNote());
  setStatus("New note, saved once you change it");
}
async function deleteNote() {
  const { id, title } = editor.note;
  if (!confirm(`Delete "${title || "Untitled note"}"? The file moves to NoteTake's trash folder.`)) return;
  if (!(await flush())) return;
  try {
    if (notes.some(n => n.id === id)) await trashNote(id);
    notes = notes.filter(n => n.id !== id);
    show(notes.length ? await loadNote(notes[0].id) : newNote());
    setStatus("Note deleted");
  } catch (error) {
    // Never leave a deleted note on screen, because the next edit would save it again.
    if (!notes.some(n => n.id === id)) show(newNote());
    setStatus(`${error}`, true);
  }
}

/* ---------- Toolbar ---------- */

const colorTarget = () => (settings.tool === "highlighter" ? "highlighter" : settings.tool === "text" ? "text" : "pen");
const currentColor = () => settings.colors[colorTarget()];

function updateControls() {
  get<HTMLButtonElement>("undo").disabled = !editor.canUndo;
  get<HTMLButtonElement>("redo").disabled = !editor.canRedo;
  get<HTMLSelectElement>("paper").value = editor.note.paper;
}
function setTool(tool: Tool) {
  settings.tool = tool;
  document.body.dataset.tool = tool;
  for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) {
    b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
  }
  updateColors();
}
function setColor(color: string) {
  settings.colors[colorTarget()] = color;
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
  get("colors").insertBefore(button, get("custom-color"));
}
createColorPicker(get<HTMLButtonElement>("custom-color"), currentColor, setColor);
for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) {
  b.addEventListener("click", () => setTool(b.dataset.tool as Tool));
}
setTool("pen");
updateControls();

get("size").addEventListener("input", () => { settings.size = get<HTMLInputElement>("size").valueAsNumber; });
get("text-size").addEventListener("change", () => { settings.textSize = Number(get<HTMLSelectElement>("text-size").value); });
get("paper").addEventListener("change", () => {
  const paper = get<HTMLSelectElement>("paper").value as Paper;
  if (PAPERS.includes(paper) && paper !== editor.note.paper) editor.setPaper(paper);
});
get("undo").addEventListener("click", () => editor.undo());
get("redo").addEventListener("click", () => editor.redo());
get("new-note").addEventListener("click", () => void createNote());
get("delete-note").addEventListener("click", () => void deleteNote());
get("about").addEventListener("click", () => get<HTMLDialogElement>("about-box").showModal());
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
  if (!(await flush()) && !confirm("The latest changes could not be saved. Close anyway?")) event.preventDefault();
});

try {
  const list = await listNotes();
  notes = list.notes;
  if (notes.length && !unsaved) {
    try {
      show(await loadNote(notes[0].id));
    } catch (error) {
      renderList();
      setStatus(`${error}`.replace(/^Error: /, ""), true);
    }
  } else {
    renderList();
  }
  if (list.unreadable.length) setStatus(`Could not read: ${list.unreadable.join(", ")}`, true);
} catch (error) {
  setStatus(`Could not open your notes: ${error}`, true);
}
