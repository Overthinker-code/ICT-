// Independent questions are held apart from the development personas. Print answers for manual review.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { offline, measure } from "../benchmarks/measure.mjs";
const bytes = await readFile(new URL("../benchmarks/transfer.json", import.meta.url));
const items = JSON.parse(bytes);
console.log("SHA256", createHash("sha256").update(bytes).digest("hex"));
const summary = {};
await offline("C", async (base) => {
  for (const { id, subject, query, reference } of items) {
    const r = await measure(base, "C", query, 15000, true);
    summary[r.outcome] = (summary[r.outcome] ?? 0) + 1;
    console.log(id, subject, query, r.outcome, r.titles);
    if (r.outcome === "done") console.log("参考", reference, "实际", r.answer);
  }
});
console.log(summary);
