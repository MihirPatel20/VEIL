import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
const presets = { "1080": 5000000, "720": 2500000, "480": 1000000 };
const fail = (status, message) => Object.assign(new Error(message), { status });

// A narrow, authenticated download route. All decisions about allowed items,
// tracks and the upstream URL are made from Jellyfin's actual metadata.
export async function offlineVideo(req, res, { server, authorization, userId, device }, id, query, signal) {
  let transcodeSession;
  const sendError = (status, message) => {
    if (!res.headersSent && !res.destroyed) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: message }));
    } else if (!res.destroyed) res.destroy();
  };
  async function get(path) {
    const response = await fetch(server + path, { headers: { Authorization: authorization }, redirect: "error", signal });
    if (!response.ok) { await response.body?.cancel(); throw fail(response.status, "Jellyfin denied the download request."); }
    return response.json();
  }
  try {
    if (req.headers["x-veil"] !== "1") throw fail(403, "Invalid download request.");
    let sameServer = false;
    try { sameServer = new URL(query.get("server")).href.replace(/\/+$/, "") === new URL(server).href.replace(/\/+$/, ""); } catch {}
    if (!sameServer || query.get("account") !== userId) throw fail(409, "The active Jellyfin account or server changed. Sign in again.");
    const quality = query.get("quality") || "original";
    if (quality !== "original" && !Object.hasOwn(presets, quality)) throw fail(400, "Invalid download quality.");
    const me = await get("/Users/Me");
    if (me.Id !== userId || me.Policy?.EnableContentDownloading !== true) throw fail(403, "Downloads are disabled for this account.");
    const item = await get("/Items/" + id + "?" + new URLSearchParams({ userId, fields: "MediaSources,MediaStreams" }));
    if (item.Id !== id || item.IsMissing || item.LocationType === "Virtual" || !(["Movie", "Episode", "Video", "MusicVideo"].includes(item.Type) || item.MediaType === "Video"))
      throw fail(400, "Select an available video.");
    let path = `/Items/${id}/Download`;
    const headers = { Authorization: authorization };
    if (quality === "original") {
      if (req.headers.range) headers.Range = req.headers.range;
      if (req.headers["if-range"]) headers["If-Range"] = req.headers["if-range"];
    } else {
      if (me.Policy?.EnableVideoPlaybackTranscoding === false) throw fail(403, "Video transcoding is disabled for this account.");
      const source = item.MediaSources?.find(x => x.Id === query.get("source")) || item.MediaSources?.[0];
      if (!source || (query.get("source") && source.Id !== query.get("source"))) throw fail(400, "Video version is unavailable.");
      const streams = source.MediaStreams || item.MediaStreams || [];
      function track(name, kind) {
        const raw = query.get(name);
        if (raw == null || raw === "") return undefined;
        const index = Number(raw);
        if (kind === "Subtitle" && index === -1) return -1;
        if (!Number.isInteger(index) || !streams.some(s => s.Type === kind && s.Index === index)) throw fail(400, "The selected track is unavailable.");
        return index;
      }
      const audio = track("audio", "Audio"), subtitle = track("subtitle", "Subtitle") ?? -1;
      transcodeSession = randomUUID().replaceAll("-", "");
      const options = new URLSearchParams({
        userId, mediaSourceId: source.Id, deviceId: device, playSessionId: transcodeSession,
        static: "false", videoCodec: "h264", audioCodec: "aac", maxHeight: quality,
        videoBitRate: String(presets[quality]), audioBitRate: "128000", maxAudioChannels: "2",
        allowVideoStreamCopy: "false", allowAudioStreamCopy: "false", enableAutoStreamCopy: "false",
        requireAvc: "true", subtitleStreamIndex: String(subtitle), context: "Static",
      });
      if (audio !== undefined) options.set("audioStreamIndex", String(audio));
      if (subtitle >= 0) options.set("subtitleMethod", "Encode");
      path = `/Videos/${id}/stream.mp4?${options}`;
    }
    const response = await fetch(server + path, { headers, redirect: "error", signal });
    if (!response.ok) { await response.body?.cancel(); throw fail(response.status, `Jellyfin could not prepare the video (${response.status}).`); }
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    if (!response.body || /(?:json|html|text\/)/i.test(contentType)) { await response.body?.cancel(); throw fail(502, "Jellyfin returned no video data."); }
    res.setHeader("Content-Type", quality === "original" ? contentType : "video/mp4");
    for (const name of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const value = response.headers.get(name);
      if (value != null && !(name === "content-length" && response.headers.has("content-encoding"))) res.setHeader(name, value);
    }
    res.writeHead(response.status);
    await pipeline(Readable.fromWeb(response.body), res);
  } catch (error) {
    if (!signal.aborted) sendError(error.status || 502, error.status ? error.message : "Video download failed. Check the Jellyfin connection.");
  } finally {
    if (transcodeSession) await fetch(server + "/Videos/ActiveEncodings?" + new URLSearchParams({ deviceId: device, playSessionId: transcodeSession }), {
      method: "DELETE", headers: { Authorization: authorization }, redirect: "error", signal: AbortSignal.timeout(5000),
    }).then(r => r.body?.cancel()).catch(() => {});
  }
}
