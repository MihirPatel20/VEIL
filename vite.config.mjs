import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

function offlineShell() {
  return {
    name: "veil-offline-shell",
    apply: "build",
    writeBundle(output) {
      const dir = resolve(output.dir || "dist");
      const assets = ["/"];
      const hash = createHash("sha256");
      function walk(folder, prefix = "") {
        for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          const path = prefix + "/" + entry.name;
          const absolute = resolve(folder, entry.name);
          if (entry.isDirectory()) walk(absolute, path);
          else if (path !== "/sw.js" && !path.endsWith(".map")) {
            if (path !== "/index.html") assets.push(path);
            hash.update(path).update(readFileSync(absolute));
          }
        }
      }
      walk(dir);
      const source = readFileSync(new URL("./public/sw.js", import.meta.url), "utf8");
      const version = hash.update(source).digest("hex").slice(0, 16);
      writeFileSync(resolve(dir, "sw.js"), source.replace("__VEIL_OFFLINE_BUILD__", version).replace("/* __VEIL_OFFLINE_ASSETS__ */ []", JSON.stringify(assets)));
    },
  };
}

const proxyTarget = {
  target: "http://127.0.0.1:4317",
  changeOrigin: true,
  headers: {
    Origin: "http://127.0.0.1:4317",
  },
};

const proxy = {
  "/login": proxyTarget,
  "/quick": proxyTarget,
  "/logout": proxyTarget,
  "/jf": proxyTarget,
};

export default defineConfig({
  plugins: [react(), offlineShell()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: ["rog-strix.tail1aac07.ts.net"],
    proxy,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: ["rog-strix.tail1aac07.ts.net"],
    proxy,
  },
});
