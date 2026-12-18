// Called after VEIL has verified the local session. Never accept an upstream
// server, user id, token or Jellyfin path from an incoming admin request.
import { createHash } from "node:crypto";
const revision = (item) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        item.Id,
        item.Name,
        item.Overview,
        item.OfficialRating,
        item.ETag,
      ]),
    )
    .digest("hex");
const editable = (i) => ({
  id: i.Id,
  name: i.Name,
  overview: i.Overview ?? "",
  rating: i.OfficialRating ?? "",
  year: i.ProductionYear,
  type: i.Type,
  revision: revision(i),
});
const failure = (status, message) =>
  Object.assign(new Error(message), { status });
export async function veilAdmin(req, res, { server, authorization }) {
  const send = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  const url = new URL(req.url, "http://localhost");
  const action = req.method + " " + url.pathname.slice("/jf/veil/".length);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  async function call(path, method = "GET", payload) {
    const r = await fetch(server + path, {
      method,
      redirect: "error",
      headers: {
        Authorization: authorization,
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]),
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!r.ok) {
      await r.body?.cancel();
      throw failure(
        r.status,
        r.status === 403
          ? "Jellyfin denied access."
          : r.status === 401
            ? "Sign in again."
            : path.startsWith("/QuickConnect/Authorize")
              ? "The code was rejected or expired."
              : "Jellyfin request failed (" + r.status + ").",
      );
    }
    const data = await r.text();
    return data ? JSON.parse(data) : null;
  }
  try {
    if (req.headers["x-veil"] !== "1") throw failure(403, "Invalid request.");
    const me = await call("/Users/Me");
    if (!me?.Id) throw failure(401, "Sign in again.");
    const admin = me.Policy?.IsAdministrator === true;
    if (action === "GET account")
      return send(200, {
        admin,
        web: server + "/web/index.html",
        user: me.Name,
      });
    let input = {};
    if (req.method === "POST") {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65536) throw failure(413, "Request too large.");
      }
      try {
        input = JSON.parse(raw);
      } catch {
        throw failure(400, "Invalid request.");
      }
      if (!input || input.account !== me.Id)
        throw failure(409, "Account changed. Reload VEIL.");
    }
    if (action === "GET quick")
      return send(200, {
        enabled: (await call("/QuickConnect/Enabled")) === true,
      });
    if (action === "POST quick") {
      if (typeof input.code !== "string" || !/^\d{6}$/.test(input.code))
        throw failure(400, "Enter the six-digit code.");
      const ok = await call(
        "/QuickConnect/Authorize?" +
          new URLSearchParams({ code: input.code, userId: me.Id }),
        "POST",
      );
      if (ok !== true)
        throw failure(
          400,
          "Code rejected. Request a new code on the other device.",
        );
      return send(200, { ok: true });
    }
    if (!admin) throw failure(403, "Administrator access required.");
    if (action === "GET dashboard") {
      const [system, sessions, users, tasks] = await Promise.all([
        call("/System/Info"),
        call("/Sessions"),
        call("/Users"),
        call("/ScheduledTasks"),
      ]);
      return send(200, {
        name: system.ServerName,
        version: system.Version,
        users: users.length,
        sessions: sessions
          .filter((x) => x.UserName)
          .map((x) => ({
            user: x.UserName,
            device: x.DeviceName,
            client: x.Client,
            title: x.NowPlayingItem?.Name,
            paused: x.PlayState?.IsPaused,
            last: x.LastActivityDate,
          })),
        tasks: tasks
          .filter((x) => !x.IsHidden)
          .map((x) => ({
            id: x.Id,
            name: x.Name,
            state: x.State,
            progress: x.CurrentProgressPercentage,
            result: x.LastExecutionResult?.Status,
          })),
      });
    }
    if (action === "POST scan") {
      await call("/Library/Refresh", "POST");
      return send(200, { ok: true });
    }
    if (action === "POST task") {
      if (
        typeof input.id !== "string" ||
        !/^([a-f\d]{32}|[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(input.id)
      )
        throw failure(400, "Invalid task ID.");
      await call("/ScheduledTasks/Running/" + input.id, "POST");
      return send(200, { ok: true });
    }
    if (action === "POST refresh-item") {
      const id = input.id;
      if (
        typeof id !== "string" ||
        !/^([a-f\d]{32}|[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(id)
      )
        throw failure(400, "Invalid media ID.");
      await call(
        "/Items/" +
          id +
          "/Refresh?MetadataRefreshMode=Default&ImageRefreshMode=Default",
        "POST",
      );
      return send(200, { ok: true });
    }
    if (action === "GET search") {
      const term = (url.searchParams.get("q") || "").trim().slice(0, 180);
      if (!term) return send(200, []);
      const data = await call(
        "/Items?" +
          new URLSearchParams({
            userId: me.Id,
            recursive: true,
            includeItemTypes: "Movie,Series,Episode,BoxSet,Video",
            searchTerm: term,
            limit: 40,
          }),
      );
      return send(
        200,
        data.Items.map((i) => ({
          id: i.Id,
          name: i.Name,
          year: i.ProductionYear,
          type: i.Type,
          series: i.SeriesName,
        })),
      );
    }
    if (action === "GET item" || action === "POST item") {
      const id = action === "GET item" ? url.searchParams.get("id") : input.id;
      if (
        typeof id !== "string" ||
        !/^([a-f\d]{32}|[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(id)
      )
        throw failure(400, "Invalid media ID.");
      const getItem = () =>
        call("/Items/" + id + "?userId=" + encodeURIComponent(me.Id));
      const item = await getItem();
      if (
        item.Id !== id ||
        !["Movie", "Series", "Episode", "BoxSet", "Video"].includes(item.Type)
      )
        throw failure(400, "Unsupported media item.");
      if (action === "GET item") return send(200, editable(item));
      if (input.revision !== revision(item))
        throw failure(
          409,
          "Metadata changed. Reopen this title before saving.",
        );
      if (
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 512 ||
        typeof input.overview !== "string" ||
        input.overview.length > 30000 ||
        typeof input.rating !== "string" ||
        input.rating.length > 64
      )
        throw failure(400, "Check the title, rating and summary.");
      // Jellyfin expects the complete DTO. Merge only editable values into a fresh
      // server copy, never into a partial DTO supplied by the browser.
      if (
        !Array.isArray(item.Genres) ||
        !Array.isArray(item.People) ||
        !item.ProviderIds
      )
        throw failure(
          409,
          "Incomplete metadata returned. Use Jellyfin Web to edit this title safely.",
        );
      item.Name = input.name.trim();
      if (input.overview !== (item.Overview ?? ""))
        item.Overview = input.overview;
      if (input.rating !== (item.OfficialRating ?? ""))
        item.OfficialRating = input.rating.trim() || null;
      await call("/Items/" + id, "POST", item);
      return send(200, editable(await getItem()));
    }
    throw failure(404, "Unknown action.");
  } catch (e) {
    if (!res.destroyed)
      send(e.status || 502, {
        error: e.status
          ? e.message
          : "Could not complete the request. Refresh to check the server state.",
      });
  }
}
