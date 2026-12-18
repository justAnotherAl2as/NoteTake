import assert from "node:assert/strict";
import { test } from "node:test";
import { paperLines } from "./ink.ts";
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
