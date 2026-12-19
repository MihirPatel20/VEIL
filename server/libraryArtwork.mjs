import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const cacheDir = fileURLToPath(new URL("../.veil-cache/", import.meta.url));
const cacheFile = join(cacheDir, "library-artwork.json");
const maxEntries = 512;
const maxBytes = 6 * 1024 * 1024;
const pending = new Map();
const retryAfter = new Map();
let cachePromise;
let queue = Promise.resolve();
let worker;
let jobs = 0;
let idleTimer;
let initializationFailed = false;

function loadCache() {
  return cachePromise ??= readFile(cacheFile, "utf8")
    .then(JSON.parse)
    .then(data => new Map(Object.entries(data).filter(([, value]) => typeof value === "boolean").slice(-maxEntries)))
    .catch(() => new Map());
}

async function saveCache(cache) {
  while (cache.size > maxEntries) cache.delete(cache.keys().next().value);
  try {
    await mkdir(cacheDir, { recursive: true });
    const temp = cacheFile + ".tmp";
    await writeFile(temp, JSON.stringify(Object.fromEntries(cache)), "utf8");
    await rename(temp, cacheFile);
  } catch {
    // Keep the in-memory cache if the deployment directory is read-only.
  }
}

const normalize = value => String(value || "").normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function matchesTitle(data, name) {
  const expected = normalize(name);
  if (!expected) return false;
  const contains = text => {
    const actual = normalize(text);
    return (` ${actual} `).includes(` ${expected} `) ||
      actual.replaceAll(" ", "") === expected.replaceAll(" ", "");
  };
  // The whole-image confidence is often lowered by unrelated poster text.
  const lines = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
  return lines.some(line => line.confidence >= 45 && contains(line.text)) ||
    (data.confidence >= 45 && contains(data.text));
}

function centeredTitleImage(image) {
  const { PNG } = require("pngjs");
  const png = PNG.sync.read(image);
  // Jellyfin's generated labels are bright, centered text over dark artwork.
  const top = Math.floor(png.height * .33);
  const height = Math.max(1, Math.floor(png.height * .34));
  const output = new PNG({ width: png.width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < png.width; x++) {
      const src = ((y + top) * png.width + x) * 4;
      const dst = (y * output.width + x) * 4;
      const [r, g, b] = png.data.subarray(src, src + 3);
      const light = Math.min(r, g, b);
      const value = light > 155 && Math.max(r, g, b) - light < 85 ? 0 : 255;
      output.data[dst] = output.data[dst + 1] = output.data[dst + 2] = value;
      output.data[dst + 3] = 255;
    }
  }
  return PNG.sync.write(output);
}

async function releaseWorker() {
  if (!worker) return;
  const current = worker;
  worker = null;
  jobs = 0;
  await current.terminate().catch(() => {});
}

async function withTimeout(promise, milliseconds) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("OCR timed out")), milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function recognize(image, name) {
  clearTimeout(idleTimer);
  try {
    if (jobs >= 100) await releaseWorker();
    if (!worker) {
      if (initializationFailed) throw new Error("OCR unavailable until server restart");
      const { createWorker, PSM } = require("tesseract.js");
      const langPath = join(dirname(require.resolve("@tesseract.js-data/eng")), "4.0.0_best_int");
      let rejectStartup;
      const startupError = new Promise((_, reject) => { rejectStartup = reject; });
      const startup = createWorker("eng", 1, { langPath, cacheMethod: "none", errorHandler: rejectStartup });
      try {
        worker = await withTimeout(Promise.race([startup, startupError]), 30000);
      } catch (error) {
        initializationFailed = true;
        startup.then(late => late.terminate()).catch(() => {});
        throw error;
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    }
    jobs++;
    const { PSM } = require("tesseract.js");
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await withTimeout(worker.recognize(image, {}, { blocks: true, text: true }), 30000);
    if (matchesTitle(data, name)) return true;
    // Focus on the generated title if ordinary poster OCR missed it.
    let centered;
    try { centered = centeredTitleImage(image); } catch { return false; }
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    const { data: titleData } = await withTimeout(worker.recognize(centered, {}, { blocks: true, text: true }), 30000);
    if (process.env.VEIL_OCR_DEBUG === "1") {
      console.log("[VEIL OCR]", name, JSON.stringify({ text: data.text.trim(), confidence: data.confidence, centered: titleData.text.trim(), centeredConfidence: titleData.confidence }));
    }
    return matchesTitle(titleData, name);
  } catch (error) {
    await releaseWorker();
    throw error;
  } finally {
    idleTimer = setTimeout(() => {
      queue = queue.then(releaseWorker, releaseWorker);
    }, 60_000);
    idleTimer.unref?.();
  }
}

async function fetchArtwork(session, authorization, item) {
  const query = new URLSearchParams({ maxWidth: "960", maxHeight: "960", format: "png", quality: "90", tag: item.ImageTags.Primary });
  const response = await fetch(`${session.server}/Items/${encodeURIComponent(item.Id)}/Images/Primary?${query}`, {
    headers: { Authorization: authorization }, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("image/")) {
    await response.body?.cancel();
    throw new Error("Library artwork unavailable");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Library artwork too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function analyze(session, authorization, item) {
  const tag = item.ImageTags?.Primary;
  if (!tag || !item.Name || !/^[\w-]+$/.test(item.Id)) return false;
  // Do not persist server URLs, credentials or extracted text.
  const key = createHash("sha256").update(JSON.stringify([2, session.server, item.Id, tag, item.Name])).digest("hex");
  const cache = await loadCache();
  if (cache.has(key)) return cache.get(key);
  if (pending.has(key)) return pending.get(key);
  if ((retryAfter.get(key) || 0) > Date.now() || pending.size >= 64) return false;
  const job = queue.then(async () => {
    try {
      const image = await fetchArtwork(session, authorization, item);
      const result = await recognize(image, item.Name);
      console.log(`[VEIL OCR] ${item.Name}: ${result ? "embedded title detected" : "title not detected"}`);
      cache.set(key, result);
      await saveCache(cache);
      return result;
    } catch (error) {
      console.warn(`[VEIL OCR] ${item.Name}: ${error?.message || error}`);
      retryAfter.set(key, Date.now() + 300_000);
      while (retryAfter.size > maxEntries) retryAfter.delete(retryAfter.keys().next().value);
      return false;
    }
  });
  pending.set(key, job);
  queue = job.then(() => { pending.delete(key); });
  return job;
}

export async function detectLibraryTitles(session, authorization, signal) {
  // Only inspect the current user's visible libraries, never arbitrary item IDs.
  const response = await fetch(`${session.server}/UserViews?${new URLSearchParams({ userId: session.userId })}`, {
    headers: { Authorization: authorization }, redirect: "error", signal,
  });
  if (!response.ok) throw new Error("Could not load libraries");
  const { Items = [] } = await response.json();
  return Object.fromEntries(await Promise.all(Items.map(async item => [item.Id, {
    name: item.Name,
    tag: item.ImageTags?.Primary,
    containsTitle: await analyze(session, authorization, item),
  }])));
}
