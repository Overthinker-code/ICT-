import { test } from "node:test";
import assert from "node:assert/strict";
import { mayCompose } from "./lesson-policy.mjs";

test("忽略损耗不阻止在空会话就地建模，真实的资料过滤优先", () => {
  const fresh = { q: "忽略损耗", history: [], files: [], exclude: [] };
  const empty = { restricted: true, scoped: false, selected: [], refs: [], images: [] };
  assert.equal(mayCompose(fresh, empty), true);
  for (const key of ["files", "exclude", "history", "image", "origin", "experiment"]) {
    assert.equal(mayCompose({ ...fresh, [key]: [{}] }, empty), false, key);
  }
  for (const key of ["selected", "scoped", "refs", "images"]) {
    assert.equal(mayCompose(fresh, { ...empty, [key]: [{}] }), false, key);
  }
  assert.equal(mayCompose({ ...fresh, history: [{}] }, { restricted: false }), true);
});
