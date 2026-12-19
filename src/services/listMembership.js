import { api } from "./api.js";

// Fetch every page, requesting only the base item data needed for ID matching.
async function readItems(path, query, signal) {
  const items = [];
  const limit = 200;
  while (true) {
    const page = await api(path, { ...query, enableImages: false, enableUserData: false, enableTotalRecordCount: true, startIndex: items.length, limit }, "GET", undefined, signal);
    if (!Array.isArray(page?.Items)) throw new Error("Could not verify list contents.");
    items.push(...page.Items);
    if (!page.Items.length || (Number.isFinite(page.TotalRecordCount)
      ? items.length >= page.TotalRecordCount : page.Items.length < limit)) return items;
  }
}

export async function playlistTargetIds(item, userId, signal) {
  if (item.Type !== "Series" && item.Type !== "Season") return [item.Id];
  const episodes = await readItems("/Shows/" + (item.SeriesId || item.Id) + "/Episodes", {
    userId,
    seasonId: item.Type === "Season" ? item.Id : undefined,
    isMissing: false,
  }, signal);
  const ids = [...new Set(episodes.filter(i => !i.IsMissing && i.LocationType !== "Virtual").map(i => i.Id).filter(Boolean))];
  return ids.length ? ids : [item.Id];
}

export async function readListMembership({ destination, item, targetIds, playlist, userId, signal }) {
  const entries = await readItems(
    playlist ? "/Playlists/" + destination.Id + "/Items" : "/Items",
    playlist ? { userId } : { userId, parentId: destination.Id, recursive: false },
    signal,
  );
  const existing = new Set(entries.map(i => i.Id));
  const missing = existing.has(item.Id) ? [] : targetIds.filter(id => !existing.has(id));
  const count = targetIds.length - missing.length;
  return {
    status: !missing.length ? "added" : count ? "partial" : "available",
    count,
    total: targetIds.length,
    missing,
  };
}
