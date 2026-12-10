// Optional measurements start empty; only finite values in the declared range may be cited.
export function validParameter(defaults, optional, key, value) {
  if (Object.hasOwn(optional, key)) {
    const field = optional[key];
    return field.type === "number" && Number.isFinite(value)
      && (field.min === undefined || value >= field.min)
      && (field.max === undefined || value <= field.max);
  }
  return Object.hasOwn(defaults, key) && typeof defaults[key] === typeof value
    && (typeof value !== "number" || Number.isFinite(value))
    && (typeof value !== "string" || value.length < 100);
}
