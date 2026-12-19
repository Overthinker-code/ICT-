import { isDeepStrictEqual as equal } from "node:util";

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
function normalized(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(normalized);
  if (record(value)) return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, normalized(v)]));
  return value;
}

// The MCP replaces each inputs field as a whole. Expand a named point/control
// patch here so editing one point cannot discard the rest of the construction.
function namedInputs(original, patch) {
  const inputs = { ...patch };
  for (const field of ["points", "controls", "drag"]) {
    const before = original?.[field], after = patch[field];
    if (!record(before) || !record(after) || !Object.keys(after).length) continue;
    inputs[field] = { ...before, ...after };
    for (const [key, value] of Object.entries(after)) {
      if (!Object.hasOwn(before, key) || !record(before[key]) || !record(value)) continue;
      // A different point construction must replace the old definition.
      if (field === "controls" || (field === "points" && Object.keys(value).length &&
          Object.keys(value).every(k => Object.hasOwn(before[key], k))))
        inputs[field][key] = { ...before[key], ...value };
    }
  }
  return inputs;
}

function rewired(network, patch) {
  const { branch, from, to } = patch;
  if (!network?.branches?.some(b => b.id === branch) || (from === undefined && to === undefined)) return null;
  for (const id of [from, to]) {
    if (id !== undefined && !network.nodes.some(node => node.id === id)) return null;
  }
  const branches = network.branches.map(b => b.id !== branch ? b :
    { ...b, from: from ?? b.from, to: to ?? b.to });
  return { ...network, branches };
}

export function prepareRevision(args) {
  const base = args.reset ? args.scene.original : args.scene;
  if (!base || base.type !== args.scene.original?.type)
    return { error: "找不到对应的初始题设，请重新选择实验。" };
  const next = { ...args };
  if (record(args.inputs)) next.inputs = namedInputs(base.inputs, args.inputs);
  if (record(args.source)) next.source = { ...base.source, ...args.source };
  if (args.rewire !== undefined) {
    next.rewire = normalized(args.rewire);
    const network = next.rewire && rewired(base.network, next.rewire);
    if (!network) return { error: "请按原图中的支路和接点名称，指明要改接的一端。" };
    if (args.network !== undefined && !equal(args.network, base.network) && !equal(args.network, network))
      return { error: "单支路改接不能同时改动其他支路或接点，请只指定 rewire。" };
    delete next.network;
  }
  return { args: next };
}

// Compare the server-owned base with the returned scene before storage. A
// successful solver response alone cannot prove that an edit stayed local.
export function revisionError(request, result) {
  if (!request?.parentId) return null;
  const args = request.call.arguments;
  const previous = args.scene, scene = result?.scene;
  const base = args.reset ? previous.original : previous;
  if (typeof scene?.version !== "string" || !scene.version || scene.type !== previous.type || !equal(scene.original, previous.original))
    return "实验类型或初始题设不一致，未保存本次修改。";
  const expected = { ...base.parameters, ...args.changes };
  const network = args.rewire ? rewired(base.network, args.rewire) : args.network ?? base.network;
  // These solver inputs are shorthand for a derived parameter.
  if (base.type === "spring_vertical_track" && expected.critical === 1) {
    delete expected.critical;
    expected.energyRatio = 2.5;
  }
  if (base.type === "magnetic_channel" && expected.normalIncidence === 1) {
    delete expected.normalIncidence;
    expected.mass = Math.abs(expected.charge * expected.field) * expected.radius / expected.speed;
  }
  const selected = network?.branches?.find(b => b.id === network.switchId);
  if (expected.closed === undefined && typeof selected?.closed === "boolean")
    expected.closed = Number(selected.closed);
  if (!equal(scene.parameters, expected)) return "实验参数与指定修改不一致，未保存本次修改。";
  const inputs = base.inputs || args.inputs ? { ...base.inputs, ...args.inputs } : undefined;
  if (base.type === "pyramid_dihedral" && Object.hasOwn(args.changes ?? {}, "sinTarget") &&
      !Object.hasOwn(args.inputs ?? {}, "sinSquared") && inputs)
    delete inputs.sinSquared;
  if (!equal(scene.inputs, inputs) || !equal(scene.points, args.points ?? base.points) ||
      !equal(scene.rig, args.rig ?? base.rig) || !equal(scene.network, network))
    return "实验的图元、约束或接线与指定修改不一致，未保存本次修改。";
  if (!equal(normalized(scene.source), normalized(args.source ?? base.source)))
    return "实验来源与所选题设不一致，未保存本次修改。";
  if (previous.version === scene.version && !equal(previous, scene))
    return "场景内容改变后版本没有更新，未保存本次修改。";
  return null;
}
