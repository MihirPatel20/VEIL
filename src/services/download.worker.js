let controller;
let pauseRequested = false;
self.onmessage = async ({ data }) => {
  if (data.action === "pause") { pauseRequested = true; controller?.abort(); return; }
  if (data.action !== "start" || controller) return;
  const { record } = data;
  controller = new AbortController();
  const signal = controller.signal;
  let offset = 0, total = null, validator = record.validator || "", mime = record.mime || "";
  let handle, writer, sync, reader;
  let lastUpdate = 0, lastFlush = 0;
  const update = (type, extra = {}) => self.postMessage({ type, bytes: offset, total, validator, mime, ...extra });
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("veil-downloads", { create: true });
    handle = await dir.getFileHandle(record.file, { create: true });
    offset = record.quality === "original" ? (await handle.getFile()).size : 0;
    // A transcoder produces a new byte stream on each request; only original
    // files can safely resume from a previous byte offset.
    const headers = { "X-Veil": "1" };
    if (offset) {
      headers.Range = `bytes=${offset}-`;
      if (validator) headers["If-Range"] = validator;
    }
    const [server, account] = JSON.parse(record.scope);
    const query = new URLSearchParams({ quality: record.quality, account, server });
    for (const name of ["source", "audio", "subtitle"]) if (record[name] != null && record[name] !== "") query.set(name, record[name]);
    const request = () => fetch(`/jf/veil/offline-video/${encodeURIComponent(record.item.Id)}?${query}`, { headers, signal, cache: "no-store" });
    let response = await request();
    if (offset && response.status === 416) {
      await response.body?.cancel(); delete headers.Range; delete headers["If-Range"]; offset = 0;
      response = await request();
    }
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || `Download failed (${response.status}).`);
    }
    if (!response.body) throw new Error("No video was received.");
    if (response.status === 206) {
      const range = response.headers.get("content-range")?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/i);
      if (!range || Number(range[1]) !== offset) throw new Error("The server returned an invalid resume range. Delete and download again.");
      total = range[3] === "*" ? null : Number(range[3]);
      if (record.total && total && record.total !== total) {
        await response.body.cancel(); throw new Error("The original file changed. Delete and download it again.");
      }
    } else {
      offset = 0;
      const size = response.headers.get("content-length");
      total = size && Number(size) > 0 ? Number(size) : null;
    }
    validator = response.headers.get("etag") || response.headers.get("last-modified") || "";
    const container = (record.container || "").split(",")[0].toLowerCase();
    const fallbackMime = { mkv: "video/x-matroska", webm: "video/webm", mov: "video/quicktime", avi: "video/x-msvideo", ts: "video/mp2t" }[container] || "video/mp4";
    const declared = response.headers.get("content-type");
    mime = record.quality === "original" ? (declared?.startsWith("video/") ? declared : fallbackMime) : "video/mp4";
    if (handle.createSyncAccessHandle) {
      sync = await handle.createSyncAccessHandle();
      sync.truncate(offset);
    } else {
      writer = await handle.createWritable({ keepExistingData: offset > 0 });
      await writer.truncate(offset);
      await writer.seek(offset);
    }
    reader = response.body.getReader();
    update("progress");
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (sync) {
        let written = 0;
        while (written < value.byteLength) {
          const n = sync.write(value.subarray(written), { at: offset + written });
          if (!n) throw new Error("Device storage write failed.");
          written += n;
        }
      } else await writer.write(value);
      offset += value.byteLength;
      const now = Date.now();
      if (sync && offset - lastFlush > 8 * 1024 * 1024) { sync.flush(); lastFlush = offset; }
      if (now - lastUpdate >= 500) { update("progress"); lastUpdate = now; }
    }
    if (!offset || (total != null && total !== offset)) throw new Error("The video transfer ended before completion.");
    if (sync) { sync.flush(); sync.close(); sync = null; }
    if (writer) { await writer.close(); writer = null; }
    update("complete", { total: offset });
  } catch (error) {
    // Preserve only bytes actually committed to OPFS when paused/failed.
    try { if (sync) { sync.flush(); sync.close(); sync = null; } } catch {}
    try { if (writer) { await writer.close(); writer = null; } } catch {}
    try { if (handle) offset = (await handle.getFile()).size; } catch {}
    update(pauseRequested ? "paused" : "failed", { error: pauseRequested ? "" : error.message || "Download failed." });
  } finally {
    try { await reader?.cancel(); } catch {}
    controller = null;
  }
};
