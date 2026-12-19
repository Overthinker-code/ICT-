import assert from "node:assert/strict";
import { test } from "node:test";
import { canvasView } from "../labs/lab-dom.mjs";

test("canvasView skips unmeasured frames and redraws the latest state when layout resumes", (t) => {
  const calls = [];
  const context = {
    setTransform(...args) { calls.push(["transform", ...args]); },
    clearRect(...args) { calls.push(["clear", ...args]); },
  };
  const canvas = {
    clientWidth: 0, clientHeight: 0,
    setAttribute() {},
    getContext(type) {
      assert.equal(type, "2d");
      calls.push(["context"]);
      return context;
    },
  };
  const root = {
    dataset: {},
    getAttribute: () => "实验图",
    append(node) { assert.equal(node, canvas); },
  };
  const globals = {
    document: { createElement: () => canvas },
    devicePixelRatio: 1.5,
    requestAnimationFrame: () => assert.fail("a hidden canvas must not schedule retry frames"),
  };
  for (const [name, value] of Object.entries(globals)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, name, saved);
      else delete globalThis[name];
    });
  }
  const render = canvasView(root, (ctx, w, h, state) => {
    assert.equal(ctx, context);
    calls.push(["draw", w, h, state]);
  });
  function frame(w, h, state) {
    canvas.clientWidth = w;
    canvas.clientHeight = h;
    render(state);
  }

  frame(0, 0, 1);
  frame(0, 240, 2);
  frame(320, 0, 3);
  assert.deepEqual(calls, []);
  assert.equal(canvas.width, undefined);

  frame(320, 240, 4);
  assert.deepEqual([canvas.width, canvas.height], [480, 360]);
  assert.deepEqual(calls.splice(0), [
    ["context"], ["transform", 1.5, 0, 0, 1.5, 0, 0],
    ["clear", 0, 0, 320, 240], ["draw", 320, 240, 4],
  ]);

  for (let i = 0; i < 20; i++) frame(0, 0, i);
  assert.deepEqual(calls, []);
  assert.deepEqual([canvas.width, canvas.height], [480, 360]);
  frame(320, 240, 20);
  assert.deepEqual(calls.at(-1), ["draw", 320, 240, 20]);

  frame(412, 211, 21);
  assert.deepEqual([canvas.width, canvas.height], [618, 317]);
  assert.deepEqual(calls.at(-1), ["draw", 412, 211, 21]);
});
