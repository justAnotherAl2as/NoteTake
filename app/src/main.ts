// Connects the toolbar, the note list, the editor and saving.
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { PenReport, PenSettings } from "./drawing.ts";
import { Editor } from "./editor.ts";
import { newNote, type Note } from "./note.ts";
import { listNotes, loadNote, saveNote, trashNote, type NoteSummary } from "./storage.ts";

const COLORS = { Black: "#1d2433", Blue: "#2257c4", Red: "#c62828", Green: "#2e7d32" };
const SAVE_DELAY_MS = 500;

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings: PenSettings = { tool: "pen", color: COLORS.Black, size: 3 };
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
  updateButtons();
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
  updateButtons();
}
async function openNote(id: string) {
  if (id === editor.note.id || !(await flush())) return;
  try {
    show(await loadNote(id));
    setStatus("Saved on this device");
  } catch (error) {
    setStatus(`Could not open the note: ${error}`, true);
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

function updateButtons() {
  get<HTMLButtonElement>("undo").disabled = !editor.canUndo;
  get<HTMLButtonElement>("redo").disabled = !editor.canRedo;
}
function setTool(tool: PenSettings["tool"]) {
  settings.tool = tool;
  get("pen").setAttribute("aria-pressed", String(tool === "pen"));
  get("eraser").setAttribute("aria-pressed", String(tool === "eraser"));
}
function setColor(color: string) {
  settings.color = color;
  for (const b of get("colors").children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.color === color));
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
  blocks: get("blocks"),
  settings,
  onChange: noteChanged,
  onReport: showReport,
});

for (const [name, color] of Object.entries(COLORS)) {
  const button = document.createElement("button");
  button.className = "color";
  button.dataset.color = color;
  button.style.background = color;
  button.title = name;
  button.setAttribute("aria-label", name);
  button.addEventListener("click", () => { setColor(color); setTool("pen"); });
  get("colors").append(button);
}
setColor(settings.color);
updateButtons();

get("pen").addEventListener("click", () => setTool("pen"));
get("eraser").addEventListener("click", () => setTool("eraser"));
get("size").addEventListener("input", () => { settings.size = get<HTMLInputElement>("size").valueAsNumber; });
get("undo").addEventListener("click", () => editor.undo());
get("redo").addEventListener("click", () => editor.redo());
get("add-drawing").addEventListener("click", () => editor.addDrawing());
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
  if (!(await flush()) && !confirm("The latest changes could not be saved. Close anyway?")) event.preventDefault();
});

try {
  const list = await listNotes();
  notes = list.notes;
  if (notes.length && !unsaved) show(await loadNote(notes[0].id));
  else renderList();
  if (list.unreadable.length) setStatus(`Could not read: ${list.unreadable.join(", ")}`, true);
} catch (error) {
  setStatus(`Could not open your notes: ${error}`, true);
}
