// Called after VEIL has verified the local session. Never accept an upstream
// server, user id, token or Jellyfin path from an incoming admin request.
import { createHash } from "node:crypto";
import { regeneratePlaylistPoster } from "./playlistPoster.mjs";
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
    if (action === "POST password") {
      if (
        typeof input.current !== "string" ||
        typeof input.next !== "string" ||
        !input.next ||
        input.next === input.current
      )
        throw failure(400, "Enter a different password.");
      await call(
        "/Users/Password?userId=" + encodeURIComponent(me.Id),
        "POST",
        { CurrentPw: input.current, NewPw: input.next, ResetPassword: false },
      );
      return send(200, { ok: true });
    }
    if (action === "POST rename-playlist") {
      if (
        !/^[a-f0-9-]{32,36}$/i.test(input.id) ||
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 180
      )
        throw failure(400, "Invalid playlist or name.");
      const path = "/Playlists/" + input.id;
      const current = await call(path);
      if (current.UserId && current.UserId !== me.Id && !admin)
        throw failure(403, "Owner access required.");
      await call(path, "POST", { Name: input.name.trim() });
      const updated = await call("/Items/" + input.id + "?userId=" + me.Id);
      if (updated.Name !== input.name.trim())
        throw failure(409, "Could not verify the updated name.");
      return send(200, { ok: true });
    }
    if (action === "POST offline-progress") {
      const stamp = Date.parse(input.updatedAt);
      if (typeof input.id !== "string" || !/^[a-f0-9-]{32,36}$/i.test(input.id) ||
          !Number.isSafeInteger(input.positionTicks) || input.positionTicks < 0 ||
          typeof input.completed !== "boolean" || !Number.isFinite(stamp) || stamp > Date.now() + 300000)
        throw failure(400, "Invalid offline playback progress.");
      const item = await call("/Items/" + input.id + "?" + new URLSearchParams({ userId: me.Id }));
      if (item.Id !== input.id || !(["Movie", "Episode", "Video", "MusicVideo"].includes(item.Type) || item.MediaType === "Video"))
        throw failure(400, "Video is unavailable.");
      const latest = Date.parse(item.UserData?.LastPlayedDate || "");
      if (Number.isFinite(latest) && latest > stamp) return send(200, { ok: true, skipped: true });
      const duration = Number(item.RunTimeTicks) || 0;
      await call("/UserItems/" + input.id + "/UserData?" + new URLSearchParams({ userId: me.Id }), "POST", {
        PlaybackPositionTicks: input.completed ? 0 : Math.min(input.positionTicks, duration || input.positionTicks),
        LastPlayedDate: new Date(stamp).toISOString(),
        ...(input.completed ? { Played: true } : {}),
      });
      return send(200, { ok: true });
    }
    if (action === "POST regenerate-playlist-poster") {
      if (typeof input.id !== "string" || !/^[a-f0-9-]{32,36}$/i.test(input.id))
        throw failure(400, "Invalid playlist.");
      const item = await call("/Items/" + input.id + "?" + new URLSearchParams({ userId: me.Id }));
      if (item?.Type !== "Playlist") throw failure(400, "Select a playlist.");
      // Jellyfin's playlist-users endpoint is owner-only. Check using the
      // caller's session, never the privileged image-upload credential.
      try {
        const shares = await call("/Playlists/" + input.id + "/Users");
        if (!Array.isArray(shares)) throw failure(403, "Playlist ownership could not be verified.");
      } catch (e) {
        if (e.status === 403 || e.status === 404)
          throw failure(403, "Only the playlist owner can regenerate its poster.");
        throw e;
      }
      let uploadToken;
      if (!admin) {
        // Credentials are explicitly tied to one Jellyfin URL because VEIL
        // supports sign-in to different servers. Never forward a key elsewhere.
        const configuredServer = process.env.VEIL_JELLYFIN_SERVER?.trim();
        const configuredKey = process.env.VEIL_JELLYFIN_API_KEY?.trim();
        const normalize = (value) => new URL(value).href.replace(/\/+$/, "");
        let matches = false;
        try { matches = !!configuredServer && normalize(configuredServer) === normalize(server); } catch {}
        if (!matches || !configuredKey)
          throw failure(403, "Ask the VEIL administrator to configure the Jellyfin poster API key for this server.");
        uploadToken = configuredKey;
      }
      const rows = await call("/Playlists/" + input.id + "/Items?" + new URLSearchParams({ userId: me.Id }));
      const count = await regeneratePlaylistPoster({ server, authorization, uploadToken, id: input.id, items: rows?.Items || [], signal: abort.signal });
      return send(200, { ok: true, count });
    }
    if (!admin) throw failure(403, "Administrator access required.");
    if (action === "POST create-user") {
      if (
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 100 ||
        typeof input.password !== "string" ||
        !input.password
      )
        throw failure(400, "Enter a name and initial password.");
      const created = await call("/Users/New", "POST", {
        Name: input.name.trim(),
        Password: input.password,
      });
      if (!created?.Id)
        throw failure(502, "Creation unconfirmed. Refresh users.");
      return send(200, { ok: true });
    }
    const permissions = [
      "EnableMediaPlayback",
      "EnableContentDownloading",
      "EnableVideoPlaybackTranscoding",
      "EnableAudioPlaybackTranscoding",
      "EnableLiveTvAccess",
      "EnableLiveTvManagement",
      "EnableRemoteAccess",
      "EnableAllFolders",
    ];
    if (action === "GET permissions" || action === "POST permissions") {
      const id =
        action === "GET permissions" ? url.searchParams.get("id") : input.id;
      if (!/^[a-f0-9-]{32,36}$/i.test(id) || id === me.Id)
        throw failure(400, "Select a different account.");
      const target = await call("/Users/" + id);
      if (target.Id !== id || !target.Policy || target.Policy.IsAdministrator)
        throw failure(403, "Only non-admin profiles can be edited.");
      const policy = target.Policy;
      const rev = createHash("sha256")
        .update(JSON.stringify(policy))
        .digest("hex");
      const folders = (await call("/Library/VirtualFolders"))
        .filter((f) => f.ItemId)
        .map((f) => ({ id: f.ItemId, name: f.Name }));
      if (action === "GET permissions")
        return send(200, {
          rev,
          folders,
          enabled: policy.EnabledFolders || [],
          flags: Object.fromEntries(
            permissions.map((k) => [k, policy[k] === true]),
          ),
        });
      if (input.rev !== rev)
        throw failure(409, "Policy changed. Reopen permissions.");
      if (
        !Array.isArray(input.enabled) ||
        input.enabled.some((v) => !folders.some((f) => f.id === v)) ||
        permissions.some((k) => typeof input.flags?.[k] !== "boolean")
      )
        throw failure(400, "Invalid permissions.");
      for (const k of permissions) policy[k] = input.flags[k];
      policy.EnabledFolders = input.enabled;
      await call("/Users/" + id + "/Policy", "POST", policy);
      return send(200, { ok: true });
    }
    if (action === "POST library") {
      if (
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 100 ||
        /[\\/]/.test(input.name) ||
        ![
          "movies",
          "tvshows",
          "music",
          "books",
          "homevideos",
          "musicvideos",
        ].includes(input.kind) ||
        typeof input.path !== "string" ||
        !input.path.trim()
      )
        throw failure(400, "Check the library name, type and server folder.");
      const q = new URLSearchParams({
        name: input.name.trim(),
        collectionType: input.kind,
        refreshLibrary: "false",
      });
      await call("/Library/VirtualFolders?" + q, "POST", {
        LibraryOptions: { PathInfos: [{ Path: input.path.trim() }] },
      });
      return send(200, { ok: true });
    }
    if (action === "POST library-options") {
      const folder = (await call("/Library/VirtualFolders")).find(
        (x) => x.ItemId && x.ItemId === input.id && x.Name === input.name,
      );
      if (!folder?.LibraryOptions || typeof input.monitor !== "boolean")
        throw failure(409, "Library changed. Reload and try again.");
      await call("/Library/VirtualFolders/LibraryOptions", "POST", {
        Id: folder.ItemId,
        LibraryOptions: {
          ...folder.LibraryOptions,
          EnableRealtimeMonitor: input.monitor,
        },
      });
      return send(200, { ok: true });
    }
    if (action === "GET inventory") {
      const sections = {
        users: [
          "/Users",
          (x) => ({
            id: !x.Policy?.IsAdministrator && x.Id !== me.Id ? x.Id : null,
            title: x.Name,
            detail: [
              x.Policy?.IsAdministrator ? "Administrator" : "User",
              x.Policy?.IsDisabled ? "Disabled" : "Enabled",
              x.Policy?.EnableAllFolders
                ? "All libraries"
                : "Selected libraries",
            ].join(" · "),
          }),
        ],
        devices: [
          "/Devices",
          (x) => ({
            title: x.Name || x.AppName,
            detail: [x.AppName, x.AppVersion, x.LastUserName]
              .filter(Boolean)
              .join(" · "),
          }),
        ],
        plugins: [
          "/Plugins",
          (x) => ({ title: x.Name, detail: [x.Version, x.Status].join(" · ") }),
        ],
        activity: [
          "/System/ActivityLog/Entries?limit=40",
          (x) => ({ title: x.Name, detail: x.Date }),
        ],
        libraries: [
          "/Library/VirtualFolders",
          (x) => ({
            id: x.ItemId,
            monitor: x.LibraryOptions?.EnableRealtimeMonitor,
            title: x.Name,
            detail: x.CollectionType || "Mixed",
          }),
        ],
        logs: [
          "/System/Logs",
          (x) => ({
            title: x.Name,
            detail: Math.ceil((x.Size || 0) / 1024) + " KB",
          }),
        ],
      };
      const key = url.searchParams.get("section");
      if (!Object.hasOwn(sections, key))
        throw failure(400, "Unknown inventory section.");
      const [path, project] = sections[key];
      const result = await call(path);
      return send(200, (result.Items || result).map(project));
    }
    if (action === "POST session") {
      const current = (await call("/Sessions")).find(
        (s) => s.Id === input.id && s.UserId === input.owner,
      );
      if (!current || !current.Id || !/^[a-z0-9-]+$/i.test(current.Id))
        throw failure(409, "Session changed. Refresh the dashboard.");
      const prefix = "/Sessions/" + current.Id;
      if (input.command === "stop") {
        if (!input.item || current.NowPlayingItem?.Id !== input.item)
          throw failure(409, "Playback changed. Refresh the dashboard.");
        await call(prefix + "/Playing/Stop", "POST");
      } else if (
        input.command === "message" &&
        typeof input.text === "string" &&
        input.text.trim() &&
        input.text.length <= 300
      ) {
        await call(prefix + "/Message", "POST", {
          Header: "VEIL",
          Text: input.text.trim(),
          TimeoutMs: 8000,
        });
      } else throw failure(400, "Invalid session command.");
      return send(200, { ok: true });
    }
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
            id: x.Id,
            owner: x.UserId,
            item: x.NowPlayingItem?.Id,
            remote: x.SupportsRemoteControl,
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
        !/^([a-f\d]{32}|[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(
          input.id,
        )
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
