import { veilAdmin } from "./veil-admin.mjs";
import { detectLibraryTitles } from "./libraryArtwork.mjs";
import { offlineVideo } from "./offlineVideo.mjs";
import { spawn } from "node:child_process";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { loadStaticFiles } from "./staticFiles.mjs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { loadEnvFile } from "node:process";

// Load backend-only configuration from the project root, regardless of how
// VEIL is launched. Existing environment variables take precedence.
try {
  loadEnvFile(new URL("../.env", import.meta.url));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const port = Number(process.env.PORT || 4317),
  bindHost = process.env.HOST || "127.0.0.1",
  host = "127.0.0.1:" + port;
const extraHosts = (process.env.VEIL_HOSTS || "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);
const allowedHosts = new Set([
  host,
  "localhost:" + port,
  ...extraHosts.flatMap((h) => (h.includes(":") ? [h] : [h, h + ":" + port])),
]);
const sessions = new Map(),
  attempts = new Map();
function signedIn(res, key, session, data) {
  if (!data?.AccessToken || !data.User?.Id)
    return json(res, 502, { error: "Jellyfin did not return a session." });
  const id = randomUUID();
  sessions.delete(key);
  sessions.set(id, {
    ...session,
    userId: data.User.Id,
    token: data.AccessToken,
    last: Date.now(),
  });
  res.setHeader(
    "Set-Cookie",
    "veil=" + id + "; HttpOnly; SameSite=Strict; Path=/",
  );
  return json(res, 200, data.User);
}
const files = loadStaticFiles();
function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let data = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    data += part;
    if (data.length > 65536) throw Error("Too large");
  }
  return data;
}
function auth(s) {
  return (
    'MediaBrowser Client="VEIL", Device="Desktop Browser", DeviceId="' +
    s.device +
    '", Version="1.0.0"' +
    (s.token ? ', Token="' + s.token + '"' : "")
  );
}
function pathFor(s, raw) {
  const u = new URL(raw, s.server + "/");
  if (u.origin !== new URL(s.server).origin)
    throw Error("Unexpected media host");
  const prefix = new URL(s.server).pathname.replace(/\/$/, "");
  if (prefix && u.pathname.startsWith(prefix + "/"))
    u.pathname = u.pathname.slice(prefix.length);
  for (const k of [...u.searchParams.keys()])
    if (/^(api_key|access_token|token)$/i.test(k)) u.searchParams.delete(k);
  return u.pathname + u.search;
}
const reads =
  /^\/(Items(?:\/Latest|\/[\w-]+(?:\/Images\/(?:Primary|Backdrop|Logo|Thumb|Chapter)(?:\/\d+)?|\/Download|\/Similar|\/LocalTrailers|\/SpecialFeatures)?)?|Genres|Years|Studios|UserViews|UserItems\/Resume|Shows\/(?:NextUp|[\w-]+\/(?:Seasons|Episodes))|Users\/Me|UserImage|Users\/[\w-]+\/Images\/Primary|Videos\/[\w-]+\/[\w.\/-]+|DisplayPreferences\/usersettings|MediaSegments\/[\w-]+)$/i;
async function serve(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  const method = req.method;
  const reqHost = req.headers.host;
  const hostAllowed =
    reqHost &&
    (allowedHosts.has(reqHost) || /^[a-z0-9.-]+\.ts\.net(?::\d+)?$/i.test(reqHost));
  if (
    !hostAllowed ||
    (req.headers.origin &&
      req.headers.origin !== "http://" + reqHost &&
      req.headers.origin !== "https://" + reqHost) ||
    (!["GET", "HEAD"].includes(method) && req.headers["x-veil"] !== "1")
  )
    return json(res, 403, {});
  const url = new URL(req.url, "http://" + reqHost);
  const file = files.get(url.pathname);
  if (file) {
    res.writeHead(200, { "Content-Type": file.type });
    return res.end(file.data);
  }
  const key = req.headers.cookie?.match(/(?:^|; )veil=([a-f0-9-]+)/)?.[1];
  const s = sessions.get(key);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const options = {
    method,
    redirect: "error",
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]),
  };
  if (url.pathname === "/quick/poll" && method === "POST") {
    const { handle, cancel } = JSON.parse(await body(req));
    const pending = attempts.get(handle);
    if (!pending || pending.expires < Date.now())
      return json(res, 409, { error: "Code expired. Request another code." });
    if (cancel) {
      attempts.delete(handle);
      return json(res, 200, { cancelled: true });
    }
    if (pending.busy) return json(res, 409, { error: "Code in use." });
    const { session, secret } = pending;
    pending.busy = true;
    try {
      const headers = {
        Authorization: auth(session),
        "Content-Type": "application/json",
      };
      const check = await fetch(
        session.server +
          "/QuickConnect/Connect?" +
          new URLSearchParams({ secret }),
        { ...options, method: "GET", headers },
      );
      if (!check.ok) {
        attempts.delete(handle);
        return json(res, 400, { error: "Code expired. Request another code." });
      }
      if (!(await check.json()).Authenticated)
        return json(res, 200, { pending: true });
      if (!attempts.has(handle)) return json(res, 409, { error: "Cancelled." });
      attempts.delete(handle);
      const result = await fetch(
        session.server + "/Users/AuthenticateWithQuickConnect",
        { ...options, headers, body: JSON.stringify({ Secret: secret }) },
      );
      if (!result.ok)
        return json(res, 401, { error: "Quick Connect was declined." });
      return signedIn(res, key, session, await result.json());
    } finally {
      pending.busy = false;
    }
  }
  if (["/login", "/quick/start"].includes(url.pathname) && method === "POST") {
    const { server, username, password, device } = JSON.parse(await body(req));
    let u;
    try {
      u = new URL(server);
    } catch {}
    if (
      !u ||
      !["http:", "https:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !/^[\da-f-]{36}$/i.test(device)
    )
      return json(res, 400, {
        error: "Enter the server base URL including http:// or https://.",
      });
    const session = { server: u.href.replace(/\/+$/, ""), device };
    if (url.pathname === "/quick/start") {
      for (const [h, a] of attempts)
        if (a.expires < Date.now()) attempts.delete(h);
      if (attempts.size >= 30)
        return json(res, 429, {
          error: "Too many codes. Wait for one to expire.",
        });
      const result = await fetch(session.server + "/QuickConnect/Initiate", {
        ...options,
        headers: { Authorization: auth(session) },
      });
      if (!result.ok)
        return json(res, 400, {
          error: "Quick Connect unavailable. Check server settings.",
        });
      const { Code, Secret } = await result.json();
      if (!Code || !Secret)
        return json(res, 502, { error: "No code received." });
      const handle = randomUUID();
      attempts.set(handle, {
        session,
        secret: Secret,
        expires: Date.now() + 180000,
      });
      return json(res, 200, { code: Code, handle });
    }
    const response = await fetch(session.server + "/Users/AuthenticateByName", {
      ...options,
      headers: {
        Authorization: auth(session),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ Username: username, Pw: password }),
    });
    if (!response.ok)
      return json(res, response.status, {
        error:
          response.status === 401
            ? "Check your Jellyfin username and password."
            : "Jellyfin rejected sign-in (" +
              response.status +
              "). Check the base URL and account.",
      });
    const data = await response.json();
    return signedIn(res, key, session, data);
  }
  if (!s) return json(res, 401, { error: "Please sign in again." });
  s.last = Date.now();
  if (url.pathname === "/logout" && method === "POST") {
    sessions.delete(key);
    res.setHeader(
      "Set-Cookie",
      "veil=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/",
    );
    const result = await fetch(s.server + "/Sessions/Logout", {
      ...options,
      headers: { Authorization: auth(s) },
    }).catch(() => null);
    return json(res, 200, { revoked: !!result?.ok });
  }
  if (!url.pathname.startsWith("/jf/")) return json(res, 404, {});
  const path = url.pathname.slice(3);
  const offlineMatch = path.match(/^\/veil\/offline-video\/([a-f0-9-]{32,36})$/i);
  if (offlineMatch && method === "GET")
    return offlineVideo(req, res, { server: s.server, authorization: auth(s), userId: s.userId, device: s.device }, offlineMatch[1], url.searchParams, abort.signal);
  if (path === "/veil/library-artwork" && method === "GET") {
    try {
      return json(res, 200, await detectLibraryTitles(s, auth(s), options.signal));
    } catch {
      return json(res, 502, { error: "Library artwork analysis unavailable." });
    }
  }
  if (url.pathname.startsWith("/jf/veil/"))
    return veilAdmin(req, res, { server: s.server, authorization: auth(s) });

  const libraryRead =
    /^\/(?:Playlists\/[\w-]+\/Items|Shows\/Upcoming|Items\/Filters2|Items\/[\w-]+\/RemoteSearch\/Subtitles\/[a-z]{3}|LiveTv\/(?:Channels|Programs|Recordings|Timers|SeriesTimers)|Audio\/[\w-]+\/(?:stream|Lyrics))$/;
  const libraryPost =
    /^\/(?:Playlists|Collections|Collections\/[\w-]+\/Items|Playlists\/[\w-]+\/Items(?:\/[\w-]+\/Move\/\d+)?|Items\/[\w-]+\/RemoteSearch\/Subtitles\/[\w.-]+)$/;
  const membershipDelete = /^\/(?:Playlists|Collections)\/[\w-]+\/Items$/;
  const allowed = ["GET", "HEAD"].includes(method)
    ? reads.test(path) || libraryRead.test(path)
    : (method === "POST" && libraryPost.test(path)) ||
      (method === "DELETE" && membershipDelete.test(path)) ||
      (["POST", "DELETE"].includes(method) &&
        /^\/User(Favorite|Played)Items\/[\w-]+$/.test(path)) ||
      (method === "POST" &&
        /^\/(Items\/[\w-]+\/PlaybackInfo|UserItems\/[\w-]+\/UserData|Sessions\/Playing(\/(Progress|Stopped))?|DisplayPreferences\/usersettings|Users\/Configuration)$/.test(
          path,
        )) ||
      (method === "DELETE" && path === "/Videos/ActiveEncodings");
  if (!allowed) return json(res, 403, {});
  for (const k of [...url.searchParams.keys()]) {
    if (/^userId$/i.test(k) && url.searchParams.get(k) !== s.userId)
      return json(res, 403, {});
    if (/^(api_key|access_token|token)$/i.test(k)) return json(res, 400, {});
  }
  const headers = { Authorization: auth(s) };
  const operation = path.match(
    /^\/Playlists\/([\w-]+)\/Items(?:\/([\w-]+)\/Move\/\d+)?$/,
  );
  if (operation && (method === "DELETE" || operation[2])) {
    const entry = operation[2] || url.searchParams.get("entryIds");
    if (!entry || !/^[\w-]+$/.test(entry))
      return json(res, 400, { error: "Select a single playlist entry." });
    const fresh = await fetch(
      s.server +
        "/Playlists/" +
        operation[1] +
        "/Items?userId=" +
        encodeURIComponent(s.userId),
      { ...options, method: "GET", headers },
    );
    if (!fresh.ok)
      return json(res, fresh.status, { error: "Could not verify playlist." });
    const rows = (await fresh.json()).Items || [];
    if (rows.filter((x) => x.PlaylistItemId === entry).length !== 1)
      return json(res, 409, {
        error: "Playlist entry missing or ambiguous. Refresh the list.",
      });
    if (method === "DELETE") url.search = "?entryIds=" + entry;
  }
  if (req.headers.range) headers.Range = req.headers.range;
  if (method === "POST") {
    let data = await body(req);
    if (/^\/UserItems\/[\w-]+\/UserData$/.test(path)) {
      let input;
      try { input = JSON.parse(data); } catch { return json(res, 400, {}); }
      if (!input || input.PlaybackPositionTicks !== 0 || Object.keys(input).length !== 1)
        return json(res, 400, { error: "Only clearing the resume position is supported." });
      url.search = "?" + new URLSearchParams({ userId: s.userId });
      data = JSON.stringify({ PlaybackPositionTicks: 0 });
    }
    if (path === "/Playlists") {
      let input;
      try {
        input = JSON.parse(data);
      } catch {
        return json(res, 400, {});
      }
      if (
        !input?.Name?.trim() ||
        input.Name.length > 180 ||
        !Array.isArray(input.Ids) ||
        input.Ids.some((id) => !/^[\w-]+$/.test(id))
      )
        return json(res, 400, {});
      url.search = "";
      data = JSON.stringify({
        Name: input.Name.trim(),
        Ids: input.Ids,
        UserId: s.userId,
        IsPublic: false,
      });
    }
    if (data) {
      headers["Content-Type"] = "application/json";
      options.body = data;
    }
  }
  const media =
    path.startsWith("/Audio/") ||
    path.startsWith("/Videos/") ||
    path.endsWith("/Download");
  if (media) options.signal = abort.signal;
  if (path === "/Videos/ActiveEncodings") {
    if (!url.searchParams.get("playSessionId")) return json(res, 400, {});
    url.searchParams.set("deviceId", s.device);
  }
  const upstream = await fetch(s.server + path + url.search, {
    ...options,
    headers,
  });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return json(res, upstream.status, {
      error: "Jellyfin returned " + upstream.status + " for " + path,
    });
  }
  if (path.endsWith("/PlaybackInfo")) {
    const data = await upstream.json();
    for (const source of data.MediaSources || []) {
      if (source.TranscodingUrl)
        source.TranscodingUrl = "/jf" + pathFor(s, source.TranscodingUrl);
      delete source.DirectStreamUrl;
      for (const stream of source.MediaStreams || []) delete stream.DeliveryUrl;
    }
    return json(res, 200, data);
  }
  if (path.endsWith(".m3u8")) {
    const rewrite = (uri) => "/jf" + pathFor(s, new URL(uri, upstream.url));
    const playlist = (await upstream.text())
      .split(/\r?\n/)
      .map((line) =>
        !line || line.startsWith("#")
          ? line.replace(
              /URI="([^"]+)"/g,
              (_, uri) => 'URI="' + rewrite(uri) + '"',
            )
          : rewrite(line),
      )
      .join("\n");
    res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" });
    return res.end(playlist);
  }
  const type =
    upstream.headers.get("content-type") || "application/octet-stream";
  res.setHeader(
    "Content-Type",
    /html|svg|javascript/i.test(type) ? "application/octet-stream" : type,
  );
  for (const name of [
    "content-range",
    "accept-ranges",
    "content-length",
    "content-disposition",
    "last-modified",
  ]) {
    const value = upstream.headers.get(name);
    if (
      value &&
      !(name === "content-length" && upstream.headers.has("content-encoding"))
    )
      res.setHeader(name, value);
  }
  if (path.endsWith("/Download") && !res.hasHeader("content-disposition"))
    res.setHeader("Content-Disposition", "attachment");
  res.writeHead(upstream.status);
  if (!upstream.body) return res.end();
  await pipeline(Readable.fromWeb(upstream.body), res);
}
setInterval(() => {
  for (const [h, a] of attempts) if (a.expires < Date.now()) attempts.delete(h);
  for (const [id, s] of sessions)
    if (Date.now() - s.last > 86400000) sessions.delete(id);
}, 600000).unref();
http
  .createServer((req, res) =>
    serve(req, res).catch(() => {
      if (!res.headersSent)
        json(res, 502, {
          error:
            "Cannot reach Jellyfin. Check the server address, network and certificate.",
        });
      else res.destroy();
    }),
  )
  .listen(port, bindHost, () => {
    console.log("VEIL running at http://" + host);
    for (const h of extraHosts) {
      console.log("VEIL Tailscale URL: http://" + (h.includes(":") ? h : h + ":" + port));
    }
    if (process.platform === "win32" && process.argv.includes("--open"))
      spawn("explorer.exe", ["http://" + host], { stdio: "ignore" }).on(
        "error",
        () => console.log("Open the address above manually."),
      );
  });
