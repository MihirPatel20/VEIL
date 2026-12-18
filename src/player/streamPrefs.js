function keyFor(userId, itemId) {
  return JSON.stringify(["stream-prefs", localStorage.server, userId, itemId]);
}

export function loadStreamPrefs(userId, itemId) {
  if (!userId || !itemId) return {};
  try {
    const raw = localStorage.getItem(keyFor(userId, itemId));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStreamPrefs(userId, itemId, patch) {
  if (!userId || !itemId) return;
  try {
    const next = { ...loadStreamPrefs(userId, itemId), ...patch };
    localStorage.setItem(keyFor(userId, itemId), JSON.stringify(next));
  } catch {
    // Ignore storage errors when browser storage is disabled.
  }
}
