// Note files. In the Windows app the Rust side (src-tauri/src/notes.rs) reads and writes them; the web editor
// keeps them in memory only (platform.web.ts).
import { invoke } from "./platform.ts";
import type { Note, Page } from "./note.ts";
import { DamagedNoteError, FORMAT, NewerFormatError, fromStored, isNewer, toMeta, toStoredPage, type StoredMeta } from "./noteFile.ts";

export interface NoteSummary {
  id: string;
  title: string;
  pinned: boolean;
  modified: number;
  /** Saved by version 0.2.0 or earlier, in the old single-file format. */
  legacy: boolean;
}
export interface NoteList {
  notes: NoteSummary[]; // Newest first.
  unreadable: string[]; // Names of notes that could not be read.
}

export const listNotes = () => invoke<NoteList>("list_notes");
export const trashNote = (id: string) => invoke<void>("trash_note", { id });
export const loadLegacy = (id: string) => invoke<string>("load_legacy", { id });
export const retireLegacy = (id: string) => invoke<void>("retire_legacy", { id });

/**
 * Saves the note file and the given pages. Not async on purpose: everything is turned into text before
 * this returns, so edits made while the save is running belong to the next save.
 */
export function saveNote(note: Note, pages: Page[]): Promise<void> {
  const meta = JSON.stringify(toMeta(note));
  const files = pages.map(p => ({ id: p.id, content: JSON.stringify(toStoredPage(p)) }));
  return invoke<void>("save_note", { id: note.id, meta, pages: files });
}

export async function loadNote(id: string): Promise<Note> {
  const files = await invoke<{ meta: string; pages: string[] }>("load_note", { id });
  const note = fromStored(JSON.parse(files.meta), files.pages.map(p => JSON.parse(p)));
  if (note.id !== id) throw new DamagedNoteError();
  return note;
}

/** The note file alone. Throws for notes this version must not change. */
export async function loadMeta(id: string): Promise<StoredMeta> {
  const meta = JSON.parse(await invoke<string>("load_meta", { id }));
  if (isNewer(meta)) throw new NewerFormatError();
  if (meta?.format !== FORMAT || meta.id !== id) throw new DamagedNoteError();
  return meta;
}

/** Changes only the note file, for notes that are not open. */
export function saveMeta(meta: StoredMeta): Promise<void> {
  return invoke<void>("save_note", { id: meta.id, meta: JSON.stringify(meta), pages: [] });
}

/** Whether a converted or normal note with this id is on disk, readable or not. */
export const noteExists = (id: string) => invoke<boolean>("note_exists", { id });
