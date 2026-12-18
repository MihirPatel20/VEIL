import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const files = ["src/App.jsx", "server/server.mjs"];
const backup = "backups/before-admin";
// Keep the original backup layout readable after moving the server.
const backupPath = (f) => backup + "/" + f.replace(/^server\//, "");
if (process.argv.includes("--restore")) {
  for (const f of files)
    if (!existsSync(backupPath(f))) throw Error("Backup unavailable.");
  for (const f of files) {
    if (f === "server/server.mjs") {
      const original = readFileSync(backupPath(f), "utf8");
      writeFileSync(
        f,
        original.replace('new URL("./dist"', 'new URL("../dist"'),
      );
    } else copyFileSync(backupPath(f), f);
  }
  console.log("Restored both original files. Rebuild and restart.");
  process.exit(0);
}
const [app, server] = files.map((f) => readFileSync(f, "utf8"));
const check = (test, msg) => {
  if (!test) throw Error(msg + " No project files changed. See docs/admin.md.");
};
const sidebar =
  app.includes("import { Shell }") && existsSync("src/components/Sidebar.jsx")
    ? readFileSync("src/components/Sidebar.jsx", "utf8")
    : app;
if (sidebar.includes("<AccountMenu") && /veilAdmin\(\s*req/.test(server)) {
  console.log("Already installed. Rebuild and restart.");
  process.exit(0);
}
check(
  !app.includes("AccountMenu") && !server.includes("veilAdmin"),
  "Existing or partial integration detected.",
);
const region = app.match(
  /function\s+Sidebar\s*\([^)]*\)\s*\{[\s\S]*?<\/aside>/,
)?.[0];
check(
  region && /\buser\b/.test(region) && /\blogout\b/.test(region),
  "Sidebar differs from expected structure.",
);
const old = region.match(
  /<div\s+className=["']menu["']\s*>[\s\S]*?<\/div>/,
)?.[0];
const setter = region.match(
  /\[\s*open\s*,\s*(\w+)\s*\]\s*=\s*(?:React\.)?useState\(false\)/,
)?.[1];
check(
  old &&
    setter &&
    old.includes("logout") &&
    old.includes("profile") &&
    old.includes("history"),
  "Could not identify the original profile menu.",
);
const target =
  server.match(/const\s+\w+\s*=\s*url\.pathname\.slice\(3\)\s*;?/)?.[0] ||
  server.match(/s\.last\s*=\s*Date\.now\(\)\s*;?/)?.[0];
check(
  target &&
    server.includes("auth(s)") &&
    /const\s+s\s*=\s*sessions\.get\(/.test(server) &&
    server.indexOf(target) > server.indexOf("sessions.get(") &&
    /if\s*\(!s\)/.test(server.slice(0, server.indexOf(target))),
  "Could not identify the authenticated proxy route.",
);
for (const f of [
  "server/veil-admin.mjs",
  "src/components/AccountMenu.jsx",
  "src/styles/account-menu.css",
])
  check(existsSync(f), "Missing " + f);
const updatedApp =
  'import AccountMenu from "./components/AccountMenu.jsx";\n' +
  app.replace(region, () =>
    region.replace(
      old,
      () =>
        "<AccountMenu user={user} logout={logout} close={()=>" +
        setter +
        "(false)} />",
    ),
  );
const updatedServer =
  'import {veilAdmin} from "./veil-admin.mjs";\n' +
  server.replace(
    target,
    () =>
      target +
      '\n  if (url.pathname.startsWith("/jf/veil/")) return veilAdmin(req,res,{server:s.server,authorization:auth(s)});\n  ',
  );
const checked = spawnSync(
  process.execPath,
  ["--check", "--input-type=module"],
  { input: updatedServer, encoding: "utf8" },
);
check(checked.status === 0, "Server syntax check failed.");
check(
  !files.some((f) => existsSync(backupPath(f))),
  "Existing backup found. Move the backup aside before reinstalling.",
);
mkdirSync(backup + "/src", { recursive: true });
for (const f of files) copyFileSync(f, backupPath(f));
try {
  writeFileSync(files[0], updatedApp);
  writeFileSync(files[1], updatedServer);
} catch (e) {
  for (const f of files) copyFileSync(backupPath(f), f);
  throw e;
}
console.log(
  "Account tools installed. Originals saved under " +
    backup +
    ". Run npm run build then npm start.",
);
