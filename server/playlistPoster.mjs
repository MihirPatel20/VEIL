import pngjs from "pngjs";

const { PNG } = pngjs;
const active = new Set();
const validId = id => typeof id === "string" && /^[a-f0-9-]{32,36}$/i.test(id);
const error = (status, message) => Object.assign(new Error(message), { status });
const width = 600, height = 900;

async function poster(server, authorization, id, signal) {
  const query = new URLSearchParams({ format: "png", maxWidth: "600", maxHeight: "900" });
  const response = await fetch(`${server}/Items/${id}/Images/Primary?${query}`, {
    headers: { Authorization: authorization }, redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok || !response.body) { await response.body?.cancel(); return null; }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 6 * 1024 * 1024) return null;
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  if (data.length < 24 || data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
  if (!w || !h || w * h > 4_000_000) return null;
  return PNG.sync.read(data);
}

function cover(canvas, image, box) {
  const [left, top, w, h] = box;
  const scale = Math.max(w / image.width, h / image.height);
  const offsetX = (image.width - w / scale) / 2;
  const offsetY = (image.height - h / scale) / 2;
  for (let y = 0; y < h; y++) {
    const sourceY = Math.min(image.height - 1, Math.floor(offsetY + y / scale));
    for (let x = 0; x < w; x++) {
      const sourceX = Math.min(image.width - 1, Math.floor(offsetX + x / scale));
      const from = (sourceY * image.width + sourceX) * 4;
      const to = ((top + y) * canvas.width + left + x) * 4;
      image.data.copy(canvas.data, to, from, from + 4);
    }
  }
}

export async function regeneratePlaylistPoster({ server, authorization, uploadToken, id, items, signal }) {
  const key = `${server}/${id}`;
  if (active.has(key)) throw error(409, "This playlist poster is already being regenerated.");
  if (active.size >= 3) throw error(429, "Please wait for another poster to finish.");
  active.add(key);
  try {
    // Episodes from the same series contribute one series poster, not duplicates.
    const ids = [...new Set(items.map(item => item.SeriesId || item.Id).filter(validId))].slice(0, 24);
    const images = [];
    for (const candidate of ids) {
      if (signal.aborted) throw error(499, "Poster generation cancelled.");
      try {
        const image = await poster(server, authorization, candidate, signal);
        if (image) images.push(image);
      } catch { /* A missing or unreadable poster does not prevent the collage. */ }
      if (images.length === 4) break;
    }
    if (!images.length) throw error(400, "No usable artwork was found in this playlist.");
    if (signal.aborted) throw error(499, "Poster generation cancelled.");
    const halfW = width / 2, halfH = height / 2;
    const layouts = {
      1: [[0, 0, width, height]],
      2: [[0, 0, halfW, height], [halfW, 0, halfW, height]],
      3: [[0, 0, halfW, halfH], [halfW, 0, halfW, halfH], [0, halfH, width, halfH]],
      4: [[0, 0, halfW, halfH], [halfW, 0, halfW, halfH], [0, halfH, halfW, halfH], [halfW, halfH, halfW, halfH]],
    };
    const canvas = new PNG({ width, height });
    images.forEach((image, index) => cover(canvas, image, layouts[images.length][index]));
    const upload = await fetch(`${server}/Items/${id}/Images/Primary`, {
      method: "POST", redirect: "error",
      headers: {
        Authorization: uploadToken
          ? `MediaBrowser Token=${JSON.stringify(uploadToken)}`
          : authorization,
        "Content-Type": "image/png",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      body: PNG.sync.write(canvas).toString("base64"),
    });
    await upload.body?.cancel();
    if (uploadToken && upload.status === 401)
      throw error(502, "Jellyfin could not authenticate the poster API key (401). Check the key and restart VEIL.");
    if (uploadToken && upload.status === 403)
      throw error(502, "Jellyfin authenticated the request but denied the poster upload (403). Check server artwork permissions.");
    if (!upload.ok) throw error(upload.status, `Jellyfin could not save the playlist poster (${upload.status}).`);
    return images.length;
  } finally {
    active.delete(key);
  }
}
