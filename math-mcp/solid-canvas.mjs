import { createReadingText } from "../labs/reading-text.mjs";
import { readFileSync } from "node:fs";
import { solidStepMarkup, sourceHTML } from "./math-markup.mjs";
import { geometryTypes } from "./definitions.mjs";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { sectionTools } from "./solid-section.mjs";
const kernel = readFileSync(
  new URL("./geometry.mjs", import.meta.url),
  "utf8",
).replace(/^export /gm, "");
const client = readFileSync(
  new URL("./solid-client.js", import.meta.url),
  "utf8",
);
const net = readFileSync(new URL("./net.mjs", import.meta.url), "utf8")
  .replace(/^import .*\n/m, "").replace(/^export /gm, "");
const css = readFileSync(new URL("./solid.css", import.meta.url), "utf8");
const embed = (value) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
export function solidHTML(scene, sectionNames) {
  return `<!doctype html><html lang="zh-CN" data-solid-version="2" data-theme="paper"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><main>
<section class="plate"><header><span id="kind"></span><div class="views" aria-label="立体几何视图"><select id="theme" aria-label="画布配色"><option value="paper">试卷白</option><option value="ink">深色</option></select>
<button id="solid-view" aria-pressed="true">空间图</button><button id="net-view" aria-pressed="false" hidden>展开图</button></div></header>
<canvas id="solid" tabindex="0" aria-label="可旋转空间图形，拖动或使用方向键旋转，Home 恢复视角"></canvas>
<div class="cap" id="space-controls"><button id="home">恢复视角</button><button id="scan" aria-pressed="false" hidden>扫过盒子</button><span id="drag-tip">拖动旋转 · 方向键微调</span><label><input id="hidden-edges" type="checkbox" checked> 遮挡边</label></div>
<div class="cap net-controls" id="net-controls" hidden><button id="play-net">播放展开</button><label for="net-progress">展开进度</label><input id="net-progress" type="range" min="0" max="100" value="0"><output id="net-value" for="net-progress">0%</output><select id="net-speed" aria-label="演示速度"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select></div></section>
<nav id="stages" aria-label="构造步骤"></nav><div id="readings" class="readings" aria-live="off"></div>
<p id="explain"></p><div id="parameters"></div>
<details id="conditions"><summary>题设与原图</summary><p id="scope"></p><p id="source">${sourceHTML(scene.source) || "按当前对话给定的几何条件构造。"}</p></details>
<span role="status" id="issue"></span></main>
<script>const readingText = (${createReadingText})();\n${kernel}\n${net}\n${createScenePlayback}\n${scene.type === "solid_section" ? sectionTools : ""}\nconst boot=${embed({ scene, sectionNames, stepsHTML:solidStepMarkup(scene.type), def: geometryTypes[scene.type] })};\n${client}</script></html>`;
}
