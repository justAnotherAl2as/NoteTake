import assert from "node:assert/strict";
import { test } from "node:test";
import { hsvToHex, hsvToRgb, parseHex, rgbToHex, rgbToHsv, type Rgb } from "./colorMath.ts";
import { History } from "./history.ts";
import { touches } from "./ink.ts";
import { PAGE_WIDTH, isNote, newNote, newStroke, newTextBox } from "./note.ts";

test("a new note survives being saved and loaded", () => {
  const note = newNote();
  note.pages[0].texts.push({ ...newTextBox(100, 100, "#112233", 18), text: "Hello" });
  const stroke = newStroke("highlighter", "#ffd400", 3);
  stroke.points.push([1, 2, 0.5]);
  note.pages[0].strokes.push(stroke);
  const loaded: unknown = JSON.parse(JSON.stringify(note));
  assert.ok(isNote(loaded));
  assert.deepEqual(loaded, note);
});

test("damaged or unsafe notes are rejected", () => {
  const withText = (patch: object) => {
    const note = newNote();
    note.pages[0].texts.push({ ...newTextBox(0, 0, "#000000", 18), ...patch });
    return note;
  };
  const oldFormat = { format: 1, id: "x", title: "", blocks: [] };
  for (const bad of [null, {}, oldFormat, { ...newNote(), pages: [] }, { ...newNote(), paper: "dots" },
    withText({ color: "red; background: url(x)" }), withText({ x: -5 }), withText({ size: Infinity })]) {
    assert.equal(isNote(bad), false);
  }
});

test("text boxes always fit on the page", () => {
  for (const x of [0, 500, 990, 5000]) {
    const box = newTextBox(x, 50, "#000000", 18);
    assert.ok(box.x >= 0 && box.x + box.width <= PAGE_WIDTH && box.width >= 160, JSON.stringify(box));
  }
});

test("the eraser hits a stroke between its points, but not far away", () => {
  const stroke = newStroke("pen", "#000000", 2);
  stroke.points.push([0, 0, 0.5], [100, 0, 0.5]);
  assert.ok(touches(stroke, 50, 5));
  assert.equal(touches(stroke, 50, 40), false);
});

test("colors convert both ways", () => {
  const samples: Rgb[] = [[0, 0, 0], [255, 255, 255], [255, 0, 0], [18, 171, 52], [34, 87, 196], [128, 128, 0]];
  for (const rgb of samples) assert.deepEqual(hsvToRgb(rgbToHsv(rgb)), rgb);
  assert.equal(hsvToHex({ h: 120, s: 1, v: 1 }), "#00ff00");
  assert.equal(rgbToHex([18, 171, 52]), "#12ab34");
  assert.deepEqual(parseHex("#FA0"), [255, 170, 0]);
  assert.deepEqual(parseHex(" 12ab34 "), [18, 171, 52]);
  for (const bad of ["", "#12345", "red", "#12ab3g"]) assert.equal(parseHex(bad), null);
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
