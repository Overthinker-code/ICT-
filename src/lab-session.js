// Keep a tab's experiment state scoped to its account, chat and artifact.
const prefix = "whatif:lab:";
export function labKey(account, chat, artifact) {
  return account && chat ? prefix + [account, chat, artifact].filter(Boolean).map(encodeURIComponent).join(":") : null;
}

export function readLab(key) {
  if (!key) return null;
  try { return JSON.parse(sessionStorage.getItem(key)); }
  catch { return null; }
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
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && (version === undefined || saved.version === version)) return saved;
    if (saved) return null;
  } catch {}
  const legacy = readLab(key);
  return version !== undefined && legacy?.version !== undefined && version !== legacy.version ? null : legacy;
}

export function saveLabProgress(key, version, value) {
  if (!key) return;
  const saved = { ...value, version: version ?? null };
  saveLab(key, saved);
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch {}
}
