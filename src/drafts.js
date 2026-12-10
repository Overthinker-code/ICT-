import { useEffect, useRef } from "react";

let connection;
const pendingWrites = new Map();
const fileBytes = new WeakMap();
async function pack(item) {
  const file = item.file;
  if (item.doc) return { ...item, file: { name: file.name, size: file.size } };
  if (!(file instanceof Blob)) return item;
  let bytes = fileBytes.get(file);
  if (!bytes) {
    bytes = file.arrayBuffer();
    fileBytes.set(file, bytes);
  }
  return {
    ...item,
    file: {
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
      bytes: await bytes,
    },
  };
}
function unpack(item) {
  const file = item.file;
  return file?.bytes instanceof ArrayBuffer
    ? {
        ...item,
        file: new File([file.bytes], file.name, {
          type: file.type,
          lastModified: file.lastModified,
        }),
      }
    : item;
}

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
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
export function forgetDraft(key) {
  pendingWrites.delete(key);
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
  hasContext = false,
) {
  const loaded = useRef(null),
    saved = useRef(null);
  const latest = useRef(null);
  latest.current = { key, text, items: queue.items, policy, hasContext };
  useEffect(() => {
    let live = true;
    loaded.current = null;
    saved.current = null;
    if (!key) return;
    operation(key, "readonly", (s, k) => s.get(k))
      .then((draft) => {
        if (!live) return;
        loaded.current = key;
        if (
          draft &&
          !latest.current.text &&
          !latest.current.items.length &&
          !latest.current.hasContext
        ) {
          restoreText(draft.text || "");
          if (draft.policy) restorePolicy(draft.policy);
          queue.restore((draft.items || []).map(unpack));
        } else if (
          latest.current.text ||
          latest.current.items.length ||
          latest.current.hasContext
        )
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
    if (!value.text && !value.items.length && !value.hasContext) {
      void forgetDraft(value.key);
      return;
    }
    const version = Symbol();
    pendingWrites.set(value.key, version);
    void Promise.all(value.items.map(pack))
      .then((items) => {
        if (pendingWrites.get(value.key) !== version) return;
        return operation(value.key, "readwrite", (store, key) =>
          pendingWrites.get(key) === version
            ? store.put({ text: value.text, items, policy: value.policy }, key)
            : store.getKey(key),
        );
      })
      .catch(() => {
        if (
          pendingWrites.get(value.key) === version &&
          saved.current !== value.key
        ) {
          saved.current = value.key;
          notify("浏览器暂时无法保存本地草稿，请保持本页打开");
        }
      })
      .finally(() => {
        if (pendingWrites.get(value.key) === version)
          pendingWrites.delete(value.key);
      });
  }
  useEffect(() => {
    write({ key, text, items: queue.items, policy, hasContext });
  }, [key, text, queue.items, policy, hasContext]);
}
