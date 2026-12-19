const DB = "veil-offline-v1";
let opening;
function database() {
  return opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const downloads = db.createObjectStore("downloads", { keyPath: "id" });
      downloads.createIndex("scope", "scope");
      const progress = db.createObjectStore("progress", { keyPath: "id" });
      progress.createIndex("scope", "scope");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(store, mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = operation(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error("Storage operation failed."));
  });
}
export const listStored = (store, scope) => transaction(store, "readonly", s => s.index("scope").getAll(scope));
export const putStored = (store, record) => transaction(store, "readwrite", s => s.put(record));
export const removeStored = (store, id) => transaction(store, "readwrite", s => s.delete(id));
export async function clearSyncedProgress(record) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("progress", "readwrite"), store = tx.objectStore("progress");
    const request = store.get(record.id);
    request.onsuccess = () => {
      if (request.result?.revision === record.revision) store.delete(record.id);
    };
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
export const recordId = (scope, itemId) => JSON.stringify([scope, itemId]);
export const accountScope = user => JSON.stringify([localStorage.server || "", user.Id]);
export const supportsOffline = () => !!(navigator.storage?.getDirectory && window.indexedDB && window.isSecureContext);
async function folder() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle("veil-downloads", { create: true });
}
export async function localFile(name) {
  return (await (await folder()).getFileHandle(name)).getFile();
}
export async function deleteLocalFile(name) {
  try { await (await folder()).removeEntry(name); } catch (e) { if (e.name !== "NotFoundError") throw e; }
}

const PROFILE = "veil.offline-profile";
export function rememberOfflineProfile(user) {
  try { localStorage.setItem(PROFILE, JSON.stringify({ Id: user.Id, Name: user.Name, server: localStorage.server || "" })); } catch {}
}
export function offlineProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE));
    return value?.Id && value.server === (localStorage.server || "") ? value : null;
  } catch { return null; }
}
export function forgetOfflineProfile() { localStorage.removeItem(PROFILE); }
