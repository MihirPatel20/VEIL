import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const dir = mkdtempSync(join(tmpdir(), "veil-"));
function ff(...args) {
  execFileSync("ffmpeg", ["-loglevel", "error", ...args], { cwd: dir });
}
ff(
  "-f",
  "lavfi",
  "-i",
  "testsrc2=size=320x180:rate=24",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=440",
  "-t",
  "40",
  "-c:v",
  "libx264",
  "-preset",
  "ultrafast",
  "-g",
  "48",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-movflags",
  "+faststart",
  "clip.mp4",
);
ff(
  "-i",
  "clip.mp4",
  "-c",
  "copy",
  "-hls_time",
  "2",
  "-hls_list_size",
  "0",
  "media.m3u8",
);
const calls = [],
  errors = [],
  user = { Id: "alice", Name: "Alice" },
  items = Array.from({ length: 12 }, (_, n) => ({
    Name: "Film " + (n + 1),
    Id: "m" + n,
    Type: "Movie",
    ProductionYear: 2024,
    OfficialRating: "PG-13",
    RunTimeTicks: 400000000,
    MediaStreams: [{ Type: "Video", Width: 3840, VideoRangeType: "DOVI" }],
    UserData: { PlaybackPositionTicks: 100000000 },
    BackdropImageTags: ["test"],
    Overview: "Test film.",
  }));
const series = {
    ...items[0],
    Type: "Series",
    Name: "Series one",
    Id: "show",
    IsFolder: true,
  },
  ep = {
    ...items[0],
    Type: "Episode",
    Id: "ep",
    Name: "First",
    SeriesId: "show",
    IndexNumber: 1,
    SeriesName: "Series one",
  },
  box = { ...series, Type: "BoxSet", Name: "Trilogy", Id: "box" };
const all = [...items, series, ep, box];
const fixture = createServer(async (req, res) => {
  let raw = "";
  for await (const b of req) raw += b;
  const body = raw ? JSON.parse(raw) : {},
    url = new URL(req.url, "http://localhost"),
    path = url.pathname.replace(/^\/base/, ""),
    q = url.searchParams;
  calls.push({ path, body, method: req.method });
  function send(data, type = "application/json") {
    res.setHeader("Content-Type", type);
    res.end(type === "application/json" ? JSON.stringify(data) : data);
  }
  if (path === "/Users/AuthenticateByName") {
    if (body.Pw !== "demo") {
      res.writeHead(401);
      return res.end();
    }
    return send({ AccessToken: "testToken", User: user });
  }
  if (!req.headers.authorization?.includes("testToken")) {
    res.writeHead(401);
    return res.end();
  }
  const list = (Items) => send({ Items, TotalRecordCount: Items.length });
  if (path === "/Users/Me") return send({ ...user, Configuration: {} });
  if (path === "/Users/Configuration") return send({});
  if (path === "/DisplayPreferences/usersettings")
    return send(
      req.method === "POST"
        ? {}
        : { Id: "usersettings", Client: "veil", CustomPrefs: {} },
    );
  if (path === "/Genres" || path === "/Years" || path === "/Studios")
    return list([]);
  if (path.startsWith("/MediaSegments/")) return list([]);
  if (path.endsWith("/LocalTrailers") || path.endsWith("/SpecialFeatures"))
    return send([]);
  if (path === "/UserViews")
    return list([{ Name: "Cinema", Id: "lib", CollectionType: "movies" }]);
  if (path === "/UserItems/Resume") return list(items);
  if (path === "/Items/Latest") return send(items);
  if (path === "/Items")
    return list(
      q.get("includeItemTypes") === "Series"
        ? [series]
        : q.get("includeItemTypes") === "BoxSet"
          ? [box]
          : items.filter(
              (i) =>
                (!q.get("isFavorite") || i.UserData.IsFavorite) &&
                i.Name.includes(q.get("searchTerm") || ""),
            ),
    );
  if (path.includes("/Images/"))
    return send(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
      "image/png",
    );
  if (path.endsWith("/Similar")) return list([]);
  if (path.endsWith("/Seasons")) return list([{ Id: "s1", Name: "Season 1" }]);
  if (path.startsWith("/Shows/")) return list([ep]);
  if (path.startsWith("/UserFavoriteItems/")) {
    items[0].UserData.IsFavorite = req.method === "POST";
    return send({});
  }
  if (path.startsWith("/UserPlayedItems/")) return send({});
  if (path.endsWith("/Download"))
    return send("download", "application/octet-stream");
  if (path.endsWith("/PlaybackInfo"))
    return send({
      PlaySessionId: "session",
      MediaSources: [
        {
          Id: "src",
          SupportsDirectPlay: body.EnableDirectPlay,
          TranscodingUrl: "/base/Videos/m0/master.m3u8?api_key=testToken",
          DefaultAudioStreamIndex: 1,
          MediaStreams: [
            { Type: "Audio", Index: 1, DisplayTitle: "English" },
            { Type: "Audio", Index: 2, DisplayTitle: "French" },
            {
              Type: "Subtitle",
              Index: 3,
              Codec: "srt",
              DisplayTitle: "English CC",
            },
          ],
        },
      ],
    });
  if (path.startsWith("/Items/"))
    return send(
      all.find((i) => i.Id === path.split("/")[2]) || {
        Name: "Cinema",
        CollectionType: "movies",
      },
    );
  if (path.includes("/Subtitles/"))
    return send(
      "WEBVTT\n\n00:00:01.000 --> 00:00:38.000\nTest caption\n",
      "text/vtt",
    );
  if (path.endsWith("master.m3u8"))
    return send(
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nmedia.m3u8?api_key=testToken\n",
      "application/vnd.apple.mpegurl",
    );
  if (path.endsWith("media.m3u8"))
    return send(
      readFileSync(join(dir, "media.m3u8")),
      "application/vnd.apple.mpegurl",
    );
  if (path.endsWith(".ts"))
    return send(readFileSync(join(dir, basename(path))), "video/mp2t");
  if (path === "/Videos/ActiveEncodings") return send({});
  if (path === "/Videos/m0/stream") {
    res.writeHead(415);
    return res.end();
  }
  if (path.endsWith("/stream")) {
    const file = readFileSync(join(dir, "clip.mp4"));
    const start = Number(req.headers.range?.match(/\d+/)?.[0] || 0);
    res.writeHead(206, {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Content-Range":
        "bytes " + start + "-" + (file.length - 1) + "/" + file.length,
      "Content-Length": file.length - start,
    });
    return res.end(file.subarray(start));
  }
  if (path.startsWith("/Sessions/")) return send({});
  errors.push(path);
  res.writeHead(404);
  res.end();
});
await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
const server = spawn(process.execPath, ["server/server.mjs"], {
  env: { ...process.env, PORT: "4418" },
  stdio: "inherit",
});
let browser, page;
try {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: [],
  });
  page = await browser.newPage({ viewport: { width: 1672, height: 941 } });
  async function snapshot(name) {
    if (!process.env.SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await delay(450);
    const image = await page.screenshot({
      path: join(tmpdir(), name + ".png"),
      animations: "disabled",
      caret: "hide",
    });
    console.log(name, createHash("sha256").update(image).digest("hex"));
  }
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => {
    console.log(e);
    errors.push(e.message);
  });
  page.on("request", (r) => {
    if (r.url().includes("testToken")) errors.push("Token exposed");
  });
  const click = (s) => page.locator(s).first().click(),
    link = (name) => click('nav a[href="#' + name + '"]'),
    btn = (name) => page.getByTitle(name, { exact: true }).first().click(),
    see = (s) => page.locator(s).first().waitFor();
  for (let n = 0; n < 50; n++) {
    if (
      await fetch("http://127.0.0.1:4418/")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(100);
  }
  await page.goto("http://127.0.0.1:4418");
  await see("form");
  await delay(750);
  await snapshot("login");
  await page.fill(
    "[name=server]",
    "http://127.0.0.1:" + fixture.address().port + "/base",
  );
  await page.fill("[name=username]", "Alice");
  await click(".primary");
  await see("[role=alert]");
  await page.fill("[name=password]", "demo");
  await click(".primary");
  await see(".hero");
  await delay(850);
  await snapshot("home");
  console.log("Login and home OK");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("ArrowDown");
  await see('aside a[href="#home"]:focus');
  await page.keyboard.press("ArrowRight");
  await see(".hero .play:focus");
  await page.keyboard.press("ArrowDown");
  await see(".rail .card:focus");
  await page.keyboard.press("ArrowRight");
  await see(".rail .card:nth-child(2):focus");
  await page.keyboard.press("Enter");
  await see(".details");
  await page.keyboard.press("Escape");
  await see(".hero");
  await btn("Add to watchlist");
  await see('[title="Remove from watchlist"]');
  await link("watchlist");
  await click(".grid a");
  await btn("Mark watched");
  await see('[title="Mark unwatched"]');
  const downloaded = page.waitForEvent("download");
  await btn("Download original");
  await downloaded;
  await link("downloads");
  await see(".setting");
  await link("sources");
  await click(".libraries a");
  await see(".grid");
  await link("collections");
  await click(".grid a");
  await see(".details .grid");
  await link("tv");
  await click(".grid a");
  await click("article a");
  await see(".summary");
  await link("settings");
  await click("input[type=checkbox]");
  await link("search");
  await click(".sort-trigger");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await see('[aria-label="Sort by Recently added"]');
  await page.fill("[type=search]", "Film 2");
  await see(".grid a");
  await click(".media-filters button:nth-child(3)");
  await see('.grid a[href="#item/show"]');
  await click(".media-filters button:first-child");
  await see('.grid a[title="Film 2"]');
  await click(".grid a");
  console.log(
    "Watchlist, watched status, download, sources, collections, TV, settings, search OK",
  );
  await click(".play");
  const playing = () =>
    page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && !v.paused && v.currentTime >= 10 && v.readyState >= 2;
    });
  await playing();
  await page.keyboard.press("Enter");
  await see(".resume-video");
  await page.keyboard.press("ArrowDown");
  await see('.bar button[title="Play"]:focus');
  await page.keyboard.press("ArrowRight");
  await see('.bar button[title="Back 10 seconds"]:focus');
  for (let step = 0; step < 12; step++) {
    if (await page.locator('[title="Bitrate"]:focus').count()) break;
    await page.keyboard.press("ArrowRight");
  }
  await see('[title="Bitrate"]:focus');
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await see(".tracks button:focus");
  await page.keyboard.press("Escape");
  await see('[title="Bitrate"]:focus');
  for (let step = 0; step < 12; step++) {
    if (await page.locator('[title="Back 10 seconds"]:focus').count()) break;
    await page.keyboard.press("ArrowLeft");
  }
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await playing();
  await page.keyboard.down("k");
  await page.keyboard.down("k");
  await page.keyboard.down("k");
  await page.keyboard.down("k");
  await page.keyboard.up("k");
  assert(await page.evaluate(() => document.querySelector("video").paused));
  await page.keyboard.press("k");
  await playing();
  await page.evaluate(() => {
    window.pauses = 0;
    document
      .querySelector("video")
      .addEventListener("pause", () => window.pauses++);
  });
  await page.locator("video").dblclick();
  await delay(600);
  assert.equal(await page.evaluate(() => window.pauses), 0);
  await page.evaluate(
    () => document.fullscreenElement && document.exitFullscreen(),
  );
  console.log("Repeated keydown and fullscreen double-click OK");
  await btn("Forward 10 seconds");
  await page.waitForFunction(
    () => document.querySelector("video").currentTime > 19,
  );
  await btn("Pause");
  await btn("Play");
  await btn("Pause");
  await click(".resume-video");
  await playing();
  await btn("Bitrate");
  await click('.tracks [data-value="0"]');
  await btn("Subtitles");
  await click('.tracks [data-value="3"]');
  await page.waitForFunction(
    () => document.querySelector("video").textTracks[0]?.cues?.length > 0,
  );
  await playing();
  console.log("Direct play, seek, pause, captions OK");
  await btn("Audio");
  await click('.tracks [data-value="2"]');
  await page.waitForFunction(() =>
    document.querySelector("video").src.startsWith("blob:"),
  );
  await playing();
  await btn("Close player");
  await page.locator("video").waitFor({ state: "detached" });
  assert(
    calls.some(
      (x) =>
        x.path.endsWith("Stopped") &&
        x.body.PositionTicks > 190000000 &&
        x.body.AudioStreamIndex === 2,
    ),
  );
  assert(calls.some((x) => x.path.endsWith("Progress")));
  assert(calls.some((x) => x.path.endsWith(".ts")));
  console.log("HLS, alternate audio request, resume and reporting OK");
  await link("movies");
  await click(".grid a");
  await click(".play");
  await playing();
  assert(
    await page.evaluate(() =>
      document.querySelector("video").src.startsWith("blob:"),
    ),
  );
  // Send one continuous touch per side, including a direction reversal.
  for (const [label, fraction] of [
    ["Brightness", 0.2],
    ["Volume", 0.8],
  ]) {
    const gesture = (type, y) =>
      page.locator("video").evaluate(
        (video, { type, y, fraction }) => {
          const touch = new Touch({
            identifier: 1,
            target: video,
            clientX: innerWidth * fraction,
            clientY: y,
          });
          video.dispatchEvent(
            new TouchEvent(type, {
              bubbles: true,
              cancelable: true,
              changedTouches: [touch],
            }),
          );
        },
        { type, y, fraction },
      );
    await gesture("touchstart", 200);
    for (const [y, value] of [
      [240, 80],
      [300, 50],
      [260, 70],
      [200, 100],
    ]) {
      await gesture("touchmove", y);
      await see(
        '.level-meter[aria-label="' +
          label +
          '"][aria-valuenow="' +
          value +
          '"]',
      );
    }
    await gesture("touchend", 200);
  }
  console.log("Continuous brightness and volume swipes OK");
  await btn("Close player");
  await page.locator("video").waitFor({ state: "detached" });
  assert(calls.some((x) => x.path === "/Videos/ActiveEncodings"));
  console.log(
    "Direct play failure recovered through HLS and encoding cleanup OK",
  );
  await click(".user");
  await page.getByText("Watch history", { exact: true }).click();
  await see(".grid");
  await click(".user");
  await page.getByText("Profile", { exact: true }).click();
  await see(".options");
  await link("home");
  await see(".hero");
  for (const width of [320, 390, 540, 700]) {
    await page.setViewportSize({ width, height: 820 });
    await see(".mobile-tabs");
    await snapshot("home-" + width);
    const tabs = page.locator(".mobile-tabs > *");
    assert.equal(await tabs.count(), 5);
    assert(
      await tabs.evaluateAll((items) =>
        items.every((tab) => {
          const box = tab.getBoundingClientRect();
          return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.height >= 44 &&
            tab.scrollWidth <= tab.clientWidth
          );
        }),
      ),
    );
  }
  await page.setViewportSize({ width: 390, height: 820 });
  await click('.mobile-tabs a[href="#search"]');
  await click(".sort-trigger");
  await see(".sort-options");
  await page.keyboard.press("Escape");
  await page.locator(".sort-options").waitFor({state:"detached"});
  await page.locator("[type=search]").click();
  await click(".recent-dropdown-row button:first-child");
  assert.equal(await page.inputValue("[type=search]"), "Film 2");
  await page.fill("[type=search]", "Film 3");
  await page.press("[type=search]", "Enter");
  await page.fill("[type=search]", "");
  await page.locator("[type=search]").click();
  await click('[aria-label="Remove Film 3"]');
  assert.equal(await page.locator(".recent-dropdown-row").count(), 1);
  await click(".recent-dropdown header button");
  await page.locator(".recent-dropdown").waitFor({ state: "detached" });
  await click(".mobile-tabs button");
  await see(".mobile-drawer[open]");
  if (process.env.SHOTS) await delay(600);
  await snapshot("drawer");
  await page.keyboard.press("Escape");
  await page.locator(".mobile-drawer").waitFor({ state: "detached" });
  await click(".mobile-tabs button");
  await click('.mobile-drawer a[href="#watchlist"]');
  await see(".grid");
  await page.locator(".mobile-drawer").waitFor({ state: "detached" });
  await click(".mobile-tabs button");
  await page
    .locator(".mobile-drawer")
    .getByText("Sign Out", { exact: true })
    .click();
  await see("form");
  assert.deepEqual(errors, []);
  console.log("History, profile, logout OK");
} catch (e) {
  console.error(
    e.message,
    await page?.locator("body").innerText(),
    calls.slice(-6).map((x) => x.path),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  fixture.close();
  fixture.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
}
