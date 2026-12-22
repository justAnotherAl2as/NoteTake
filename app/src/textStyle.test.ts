import assert from "node:assert/strict";
import { test } from "node:test";
import { edit, recolor, runs } from "./textStyle.ts";

const BLACK = "#000000", RED = "#ff0000", GREEN = "#00aa00";

test("coloring part of a text", () => {
  const box = { text: "hello world", color: BLACK };
  const spans = recolor(box, 6, 11, RED);
  assert.deepEqual(spans, [{ from: 6, to: 11, color: RED }]);
  assert.deepEqual(runs({ ...box, spans }), [{ text: "hello ", color: BLACK }, { text: "world", color: RED }]);
  assert.equal(recolor({ ...box, spans }, 0, 11, BLACK), undefined, "back to one color means no spans");
});

test("typing takes the color before it, or the chosen color", () => {
  const box = { text: "ab", color: BLACK, spans: [{ from: 1, to: 2, color: RED }] };
  assert.deepEqual(edit(box, "abc", null), [{ from: 1, to: 3, color: RED }]);
  assert.deepEqual(edit(box, "abc", GREEN), [{ from: 1, to: 2, color: RED }, { from: 2, to: 3, color: GREEN }]);
  assert.deepEqual(edit(box, "xab", null, 1), [{ from: 2, to: 3, color: RED }], "at the start it takes the first letter's color");
});

test("deleting and replacing keep the other colors in place", () => {
  const box = { text: "one two", color: BLACK, spans: [{ from: 4, to: 7, color: RED }] };
  assert.deepEqual(edit(box, "o two", null, 1), [{ from: 2, to: 5, color: RED }]);
  assert.deepEqual(edit(box, "one TWO!", null), [{ from: 4, to: 8, color: RED }]);
  assert.equal(edit(box, "one ", null), undefined);
});

test("the cursor decides where a repeated letter was typed", () => {
  const box = { text: "aa", color: BLACK, spans: [{ from: 0, to: 1, color: RED }] };
  assert.deepEqual(edit(box, "aaa", GREEN, 2), [{ from: 0, to: 1, color: RED }, { from: 1, to: 2, color: GREEN }]);
});

test("span fields from newer versions stay with their letters", () => {
  const bold = { from: 4, to: 7, color: BLACK, bold: true };
  const box = { text: "one two", color: BLACK, spans: [bold] };
  assert.deepEqual(edit(box, "one, two", null, 4), [{ ...bold, from: 5, to: 8 }]);
  assert.deepEqual(edit(box, "one twos", null), [{ ...bold, to: 8 }]);
  assert.deepEqual(recolor(box, 0, 7, RED), [{ from: 0, to: 4, color: RED }, { ...bold, color: RED }]);
});

test("spans past the end of the text are ignored", () => {
  // An older NoteTake keeps spans but doesn't move them when the text changes.
  assert.deepEqual(runs({ text: "hi", color: BLACK, spans: [{ from: 1, to: 9, color: RED }] }),
    [{ text: "h", color: BLACK }, { text: "i", color: RED }]);
});
