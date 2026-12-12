// Keep a tab's experiment state scoped to its account, chat and artifact.
const prefix = "whatif:lab:";
export function labKey(account, chat, artifact) {
  return account && chat
    ? prefix + [account, chat, artifact].filter(Boolean).map(encodeURIComponent).join(":")
    : null;
}

export function readLab(key) {
  if (!key) return null;
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

export function saveLab(key, value) {
  if (!key) return;
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// The open panel stays tab-local. An experiment's position can be picked up
// again from the same account and scene version in a new tab.
export function readLabProgress(key, version) {
  if (!key) return null;
  let shared;
  try {
    shared = JSON.parse(localStorage.getItem(key));
  } catch {}
  // Another tab can have opened a different version, and a quota error may
  // leave localStorage one edit behind this tab. Keep only compatible states.
  return (
    [shared, readLab(key)]
      .filter(
        (item) =>
          item &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          (version === undefined || (item.version ?? null) === version),
      )
      .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))[0] ?? null
  );
}

export function saveLabProgress(key, version, value) {
  if (!key) return;
  const saved = { ...value, version: version ?? null, savedAt: Date.now() };
  saveLab(key, saved);
  try {
    localStorage.setItem(key, JSON.stringify(saved));
  } catch {}
}

export function usesTimeline(data) {
  return (
    data?.server === "visual" &&
    (data.tool === "workshop" || /<main\b[^>]*\bdata-interactive-timeline\b/i.test(data.html ?? ""))
  );
}

export function selectedReadings(saved, selection) {
  if (!Array.isArray(selection)) return [];
  const available = new Set(saved.map((item) => item.id));
  return [...new Set(selection)].filter((id) => available.has(id)).slice(0, 2);
}

export function canRestoreReading(data, reading) {
  if (!reading?.values || !data?.html?.includes("learning:init")) return false;
  const keys = data.parameterKeys ?? data.preferenceKeys ?? [];
  return keys.some((key) => Object.hasOwn(reading.values, key)) || Boolean(reading.view || reading.camera);
}

// Only read the non-executable scene metadata. Do not put the iframe's HTML
// into the page DOM when making a short caption for the question box.
export function workshopCaption(html, values, fallback) {
  const progress = Math.max(0, Math.min(100, Number(values?.progress) || 0));
  const payload = html?.match(/<script type="application\/json" id="lab-data">([^<]+)<\/script>/)?.[1];
  const at = Math.round(progress * 10) / 10 + "%";
  try {
    const { actors, frames } = JSON.parse(payload).input;
    const frame = frames[Math.round((progress * (frames.length - 1)) / 100)];
    const actor = actors[values.selected - 1] ?? actors[frame.focus];
    return [frame.label, actor?.label, at].filter(Boolean).join(" · ");
  } catch {
    return fallback + " · " + at;
  }
}
