import { readingText } from "./reading-text.mjs";
// Labels are a view of the current frame. Only a declared reading, a
// control or the coordinates of the bound point can contribute a value.
// No expression, markup or arbitrary property path is parsed from text.
const show = (x) => readingText(x).replace(/^-/, "−");
const number = "[+−-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
const assignment = new RegExp("^([A-Za-z][A-Za-z0-9_]*)\\s*[=＝]\\s*" + number + "\\s*([^=＝\\s]*)$");
const tuple = new RegExp("[（(]\\s*" + number + "\\s*[,，]\\s*" + number + "\\s*[)）]");
const percent = new RegExp("^(" + number + ")\\s*[%％]$");
const units = (x) => x.replaceAll("％", "%").replaceAll("²", "^2").replaceAll("³", "^3");
function format(v, unit) {
  return show(v) + (unit ? (/^[%％°]/.test(unit) ? "" : " ") + unit : "");
}
export function stageCaptions(input) {
  const values = new Map([...input.controls, ...input.readings].map((c) => [c.key, c]));
  const percentages = input.controls.filter((c) => units(c.unit || "") === "%");
  // Only migrate unambiguous, bare transfer rates. A fixed reference
  // "基准 10%" and a comparison between different fixed rates stay literal.
  const rates = input.objects
    .filter((o) => o.type === "arrow")
    .map((o) => percent.exec(o.label || ""))
    .filter(Boolean)
    .map((m) => Number(m[1].replace("−", "-")));
  const rate =
    percentages.length === 1 && rates.length > 0 && rates.every((n) => n === percentages[0].value)
      ? percentages[0]
      : null;
  return function bind(item) {
    const label = item.label || "";
    const assignmentMatch = assignment.exec(label);
    const explicit = item.readout != null;
    if (item.readout === "@xy" || (!explicit && item.at && tuple.test(label))) {
      if (!item.at) throw RangeError("坐标标注应放在点对象上。");
      return (_s, points) => {
        const point = points[item.at];
        const coords = "(" + show(point.x) + ", " + show(point.y) + ")";
        return tuple.test(label) ? label.replace(tuple, coords) : [label, coords].filter(Boolean).join(" ");
      };
    }
    if (!explicit && item.type === "arrow" && rate && percent.test(label))
      return (s) => format(s[rate.key], "%");
    const field = values.get(explicit ? item.readout : assignmentMatch?.[1]);
    if (explicit && !field) throw RangeError("标注 readout 只能引用已有控件、读数或点坐标 @xy。");
    if (!field) return () => item.label;
    const unit = field.unit || "";
    if (assignmentMatch && assignmentMatch[2] && units(assignmentMatch[2]) !== units(unit)) {
      if (explicit) throw RangeError("标注与读数的单位不一致。");
      return () => item.label;
    }
    const name = assignmentMatch?.[1] ?? (percent.test(label) ? "" : label);
    // A measured quantity attached to an object is not its name. Make the
    // two roles explicit, e.g. a platform carrying a load or a tank showing
    // temperature. Keep coordinate, assignment and percentage labels intact.
    if (explicit && !assignmentMatch && name && field.label &&
        ["area","block","tank","circle","curve"].includes(item.type) &&
        name !== field.label && name !== field.key) {
      const title = field.label.length <= 10 ? field.label : field.key;
      return s => name + " · " + title + " " + format(s[field.key],unit);
    }
    return (s) => (name ? name + " = " : "") + format(s[field.key], unit);
  };
}
