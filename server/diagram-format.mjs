import { z } from "zod";
import katex from "katex";

const diagramTitle = z.string().trim().min(3).max(40);
const diagramOpening = z.string().trim().min(12).max(320);
const nodeLabel = z.string().trim().min(1).max(20);
const compareCell = z.string().trim().min(1).max(160);
export const comparisonOutline = z
  .strictObject({
    layout: z.literal("compare"),
    title: diagramTitle,
    opening: diagramOpening,
    subjects: z.array(nodeLabel).min(2).max(4),
    steps: z
      .array(
        z.union([
          z.strictObject({ label: nodeLabel, left: compareCell, right: compareCell }),
          z.strictObject({ label: nodeLabel, cells: z.array(compareCell).min(2).max(4) }),
        ]),
      )
      .min(2)
      .max(5),
  })
  .refine(
    ({ subjects, steps }) =>
      new Set(subjects).size === subjects.length &&
      steps.every((row) => (row.cells?.length ?? 2) === subjects.length),
  );
const outline = z.discriminatedUnion("layout", [
  z.strictObject({
    layout: z.enum(["flow", "causes"]),
    title: diagramTitle,
    opening: diagramOpening,
    steps: z
      .array(z.strictObject({ label: nodeLabel, text: z.string().trim().min(8).max(220) }))
      .min(2)
      .max(5),
  }),
  comparisonOutline,
]);
function diagramFragments(text) {
  const parts = text.split(/(\$[^\n$]+\$)/g);
  return parts.filter(Boolean).map((part) => {
    if (part.startsWith("$") && part.endsWith("$")) {
      try {
        return {
          math: katex.renderToString(part.slice(1, -1), {
            output: "mathml",
            trust: false,
            maxExpand: 64,
            maxSize: 16,
          }),
        };
      } catch {
        return { text: part.slice(1, -1) };
      }
    }
    return { text: part.replace(/\*\*([^*]+)\*\*|`([^`]+)`/g, "$1$2") };
  });
}

export function sequenceLesson(spec) {
  const parsed = outline.safeParse(spec);
  if (!parsed.success) return;
  const { title, opening, layout, steps, subjects } = parsed.data;
  if (new Set(steps.map((s) => s.label)).size !== steps.length) return;
  const columns = (step) => step.cells ?? [step.left, step.right];
  const narration = steps.map((step, index) => [
    "s" + index,
    step.label,
    subjects ? subjects.map((subject, i) => subject + "：" + columns(step)[i]).join("　") : step.text,
  ]);
  const cards = steps.map((step) => {
    if (!subjects) return { ...step, text: diagramFragments(step.text) };
    const cells = columns(step).map(diagramFragments);
    return cells.length === 2
      ? { label: step.label, left: cells[0], right: cells[1] }
      : { label: step.label, cells };
  });
  return {
    kind: "sequence",
    title,
    opening,
    defaults: { step: 0 },
    quantities: {},
    steps: narration,
    input: { layout, steps: cards, subjects },
  };
}

// A formatted JSON reply is data. Never extract, concatenate, or evaluate
// executable fragments from adjacent sections of prose.
export function readDesign(text) {
  if (typeof text !== "string" || text.length > 32000) return;
  const json = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? text;
  try {
    const value = JSON.parse(json);
    const spec = value?.diagram ?? value?.figure ?? value;
    if (spec && typeof spec === "object" && !Array.isArray(spec)) return spec;
  } catch {}
}
