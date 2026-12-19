import { isDeepStrictEqual as equal } from "node:util";

const labels = {
  branches:"支路", nodes:"接点", positive:"正极", negative:"负极", variable:"变阻器", probe:"观测支路",
  switchId:"开关", closed:"闭合", from:"起点", to:"终点", resistance:"电阻（Ω）", capacitance:"电容（F）",
  points:"点", controls:"控件", drag:"拖动绑定", edges:"线段", segments:"线段", faces:"面", measures:"测量",
  readings:"读数", curves:"曲线", constraints:"约束", expression:"表达式", kind:"类型", label:"名称", title:"标题",
  along:"所在直线", at:"分点比例", plane:"平面", line:"直线", axis:"旋转轴", degrees:"旋转角度",
  vector:"平移向量", factor:"系数", ontoPlane:"投影平面", similar:"对应边", common:"公共棱", witness:"辅助点",
  bodies:"物体", zones:"区段", collision:"碰撞", restitution:"恢复系数", walls:"挡板", springs:"弹簧",
  mass:"质量", position:"初始位置", velocity:"初速度", radius:"半径", duration:"时长", incline:"斜面",
  angle:"角度", gravity:"重力加速度", acceleration:"加速度", restLength:"原长", k:"劲度系数",
  min:"下限", max:"上限", x:"x 坐标", y:"y 坐标", z:"z 坐标",
};
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const names = (before, after) => new Set([...Object.keys(before), ...Object.keys(after)]);
const own = (value, key) => Object.hasOwn(value, key) ? value[key] : undefined;
const title = name => Object.hasOwn(labels, name) ? labels[name] : name;

function uniqueField(a, b) {
  return ["id", "key", "label"].find(field => [a, b].every(list =>
    list.every(item => typeof item?.[field] === "string" && item[field].length <= 80) &&
    new Set(list.map(item => item[field])).size === list.length));
}

// Render a compact value for a new/deleted element, or when changing the
// construction itself (e.g. an explicit coordinate becomes a midpoint).
function describe(value) {
  if (Array.isArray(value)) return value.length ? value.map(describe).join("、") : "空列表";
  if (object(value)) return Object.entries(value).map(([k, v]) => title(k) + " " + describe(v)).join("，") || "空";
  return value ?? null;
}

export function sceneChanges(previous, scene) {
  const changes = [];
  let omitted = 0;
  function add(key, label, a, b) {
    if (changes.length >= 512) { omitted++; return; }
    changes.push({ key, ...(label && { label }), before: describe(a), after: describe(b),
      ...(a === undefined ? { operation:"add" } : b === undefined ? { operation:"remove" } : {}) });
  }
  function compare(a, b, key, label, field) {
    if (equal(a, b)) return;
    if (object(a) && object(b)) {
      for (const k of names(a, b)) {
        const named = ["points", "controls", "drag"].includes(field);
        const name = named ? label + " " + k : (label ? label + " · " : "") + title(k);
        compare(own(a, k), own(b, k), key + "." + k, name, k);
      }
      return;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      const id = uniqueField(a, b);
      if (id) {
        // Compare matching elements, even if a branch was inserted before them.
        const left = new Map(a.map(item => [item[id], item]));
        const right = new Map(b.map(item => [item[id], item]));
        const oldOrder = [...left.keys()].filter(k => right.has(k));
        const newOrder = [...right.keys()].filter(k => left.has(k));
        if (!equal(oldOrder, newOrder)) add(key + ".order", label + " · 顺序", oldOrder, newOrder);
        for (const k of new Set([...left.keys(), ...right.keys()]))
          compare(left.get(k), right.get(k), key + "[" + JSON.stringify(k) + "]", label + " " + k);
        return;
      }
      const coordinates = /^inputs\.points\.[^.]+$|^points\[\d+\]$/.test(key);
      if (coordinates || field === "edges" || field === "faces" || [...a, ...b].some(v => Array.isArray(v) || object(v))) {
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
          compare(a[i], b[i], key + "[" + i + "]", label + (coordinates && i < 3 ? " · " + title("xyz"[i]) : " " + (i + 1)));
        }
        return;
      }
    }
    add(key, label, a, b);
  }
  const before = previous.parameters ?? {}, after = scene.parameters ?? {};
  for (const key of names(before, after)) {
    if (!equal(own(before,key), own(after,key))) add(key, "", own(before,key), own(after,key));
  }
  for (const field of ["network", "inputs", "points", "rig"])
    compare(previous[field], scene[field], field, field === "points" ? "测量点" : "", field);
  const { original, version, ...current } = scene;
  return { changes, ...(omitted && { omitted }),
    ...(changes.length && equal(current, original) && { restored:true }),
    ...(!equal(previous.source, scene.source) && { sourceChanged:true }) };
}
