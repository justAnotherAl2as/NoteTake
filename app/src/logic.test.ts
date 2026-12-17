import assert from "node:assert/strict";
import { test } from "node:test";
import { History } from "./history.ts";
import { touches } from "./ink.ts";
import { isNote, newNote, newStroke } from "./note.ts";

test("a new note survives being saved and loaded", () => {
  const note = newNote();
  const loaded: unknown = JSON.parse(JSON.stringify(note));
  assert.ok(isNote(loaded));
  assert.deepEqual(loaded, note);
});

test("damaged notes are rejected", () => {
  const stroke = { ...newStroke("#000", 3), points: [[1, 2]] };
  const drawing = { id: "d", type: "drawing", height: 450, strokes: [stroke] };
  for (const bad of [null, {}, { ...newNote(), format: 2 }, { ...newNote(), blocks: [drawing] }]) {
    assert.equal(isNote(bad), false);
  }
});

test("the eraser hits a stroke between its points, but not far away", () => {
  const stroke = newStroke("#000", 2);
  stroke.points.push([0, 0, 0.5], [100, 0, 0.5]);
  assert.ok(touches(stroke, 50, 5));
  assert.equal(touches(stroke, 50, 40), false);
});

test("undo and redo, and a new change clears redo", () => {
  let value = 0;
  const history = new History();
  const set = (before: number, after: number) =>
    history.run({ undo: () => { value = before; }, redo: () => { value = after; } });
  set(0, 1);
  set(1, 2);
  history.undo();
  assert.equal(value, 1);
  history.redo();
  assert.equal(value, 2);
  history.undo();
  set(1, 5);
  assert.equal(history.canRedo, false);
  assert.equal(value, 5);
});
