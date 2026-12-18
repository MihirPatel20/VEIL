export const T = 10000000;
export const fields = "Overview,Genres,MediaStreams,DateCreated";
export const params = (q) =>
  new URLSearchParams(
    Object.entries(q).filter(([, v]) => v != null && v !== ""),
  ).toString();
export async function requestJson(
  url,
  { method, data, signal, local = false, keepalive = false, required = false },
) {
  const r = await fetch(url, {
    method,
    headers: { "X-Veil": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
    keepalive,
  });
  if (r.status === 401 && !local) window.dispatchEvent(new Event("expired"));
  const value = await r.json().catch(() => null);
  if (!r.ok || (required && value == null)) {
    const fallback = required
      ? "Account tools unavailable. Check the VEIL proxy and restart it."
      : "Request failed (" + r.status + ")";
    throw new Error(value?.error || fallback);
  }
  return value;
}
export function api(path, q = {}, method = "GET", data, signal) {
  const local = path === "/login" || path === "/logout";
  const qs = params(q);
  return requestJson((local ? "" : "/jf") + path + (qs ? "?" + qs : ""), {
    method,
    data,
    signal,
    local,
    keepalive: path.includes("Stopped"),
  });
}
export const title = (i) =>
  i.SeriesName
    ? i.SeriesName +
      " · S" +
      (i.ParentIndexNumber ?? "?") +
      " E" +
      (i.IndexNumber ?? "?") +
      " · " +
      i.Name
    : i.Name;
export const position = (i) => i.UserData?.PlaybackPositionTicks / T || 0;
export const art = (item, kind = "Primary", width = 420) => {
  const ep = item.Type === "Episode",
    back = kind === "Backdrop",
    parent = back ? item.ParentBackdropItemId : item.ParentLogoItemId;
  let id = item.Id,
    tag = back ? item.BackdropImageTags?.[0] : item.ImageTags?.[kind];
  if (ep && kind === "Primary" && item.SeriesId) {
    id = item.SeriesId;
    tag = item.SeriesPrimaryImageTag;
  } else if (!tag && kind !== "Primary") {
    id = parent || item.SeriesId || id;
    tag = back ? item.ParentBackdropImageTags?.[0] : item.ParentLogoImageTag;
  }
  return (
    "/jf/Items/" +
    id +
    "/Images/" +
    kind +
    (back ? "/0" : "") +
    "?" +
    params({ maxWidth: width, quality: 92, tag })
  );
};
export const clock = (s) =>
  [Math.floor(s / 3600) || null, Math.floor(s / 60) % 60, Math.floor(s % 60)]
    .filter((x) => x !== null)
    .map((x, i) => (i ? String(x).padStart(2, "0") : x))
    .join(":");
export const list = (userId, q, signal) =>
  api(
    "/Items",
    { userId, recursive: true, fields, enableUserData: true, ...q },
    "GET",
    undefined,
    signal,
  );
