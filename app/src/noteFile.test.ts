import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { DamagedNoteError, NewerFormatError, NotANoteFileError, fromNoteFile, fromStored, noteFileName, toNoteFile } from "./noteFile.ts";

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
});
