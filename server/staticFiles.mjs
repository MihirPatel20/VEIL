import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const MIME_TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

export function loadStaticFiles() {
  const files = new Map();
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  function walk(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      const url = prefix + "/" + entry.name;
      if (entry.isDirectory()) {
        walk(file, url);
        continue;
      }
      files.set(url === "/index.html" ? "/" : url, {
        type: MIME_TYPES[extname(entry.name)] ?? "application/octet-stream",
        data: readFileSync(file),
      });
    }
  }
  if (existsSync(dist)) walk(dist, "");
  return files;
}
