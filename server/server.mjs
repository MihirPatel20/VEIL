import {aetherAdmin} from "./aether-admin.mjs";
import { spawn } from "node:child_process";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const port = Number(process.env.PORT || 4317),
  host = "127.0.0.1:" + port;
const sessions = new Map();
const MIME_TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json",
};
const files = new Map();
const distDir = new URL("../dist", import.meta.url);
if (existsSync(distDir)) {
  const walk = (dir, prefix = "") => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const entryUrl = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir + "/");
      const relPath = prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        walk(entryUrl, relPath);
      } else {
        const type = MIME_TYPES[extname(entry.name)] || "application/octet-stream";
        const data = readFileSync(entryUrl);
        files.set(relPath === "/index.html" ? "/" : relPath, { type, data });
      }
    }
  };
  walk(distDir);
}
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
  /^\/(Items(?:\/Latest|\/[\w-]+(?:\/Images\/(?:Primary|Backdrop|Logo|Thumb)(?:\/\d+)?|\/Download|\/Similar)?)?|UserViews|UserItems\/Resume|Shows\/(?:NextUp|[\w-]+\/(?:Seasons|Episodes))|Users\/Me|UserImage|Users\/[\w-]+\/Images\/Primary|Videos\/[\w-]+\/[\w.\/-]+)$/i;
async function serve(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  const method = req.method;
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== "http://" + host) ||
    (!["GET", "HEAD"].includes(method) && req.headers["x-aether"] !== "1")
  )
    return json(res, 403, {});
  const url = new URL(req.url, "http://" + host);
  const file = files.get(url.pathname);
  if (file) {
    res.writeHead(200, { "Content-Type": file.type });
    return res.end(file.data);
  }
  const key = req.headers.cookie?.match(/(?:^|; )aether=([a-f0-9-]+)/)?.[1];
  const s = sessions.get(key);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const options = {
    method,
    redirect: "error",
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]),
  };
  if (url.pathname === "/login" && method === "POST") {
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
    if (!data.AccessToken || !data.User?.Id) throw Error();
    const id = randomUUID();
    sessions.delete(key);
    sessions.set(id, { ...session, token: data.AccessToken, last: Date.now() });
    res.setHeader(
      "Set-Cookie",
      "aether=" + id + "; HttpOnly; SameSite=Strict; Path=/",
    );
    return json(res, 200, data.User);
  }
  if (!s) return json(res, 401, { error: "Please sign in again." });
  s.last = Date.now();
  if (url.pathname === "/logout" && method === "POST") {
    sessions.delete(key);
    res.setHeader(
      "Set-Cookie",
      "aether=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/",
    );
    const result = await fetch(s.server + "/Sessions/Logout", {
      ...options,
      headers: { Authorization: auth(s) },
    }).catch(() => null);
    return json(res, 200, { revoked: !!result?.ok });
  }
  if (!url.pathname.startsWith("/jf/")) return json(res, 404, {});
  const path = url.pathname.slice(3);
  if (url.pathname.startsWith("/jf/aether/")) return aetherAdmin(req,res,{server:s.server,authorization:auth(s)});
  
  const allowed = ["GET", "HEAD"].includes(method)
    ? reads.test(path)
    : (["POST", "DELETE"].includes(method) &&
        /^\/User(Favorite|Played)Items\/[\w-]+$/.test(path)) ||
      (method === "POST" &&
        /^\/(Items\/[\w-]+\/PlaybackInfo|Sessions\/Playing(\/(Progress|Stopped))?)$/.test(
          path,
        )) ||
      (method === "DELETE" && path === "/Videos/ActiveEncodings");
  if (!allowed) return json(res, 403, {});
  const headers = { Authorization: auth(s) };
  if (req.headers.range) headers.Range = req.headers.range;
  if (method === "POST") {
    const data = await body(req);
    if (data) {
      headers["Content-Type"] = "application/json";
      options.body = data;
    }
  }
  const media = path.startsWith("/Videos/") || path.endsWith("/Download");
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
  .listen(port, "127.0.0.1", () => {
    console.log("VEIL running at http://" + host);
    if (process.platform === "win32" && process.argv.includes("--open"))
      spawn("explorer.exe", ["http://" + host], { stdio: "ignore" }).on(
        "error",
        () => console.log("Open the address above manually."),
      );
  });
