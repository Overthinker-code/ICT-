import { same } from "./experiment-rules.mjs";
// Independent interval interpretation. Count runs, not matching samples.
function contains(x, { op, at }, complement = false) {
  const direction = op === "ge" || op === "gt" ? 1 : -1;
  const margin = (x - at) * direction;
  return complement !== (margin > 0 || (margin === 0 && (op === "ge" || op === "le")));
}
export function checkSwitches(source, { cursor }, read) {
  for (const [i, rule] of source.rules.entries()) {
    const events = [rule.start];
    for (const x of source.samples.slice(0, cursor)) {
      const turnOn = contains(x, rule.on);
      const turnOff = rule.off ? contains(x, rule.off) : contains(x, rule.on, true);
      if (turnOn || turnOff) events.push(Number(turnOn));
    }
    const switches = events.slice(1).filter((v, j) => events[j] !== v).length;
    const end = events.at(-1);
    same("当前开关", read["state" + i], end);
    same("接通沿", read["rise" + i], (switches + end - rule.start) / 2);
    same("断开沿", read["fall" + i], (switches - end + rule.start) / 2);
  }
}
