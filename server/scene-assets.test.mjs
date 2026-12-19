import test from "node:test";
import assert from "node:assert/strict";
import { assetsFor, rendererKinds } from "./scene-assets.mjs";
import { programKinds } from "./scene-kinds.mjs";

test("a saved document cannot inject paths or use prototype names as renderers", () => {
  for (const kind of ["prototype", "constructor", "__proto__", "../foo", ["drive"], "x';", null])
    assert.throws(() => assetsFor(kind), { code: "UNKNOWN_SCENE_RENDERER" });
});

test("all registered labs compile in isolation and reuse only immutable assets", () => {
  for (const name of programKinds) assert.ok(rendererKinds.includes(name));
  for (const kind of rendererKinds) {
    const assets = assetsFor(kind);
    assert.ok(Object.isFrozen(assets));
    assert.strictEqual(assetsFor(kind), assets);
    assert.ok(assets.js.length > 0 && assets.css.length > 0);
    assert.ok(Buffer.byteLength(assets.js) < 300_000, kind + " unexpectedly embeds other renderers");
  }
  assert.doesNotMatch(assetsFor("braking").css, /paper-figure/);
  assert.match(assetsFor("transformer").css, /paper-figure/);
});

test("通用装置、投影还原、双轴时序与分式各自编译，缓存键仅按已知能力划分",()=>{
  const full=assetsFor("dynamicScene");
  const parts=["trends","quotient","projections","slider"].map(family=>{
    const asset=assetsFor("dynamicScene",{[family]:{requestedBy:"guest"}});
    assert.strictEqual(asset,assetsFor("dynamicScene",{[family]:{requestedBy:"student"}}));
    assert.equal(asset.css,full.css);
    assert.ok(asset.js.length<full.js.length);
    return asset;
  });
  assert.equal(new Set(parts).size,4);
  const unexpected=Object.create({trends:true});
  unexpected.inject="../unrecognized";
  assert.strictEqual(assetsFor("dynamicScene",unexpected),parts.at(-1));
});
