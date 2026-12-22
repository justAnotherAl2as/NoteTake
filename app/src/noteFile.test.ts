import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { copyNote, DamagedNoteError, NewerFormatError, NotANoteFileError, fromNoteFile, fromStored, noteFileName, toNoteFile } from "./noteFile.ts";

const fixture = new URL("../tests/fixtures/format-3/0a0a0a0a-1111-4222-8333-444444444444/", import.meta.url);
const meta = JSON.parse(fs.readFileSync(new URL("note.json", fixture), "utf8"));
const pages = meta.pages.map((id: string) => JSON.parse(fs.readFileSync(new URL(`pages/${id}.json`, fixture), "utf8")));

test("a note survives being downloaded and opened again", () => {
  const note = fromStored(meta, pages);
  assert.deepEqual(fromNoteFile(toNoteFile(note)), note);
});

test("fields from newer versions are kept in note files", () => {
  const note = fromStored({ ...meta, futureField: 1 }, pages);
  assert.equal((fromNoteFile(toNoteFile(note)) as unknown as { futureField: number }).futureField, 1);
});

test("other files are refused with a clear reason", () => {
  for (const text of ["", "hello", "[]", "null", JSON.stringify({ note: meta, pages })]) {
    assert.throws(() => fromNoteFile(text), NotANoteFileError, text);
  }
  assert.throws(() => fromNoteFile(JSON.stringify({ type: "notetake-note", note: meta })), DamagedNoteError);
  assert.throws(() => fromNoteFile(JSON.stringify({ type: "notetake-note", note: meta, pages: [] })), DamagedNoteError);
  assert.throws(() => fromNoteFile(JSON.stringify({ type: "notetake-note", note: { ...meta, format: 4 }, pages })), NewerFormatError);
});

test("download names are safe file names", () => {
  assert.equal(noteFileName('Bio: cells / "part 2"?', "Note"), "Bio cells part 2.notetake");
  assert.equal(noteFileName("   ", "Untitled note"), "Untitled note.notetake");
  assert.equal(noteFileName("ends with dots...", "x"), "ends with dots.notetake");
  assert.equal(noteFileName("...", "Note"), "Note.notetake");
  assert.equal(noteFileName("a".repeat(79) + "😀b", "x"), "a".repeat(79) + "😀.notetake");
  assert.equal(noteFileName("CON", "x"), "_CON.notetake");
  assert.equal(noteFileName("Concept", "x"), "Concept.notetake");
});

test("copies get new ids everywhere and keep everything else", () => {
  const note = fromStored(meta, pages);
  const copy = copyNote(note, note.title);
  const ids = (n: typeof note) => [n.id, ...n.pages.flatMap(p => [p.id, ...p.strokes.map(s => s.id), ...p.texts.map(t => t.id)])];
  assert.equal(ids(note).some(id => ids(copy).includes(id)), false);
  assert.deepEqual(copy.pages.map(p => p.strokes.map(s => s.points)), note.pages.map(p => p.strokes.map(s => s.points)));
});

test("empty text boxes are not saved", () => {
  const note = fromStored(meta, pages);
  const page = note.pages[0];
  const count = page.texts.length;
  page.texts.push({ id: "empty", x: 0, y: 0, width: 100, text: " \n", color: "#000000", size: 20 });
  assert.equal(fromNoteFile(toNoteFile(note)).pages[0].texts.length, count);
});
