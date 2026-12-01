import { useEffect, useRef } from "react";

let connection;
function db() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open("whatif-study-drafts", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  return connection;
}
async function operation(key, mode, work) {
  const storage = await db();
  return new Promise((resolve, reject) => {
    const tx = storage.transaction("drafts", mode),
      request = work(tx.objectStore("drafts"), key);
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
  });
}
export function forgetDraft(key) {
  return key
    ? operation(key, "readwrite", (s, k) => s.delete(k)).catch(() => {})
    : Promise.resolve();
}
export function useDraft(
  key,
  text,
  queue,
  restoreText,
  notify,
  policy,
  restorePolicy,
) {
  const loaded = useRef(null),
    saved = useRef(null);
  const latest = useRef(null);
  latest.current = { key, text, items: queue.items, policy };
  useEffect(() => {
    let live = true;
    loaded.current = null;
    saved.current = null;
    if (!key) return;
    operation(key, "readonly", (s, k) => s.get(k))
      .then((draft) => {
        if (!live) return;
        loaded.current = key;
        if (draft && !latest.current.text && !latest.current.items.length) {
          restoreText(draft.text || "");
          if (draft.policy) restorePolicy(draft.policy);
          queue.restore(draft.items || []);
        } else if (latest.current.text || latest.current.items.length)
          write(latest.current);
      })
      .catch(() => {
        if (live) loaded.current = key;
      });
    return () => {
      live = false;
    };
  }, [key]);
  function write(value) {
    if (!value.key || loaded.current !== value.key) return;
    if (!value.text && !value.items.length) {
      void forgetDraft(value.key);
      return;
    }
    const items = value.items.map((x) =>
      x.doc ? { ...x, file: { name: x.file.name, size: x.file.size } } : x,
    );
    void operation(value.key, "readwrite", (s, k) =>
      s.put({ text: value.text, items, policy: value.policy }, k),
    ).catch(() => {
      if (saved.current !== value.key) {
        saved.current = value.key;
        notify("浏览器暂时无法保存本地草稿，请保持本页打开");
      }
    });
  }
  useEffect(() => {
    write({ key, text, items: queue.items, policy });
  }, [key, text, queue.items, policy]);
}
