// The editor, tutor, verifier and saved work must agree on which scenes can
// be revised in place. An unrelated visual lesson is never a revision target.
export const programKinds = Object.freeze(["dynamicScene", "traceScene", "affineScene", "discreteScene"]);
export const isProgramKind = (kind) => programKinds.includes(kind);
