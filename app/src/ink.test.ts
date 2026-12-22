import assert from "node:assert/strict";
import { test } from "node:test";
import { paperLines, touches } from "./ink.ts";
import { PAGE_HEIGHT, PAGE_WIDTH } from "./note.ts";

test("grid paper has 5 mm squares that fit the page evenly", () => {
  const mm = (units: number) => (units / PAGE_WIDTH) * 210;
  const { x, y } = paperLines("grid");
  for (const lines of [x, y]) {
    for (let i = 1; i < lines.length; i++) assert.ok(Math.abs(mm(lines[i] - lines[i - 1]) - 5) < 1e-9);
  }
  assert.ok(Math.abs(mm(x[0]) - 5) < 1e-9 && Math.abs(mm(PAGE_WIDTH - x.at(-1)!) - 5) < 1e-9);
  assert.ok(Math.abs(y[0] - (PAGE_HEIGHT - y.at(-1)!)) < 1e-9, "same gap at top and bottom");
});

test("a fast eraser does not jump over strokes", () => {
  const stroke = { id: "s", tool: "pen" as const, color: "#000000", size: 3, points: [[500, 100, 0.5], [500, 300, 0.5]] as [number, number, number][] };
  assert.equal(touches(stroke, [470, 200], [470, 200]), false);
  assert.equal(touches(stroke, [530, 200], [530, 200]), false);
  assert.equal(touches(stroke, [470, 200], [530, 200]), true);
  assert.equal(touches(stroke, [470, 400], [530, 400]), false);
});
