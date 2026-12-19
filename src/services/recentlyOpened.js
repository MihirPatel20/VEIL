import { loadStored } from "../app/session.js";

function keyFor(userId, kind = "recently-opened") {
  return JSON.stringify([kind, localStorage.server, userId]);
}

function showEntry(item, knownShows) {
  if (!item?.Id) return null;
  if (item.Type !== "Episode" && item.Type !== "Season") return item;
  if (!item.SeriesId) return null;
  const existing = knownShows.get(item.SeriesId);
  if (existing) return existing;
  return {
    Id: item.SeriesId,
    Name: item.SeriesName || "TV Show",
    Type: "Series",
    ImageTags: item.SeriesPrimaryImageTag ? { Primary: item.SeriesPrimaryImageTag } : undefined,
  };
}

export function loadRecentlyOpened(userId) {
  const saved = loadStored(keyFor(userId), null);
  const legacy = Array.isArray(saved) ? null : loadStored(keyFor(userId, "last-opened"), null);
  const items = Array.isArray(saved) ? saved.filter(item => item?.Id) : legacy?.Id ? [legacy] : [];
  const knownShows = new Map(items.filter(item => item.Type === "Series").map(item => [item.Id, item]));
  const seen = new Set();
  return items.map(item => showEntry(item, knownShows)).filter(item => {
    if (!item || seen.has(item.Id)) return false;
    seen.add(item.Id);
    return true;
  });
}

export function recordRecentlyOpened(userId, item) {
  if (!userId || !item?.Id) return;
  const {
    Id, Name, OriginalTitle, SeriesName, SeriesId, Type, MediaType,
    ProductionYear, ImageTags, SeriesPrimaryImageTag, ParentIndexNumber,
    IndexNumber, RunTimeTicks, UserData,
  } = item;
  const entry = {
    Id, Name, OriginalTitle, SeriesName, SeriesId, Type, MediaType,
    ProductionYear, ImageTags, SeriesPrimaryImageTag, ParentIndexNumber,
    IndexNumber, RunTimeTicks, UserData,
  };
  const history = loadRecentlyOpened(userId);
  const knownShows = new Map(history.filter(x => x.Type === "Series").map(x => [x.Id, x]));
  const grouped = showEntry(entry, knownShows);
  if (!grouped) return;
  const next = [grouped, ...history.filter(x => x.Id !== grouped.Id)];
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // The history is optional if browser storage is unavailable.
  }
}
