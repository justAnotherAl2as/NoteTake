// Every released note format must keep opening correctly. See docs/FORMAT.md.
// The sample notes in tests/fixtures are never edited; new formats add new samples.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { NewerFormatError, fromStored, toMeta, toStoredPage, upgradeOld } from "./noteFile.ts";

const fixtures = new URL("../tests/fixtures/", import.meta.url);
const read = (path: string) => fs.readFileSync(new URL(path, fixtures), "utf8");
const FORMAT_3 = "format-3/0a0a0a0a-1111-4222-8333-444444444444/";
const FORMAT_3_SPANS = "format-3/0a0a0a0a-2222-4222-8333-444444444444/";

function loadFormat3(folder = FORMAT_3) {
  const metaText = read(`${folder}note.json`);
  const meta = JSON.parse(metaText);
  const pageTexts: string[] = meta.pages.map((id: string) => read(`${folder}pages/${id}.json`));
  return { metaText, meta, pageTexts, note: fromStored(meta, pageTexts.map(p => JSON.parse(p))) };
}

test("format 3 sample (0.2.1) opens", () => {
  const { note } = loadFormat3();
  assert.equal(note.title, "Biology");
  assert.equal(note.paper, "grid");
  assert.equal(note.pinned, true);
  assert.equal(note.pages.length, 2);
  assert.deepEqual(note.pages[0].strokes[0].points, [[100, 300, 0.5], [300, 320, 0.6], [500, 300, 0.7]]);
  assert.equal(note.pages[0].texts[0].text, "Written in 0.2.0");
});

test("format 3 sample is saved back byte for byte", () => {
  const { metaText, note, pageTexts } = loadFormat3();
  assert.equal(JSON.stringify(toMeta(note)), metaText);
  assert.deepEqual(note.pages.map(p => JSON.stringify(toStoredPage(p))), pageTexts);
});

test("format 3 sample with colored text (0.2.4) opens and saves back byte for byte", () => {
  const { metaText, note, pageTexts } = loadFormat3(FORMAT_3_SPANS);
  assert.deepEqual(note.pages[0].texts[0].spans, [
    { from: 0, to: 7, color: "#123456" }, { from: 8, to: 11, color: "#c62828" }, { from: 17, to: 21, color: "#2257c4" },
  ]);
  assert.equal(JSON.stringify(toMeta(note)), metaText);
  assert.deepEqual(note.pages.map(p => JSON.stringify(toStoredPage(p))), pageTexts);
});

test("broken spans make the note count as damaged", () => {
  const { meta, pageTexts } = loadFormat3(FORMAT_3_SPANS);
  for (const bad of [[{ from: 3, to: 3, color: "#000000" }], [{ from: 0, to: 2, color: "red" }], "x"]) {
    const pages = pageTexts.map(p => JSON.parse(p));
    pages[0].texts[0].spans = bad;
    assert.throws(() => fromStored(meta, pages), /damaged/);
  }
});

test("format 2 sample (0.2.0) converts", () => {
  const note = upgradeOld(JSON.parse(read("format-2/0c0c0c0c-1111-4222-8333-444444444444.json")));
  assert.ok(note);
  assert.equal(note.format, 3);
  assert.equal(note.title, "Made in 0.2.0");
  assert.equal(note.pinned, false);
  assert.deepEqual(note.pages.map(p => p.strokes.map(s => s.tool)), [["pen", "highlighter"], []]);
  assert.equal(note.pages[0].texts[0].text, "Written in 0.2.0");
});

test("format 1 sample (0.1.x) converts onto pages", () => {
  const note = upgradeOld(JSON.parse(read("format-1/0f0f0f0f-1111-4222-8333-444444444444.json")));
  assert.ok(note);
  assert.equal(note.title, "Made in 0.1.x");
  assert.equal(note.paper, "lined");
  assert.equal(note.pages.length, 2);
  const [first, second] = note.pages;
  assert.deepEqual(first.texts.map(t => [t.text, t.y]), [["Photosynthesis\nhappens in the leaves", 60]]);
  assert.deepEqual(first.strokes.map(s => s.id), ["s1", "s2"]);
  assert.deepEqual(first.strokes[0].points[0], [50, 80 + 134, 0.5]); // Below the two lines of text.
  assert.deepEqual(second.strokes.map(s => s.id), ["s3"]);
  assert.deepEqual(second.strokes[0].points[0], [100, 1500 + 604 - 1414, 0.5]);
  assert.deepEqual(second.texts.map(t => [t.text, t.y]), [["Last line", 2274 - 1414]]);
});

test("notes from a newer format are refused, not changed", () => {
  const { meta, pageTexts } = loadFormat3();
  assert.throws(() => fromStored({ ...meta, format: 4 }, pageTexts.map(p => JSON.parse(p))), NewerFormatError);
  assert.equal(upgradeOld({ ...meta, format: 4 }), null);
});

test("fields from newer versions are kept when saving", () => {
  const { meta, pageTexts } = loadFormat3();
  const pages = pageTexts.map(p => JSON.parse(p));
  pages[0].futurePage = { layer: 2 };
  pages[0].strokes[0].futureStroke = "smooth";
  pages[0].texts[0].futureText = true;
  const note = fromStored({ ...meta, futureNote: [1, 2] }, pages);
  const savedMeta = toMeta(note);
  const savedPage = toStoredPage(note.pages[0]);
  assert.deepEqual(savedMeta.futureNote, [1, 2]);
  assert.deepEqual(savedPage.futurePage, { layer: 2 });
  assert.equal((savedPage.strokes[0] as unknown as { futureStroke: string }).futureStroke, "smooth");
  assert.equal((savedPage.texts[0] as unknown as { futureText: boolean }).futureText, true);
});
