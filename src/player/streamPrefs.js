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

const LANG_ALIASES = {
  eng: ["eng", "en", "english"],
  hin: ["hin", "hi", "hindi"],
  jpn: ["jpn", "ja", "japanese"],
  spa: ["spa", "es", "spanish"],
  fra: ["fra", "fre", "fr", "french"],
  deu: ["deu", "ger", "de", "german"],
  kor: ["kor", "ko", "korean"],
  zho: ["zho", "chi", "zh", "chinese"],
};

export function matchLanguageStream(streams, prefLang) {
  if (!prefLang || !Array.isArray(streams) || !streams.length) return null;
  const target = String(prefLang).trim().toLowerCase();
  if (!target) return null;
  const group =
    Object.values(LANG_ALIASES).find((list) => list.includes(target)) || [
      target,
    ];
  const matches = streams.filter((s) => {
    const code = String(s.Language || "").trim().toLowerCase();
    const title = String(s.DisplayTitle || "").trim().toLowerCase();
    return (
      group.includes(code) ||
      group.some((alias) => alias.length > 2 && title.includes(alias))
    );
  });
  return matches.find((s) => s.IsDefault) || matches[0] || null;
}
