// A complete replacement list is sometimes returned for an edit. Identify
// a link by its directed endpoints, not by the previous caption, which can
// change with the experiment. Concentric objects need an explicit slot.
function identity(row) {
  if (!row?.type) return;
  let anchors;
  if (row.at) anchors = [row.at];
  else if (row.from && row.to) anchors = [row.from, row.to];
  else if (Array.isArray(row.points)) anchors = row.points;
  else return;
  return JSON.stringify([row.type, anchors, row.show ?? null]);
}
function slot(original, patch) {
  if (patch.append === true) {
    if (patch.index != null || patch.remove) throw Error("新增物件不能指定旧编号或同时移除。");
    return -1;
  }
  if (patch.index != null) {
    if (!Number.isInteger(patch.index) || patch.index < 0 || patch.index >= original.length)
      throw Error("物件编号无效。请沿用原图从 0 开始的 index。");
    return patch.index;
  }
  if (patch.remove) throw Error("移除物件需指定 index。");
  const key = identity(patch);
  if (!key) return -1;
  const candidates = original.flatMap((row, i) => (identity(row) === key ? [i] : []));
  if (!candidates.length) return -1;
  const exact = candidates.filter((i) => patch.label && patch.label === original[i].label);
  if (exact.length === 1) return exact[0];
  if (candidates.length > 1) throw Error("同一位置有多个物件。请用 index 指明要修改的物件。");
  const i = candidates[0],
    old = original[i];
  // Distinct circles, wheels and bodies at the same centre need either
  // a deliberate append or the slot of the item whose size is changing.
  if (
    ["circle", "wheel", "block", "gear", "tank", "lens"].includes(patch.type) &&
    ["w", "h", "r"].some((k) => patch[k] != null && old[k] !== patch[k])
  )
    throw Error("改变已有物件的尺寸请给 index。同心新增请给 append:true。");
  return i;
}
export function editObjects(original, patches) {
  const rows = original.slice(),
    seen = new Set();
  if (patches == null) return rows;
  if (!Array.isArray(patches) || patches.length > 64) throw Error("物件改动需要使用数组。");
  for (const patch of patches) {
    if (
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch) ||
      ["remove", "append"].some((k) => k in patch && typeof patch[k] !== "boolean")
    )
      throw Error("请核对物件改动。");
    const i = slot(original, patch);
    const { append, remove, index, ...data } = patch;
    if (i < 0) {
      rows.push(data);
      continue;
    }
    if (seen.has(i)) throw Error("同一物件只允许修改一次。");
    seen.add(i);
    if (remove) {
      if (Object.keys(data).length) throw Error("移除物件只传 index 和 remove:true。");
      rows[i] = null;
      continue;
    }
    const old = original[i];
    // Geometry of a different primitive cannot inherit obsolete anchors.
    rows[i] = data.type && data.type !== old.type ? data : { ...old, ...data };
    const key = identity(rows[i]);
    if (key && identity(old) !== key && original.some((o, j) => i !== j && identity(o) === key)) {
      throw Error("改动后的端点与另一物件重合。请核对 index 和端点。");
    }
  }
  return rows.filter(Boolean);
}
