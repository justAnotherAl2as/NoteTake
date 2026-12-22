import assert from "node:assert/strict";
import test from "node:test";
import { SaveQueue } from "./saveQueue.ts";

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** A note that is just a text, and a disk that can be slow or full. */
function setup() {
  const state = { text: "", disk: "", full: false, errors: 0, whileSaving: () => {} };
  const queue = new SaveQueue<string>({
    take: () => state.text,
    async save(text) {
      const edit = state.whileSaving;
      state.whileSaving = () => {};
      edit();
      await wait(5);
      if (state.full) throw new Error("disk full");
      state.disk = text;
    },
    saved() {},
    failed() { state.errors++; },
    delayMs: 10,
    retryMs: 20,
  });
  const type = (text: string) => { state.text += text; queue.changed(); };
  return { state, queue, type };
}

test("edits are saved a moment later", async () => {
  const { state, queue, type } = setup();
  type("a");
  type("b");
  await wait(60);
  assert.equal(state.disk, "ab");
  assert.equal(queue.unsaved, false);
});

test("flush also saves edits made while it was saving", async () => {
  const { state, queue, type } = setup();
  type("a");
  state.whileSaving = () => type("b");
  assert.equal(await queue.flush(), true);
  assert.equal(state.disk, "ab");
});

test("a failed save is tried again without another edit", async () => {
  const { state, queue, type } = setup();
  state.full = true;
  type("a");
  assert.equal(await queue.flush(), false);
  assert.equal(queue.unsaved, true);
  state.full = false;
  await wait(80);
  assert.equal(state.disk, "a");
  assert.equal(queue.unsaved, false);
  assert.equal(state.errors, 1);
});

test("a retry that fails is tried again, and includes newer edits", async () => {
  const { state, queue, type } = setup();
  state.full = true;
  type("a");
  await wait(80);
  assert.ok(state.errors >= 2);
  type("b");
  state.full = false;
  await wait(80);
  assert.equal(state.disk, "ab");
});
