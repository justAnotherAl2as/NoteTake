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
  assert.ok(touches(stroke, [50, 5], [50, 5]));
  assert.equal(touches(stroke, [50, 40], [50, 40]), false);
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

test("pages are stored with compact points and read back the same", async () => {
  const { decodePoints, encodePoints, fromStored, toMeta, toStoredPage } = await import("./noteFile.ts");
  const note = newNote();
  const stroke = newStroke("pen", "#000000", 3);
  for (let i = 0; i < 200; i++) stroke.points.push([+(100 + i * 1.3).toFixed(1), +(200 + Math.sin(i / 9) * 40).toFixed(1), +(0.3 + (i % 50) / 100).toFixed(2)]);
  note.pages[0].strokes.push(stroke);
  note.pages[0].texts.push({ ...newTextBox(50, 60, "#112233", 18), text: "Hi" });
  const meta = JSON.parse(JSON.stringify(toMeta(note)));
  const page = JSON.parse(JSON.stringify(toStoredPage(note.pages[0])));
  assert.deepEqual(fromStored(meta, [page]), note);
  assert.deepEqual(decodePoints(encodePoints(stroke.points)), stroke.points);
  const compact = JSON.stringify(encodePoints(stroke.points)).length;
  const plain = JSON.stringify(stroke.points).length;
  assert.ok(compact * 2 < plain, `compact ${compact} bytes vs plain ${plain} bytes`);
});

test("damaged page files are rejected", async () => {
  const { fromStored, toMeta, toStoredPage } = await import("./noteFile.ts");
  const note = newNote();
  const meta = toMeta(note);
  const page = toStoredPage(note.pages[0]);
  assert.throws(() => fromStored(meta, []));
  assert.throws(() => fromStored({ ...meta, format: 2 }, [page]));
  assert.throws(() => fromStored(meta, [{ ...page, id: "other" }]));
  assert.throws(() => fromStored(meta, [{ ...page, strokes: [{ id: "s", tool: "pen", color: "#000000", size: 3, points: [1, 2] }] }]));
});

test("0.2.0 notes are converted, anything else is not", async () => {
  const { upgradeFromV2 } = await import("./noteFile.ts");
  const stroke = { id: "s", tool: "pen", color: "#000000", size: 3, points: [[10.123, 20, 0.5555]] };
  const old = { format: 2, id: "n", title: "Old", paper: "grid", pages: [{ id: "p", strokes: [stroke], texts: [] }] };
  const note = upgradeFromV2(old);
  assert.equal(note?.format, 3);
  assert.equal(note?.pinned, false);
  assert.deepEqual(note?.pages[0].strokes[0].points, [[10.1, 20, 0.56]]);
  assert.equal(upgradeFromV2({ format: 1, id: "n", title: "", blocks: [] }), null);
  assert.equal(upgradeFromV2({ ...old, paper: "dots" }), null);
});

test("copies get new ids and keep the content", async () => {
  const { copyNote } = await import("./noteFile.ts");
  const note = newNote();
  note.pinned = true;
  const copy = copyNote(note, "Copy");
  assert.notEqual(copy.id, note.id);
  assert.notEqual(copy.pages[0].id, note.pages[0].id);
  assert.equal(copy.pinned, false);
  assert.equal(copy.title, "Copy");
  assert.ok(isNote(copy));
});
