export const finite = Number.isFinite;
export const positive = (x) => finite(x) && x > 0;
const close = (x, y, scale = 0) =>
  finite(x) && finite(y) && Math.abs(x - y) <= 2e-8 * Math.max(Math.abs(x), Math.abs(y), scale) + 2e-12;

export function fail(code, message) {
  throw Object.assign(new Error(message), { rule: code });
}
export function same(key, actual, expected, scale) {
  if (!close(actual, expected, scale)) fail(key, "请核对" + key + "对应的题设、单位和读数。");
}
export function absent(key, value) {
  if (value != null) fail(key, "当前条件下不能给出" + key + "。");
}
export function result(scope, ...rules) {
  return { scope, rules, checked: rules.length > 0 };
}
