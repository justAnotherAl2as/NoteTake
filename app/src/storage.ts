// Note files on this device. The Rust side (src-tauri/src/notes.rs) does the reading and writing.
import { invoke } from "@tauri-apps/api/core";
import { isNote, type Note } from "./note.ts";

export interface NoteSummary {
  id: string;
  title: string;
  modified: number;
}
export interface NoteList {
  notes: NoteSummary[]; // Newest first.
  unreadable: string[]; // Names of files that could not be read.
}

export const listNotes = () => invoke<NoteList>("list_notes");
export const trashNote = (id: string) => invoke<void>("trash_note", { id });
export const saveNote = (note: Note) => invoke<void>("save_note", { id: note.id, content: JSON.stringify(note) });

export async function loadNote(id: string): Promise<Note> {
  const note: unknown = JSON.parse(await invoke<string>("load_note", { id }));
  if (!isNote(note) || note.id !== id) throw new Error("The note file is damaged.");
  return note;
}
