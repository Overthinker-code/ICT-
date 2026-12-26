import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Only this registry may supply code or module paths. A restored scene and a
// model tool result may select an existing key but cannot specify an import.
const renderers = {
  accumulation: ["accumulation", "accumulation"],
  acidity: ["acidity", "acidity"],
  affineScene: ["affine", "affineScene"],
  attention: ["widget-attention", "drawAttention"],
  balance: ["balance", "balance"],
  beat: ["widget-beat", "drawBeat"],
  binary: ["widget-binary", "drawBinary"],
  bounces: ["bounces", "bounces"],
  braking: ["widget-braking", "drawBraking"],
  breeze: ["widget-breeze", "drawBreeze"],
  capillary: ["capillary", "capillary"],
  cartPendulum: ["cart-pendulum", "cartPendulum"],
  ceiling: ["widget-ceiling", "drawCeiling"],
  cellMap: ["cell-map", "cellMap"],
  condensation: ["condensation", "condensation"],
  curve: ["experiments", "curve"],
  curveArea: ["curve-area", "curveArea"],
  dice: ["widget-dice", "drawDice"],
  diceLesson: ["dice-lesson", "diceLesson"],
  diffusion: ["diffusion", "diffusion"],
  discreteScene: ["discrete", "discreteScene"],
  dissection: ["dissection", "dissection"],
  division: ["division", "division"],
  doppler: ["doppler", "doppler"],
  drive: ["drive", "drive"],
  dynamicScene: ["stage", "dynamicScene"],
  eclipses: ["eclipses", "eclipses"],
  ecology: ["ecology", "ecology"],
  expansion: ["expansion", "expansion"],
  fluids: ["fluids", "fluids"],
  flux: ["flux", "flux"],
  fourierSquare: ["fourier-square", "fourierSquare"],
  freeSurface: ["free-surface", "freeSurface"],
  gas: ["gas", "gas"],
  hydrogen: ["hydrogen", "hydrogen"],
  interference: ["experiments", "interference"],
  journey: ["journey", "journey"],
  lamps: ["lamps", "lamps"],
  largeAngle: ["large-angle", "largeAngle"],
  leaf: ["leaf", "leaf"],
  lens: ["lens", "lens"],
  solarRoof: ["solar-roof", "solarRoof"],
  telescope: ["telescope", "telescope"],
  binaryStar: ["binary-star", "binaryStar"],
  linkage: ["linkage", "linkage"],
  liquid: ["liquid", "liquid"],
  lookup: ["lookup", "lookup"],
  lunar: ["lunar", "lunar"],
  machines: ["machines", "machines"],
  market: ["widget-market", "drawMarket"],
  mirror: ["mirror", "mountMirror"],
  monty: ["monty", "monty"],
  moon: ["widget-moon", "drawMoon"],
  network: ["architecture", "network"],
  neutralization: ["neutralization", "neutralization"],
  opticalBench: ["optical-bench", "opticalBench"],
  osmosis: ["osmosis", "osmosis"],
  pendulum: ["widget-pendulum", "drawPendulum"],
  permutation: ["permutation", "permutation"],
  perspective: ["perspective", "perspective"],
  pivot: ["pivot", "pivot"],
  pricing: ["pricing", "pricing"],
  progression: ["progression", "progression"],
  projection: ["projection", "projection"],
  rainbow: ["rainbow", "rainbow"],
  recursion: ["widget-recursion", "drawRecursion"],
  referenceFrames: ["reference-frames", "referenceFrames"],
  river: ["river", "river"],
  rollingRace: ["rolling-race", "rollingRace"],
  routeMotion: ["route-motion", "routeMotion"],
  sampling: ["sampling", "sampling"],
  seasons: ["seasons", "seasons"],
  sequence: ["widget-sequence", "drawSequence"],
  signal: ["widget-signal", "drawSignal"],
  sky: ["experiments", "atmosphere"],
  slice: ["slice", "slice"],
  heapSort: ["heap-view", "heapSort"],
  mergeSort: ["merge-view", "mergeSort"],
  sorting: ["sorting", "sorting"],
  sound: ["sound", "sound"],
  statistics: ["statistics", "statistics"],
  stoma: ["stoma", "stoma"],
  strings: ["strings", "strings"],
  tides: ["tides", "tides"],
  traceScene: ["trace", "traceScene"],
  transformer: ["architecture", "transformer"],
  trianglePair: ["triangle-pair", "trianglePair"],
  unet: ["unet", "unet"],
  windowLab: ["window", "windowLab"],
  workshop: ["workshop", "workshop"],
};
// Subtypes are compiled from a closed registry too. Supplying the normalized
// stage lets the bundler drop the unrelated camera and painting code. The
// public generic renderer stays available for old offline consumers.
const stageWidgets = {
  helix: ["stage-helix", "helixScene"],
  layers: ["stage-layers", "layersScene"],
  projections: ["stage-projections", "projectionsScene"],
  trends: ["stage-trends", "trendsScene"],
  accumulation: ["stage-accumulation", "accumulationScene"],
  imaging: ["stage-imaging", "imagingScene"],
  quotient: ["stage-quotient", "quotientScene"],
  common: ["stage", "mechanicalScene"],
};
const styles = {
  heapSort: "heap", mergeSort: "merge", network: "architecture", transformer: "architecture", workshop: "workshop",
  dynamicScene: "stage", discreteScene: "discrete", affineScene: "affine", traceScene: "trace",
};
const labs = new URL("../labs/", import.meta.url);
const css = name => readFileSync(new URL(name + ".css", labs), "utf8");
const shared = css("canvas");
const compiled = new Map();

export const rendererKinds = Object.freeze(Object.keys(renderers));

// Cache immutable code, never a question, answer, user's data or rendered state.
// Standalone saved experiments must still work offline inside a sandbox iframe.
export function assetsFor(kind, input) {
  if (typeof kind !== "string" || !Object.hasOwn(renderers, kind)) {
    throw Object.assign(Error("此图解类型暂不支持打开。"), { code: "UNKNOWN_SCENE_RENDERER" });
  }
  const variant = kind === "dynamicScene" && input && typeof input === "object"
    ? Object.keys(stageWidgets).find(key=> Object.hasOwn(input,key) && input[key]) ?? "common"
    : null;
  const cacheKey = variant ? kind + "/" + variant : kind;
  if (compiled.has(cacheKey)) return compiled.get(cacheKey);
  const [path, name] = variant ? stageWidgets[variant] : renderers[kind];
  const result = buildSync({
    stdin: {
      contents: `import { mountLab } from "./browser.mjs";
                 import { ${name} as widget } from "./${path}.mjs";
                 mountLab(widget);`,
      resolveDir: fileURLToPath(labs),
    },
    format: "iife",
    bundle: true,
    write: false,
    target: "es2022",
    // The renderer is embedded in a UTF-8 document. Keep Chinese labels
    // in their original encoding instead of six-byte Unicode escapes.
    charset: "utf8",

    minify: true,
  });
  const assets = Object.freeze({
    css: Object.hasOwn(styles, kind) ? shared + "\n" + css(styles[kind]) : shared,
    js: result.outputFiles[0].text,
  });
  compiled.set(cacheKey, assets);
  return assets;
}
