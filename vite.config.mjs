import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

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
  plugins: [react()],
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
