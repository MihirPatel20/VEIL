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
  user = { Id: "alice", Name: "Alice", Policy: { EnableSubtitleManagement: true } },
  items = Array.from({ length: 12 }, (_, n) => ({
    Name: "Film " + (n + 1),
    Id: "m" + n,
    Type: "Movie",
    ProductionYear: 2024,
    OfficialRating: "PG-13",
    RunTimeTicks: 400000000,
    MediaStreams: [
      { Type: "Video", Width: 3840, VideoRangeType: "DOVI" },
      ...(n === 1 ? [
        { Type: "Audio", Index: 1, DisplayTitle: "English OPUS 2.0 [Bandai] Stereo", IsDefault: true },
        { Type: "Subtitle", Index: 3, DisplayTitle: "English Signs & Songs [niizk]", IsDefault: true },
      ] : []),
    ],
    UserData: { PlaybackPositionTicks: 100000000 },
    BackdropImageTags: ["test"],
    ...(n === 1 ? {
      ImageTags: { Logo: "test-logo" },
      Genres: ["Animation", "Drama"],
      Studios: [{ Name: "Fixture Studio" }],
    } : {}),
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
const ep2 = { ...ep, Id: "ep2", Name: "Second", IndexNumber: 2 };
for (const [episode, offset] of [[ep, 0], [ep2, 10]]) {
  episode.MediaSources = [{ Id: "src", MediaStreams: [
    { Type: "Audio", Index: offset + 1, DisplayTitle: "English OPUS [ADV]", IsDefault: true },
    { Type: "Audio", Index: offset + 2, DisplayTitle: "Japanese OPUS" },
    { Type: "Subtitle", Index: offset + 3, DisplayTitle: "English Full", Codec: "srt" },
  ] }];
}
const all = [...items, series, ep, ep2, box];
let admin = false,
  entries = [],
  serial = 0,
  storedPrefs = {},
  lastQuery,
  quickPolls = 0;
const playlist = { Id: "p1", Name: "Movie night", Type: "Playlist" };
function entry(id) {
  return {
    ...items.find((x) => x.Id === id),
    PlaylistItemId: "entry" + ++serial,
  };
}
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
  if (path === "/QuickConnect/Initiate" && req.method === "POST")
    return send({ Code: "738429", Secret: "fixture-secret" });
  if (path === "/QuickConnect/Connect" && q.get("secret") === "fixture-secret")
    return send({ Authenticated: ++quickPolls > 1 });
  if (
    path === "/Users/AuthenticateWithQuickConnect" &&
    body.Secret === "fixture-secret"
  )
    return send({ User: user, AccessToken: "testToken" });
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
  if (path === "/Users/Me")
    return send({
      ...user,
      Configuration: {},
      Policy: { ...user.Policy, IsAdministrator: admin },
    });
  if (path === "/Users/Configuration") return send({});
  if (path === "/System/Info")
    return send({ ServerName: "Fixture", Version: "test" });
  if (path === "/Users") return send([user]);
  if (path === "/ScheduledTasks") return send([]);
  if (path === "/Sessions")
    return send([
      {
        Id: "device1",
        UserId: user.Id,
        UserName: user.Name,
        DeviceName: "Fixture TV",
        SupportsRemoteControl: true,
        NowPlayingItem: items[2],
      },
    ]);
  if (path === "/Playlists" && req.method === "POST") {
    entries = body.Ids.map(entry);
    return send({ Id: "p1" });
  }
  if (path === "/Items/p1") return send(playlist);
  if (path === "/Playlists/p1/Items") {
    if (req.method === "POST") entries.push(entry(q.get("ids")));
    if (req.method === "DELETE")
      entries = entries.filter((e) => e.PlaylistItemId !== q.get("entryIds"));
    return list(entries);
  }
  if (path.startsWith("/Playlists/p1/Items/") && req.method === "POST") {
    const source = entries.findIndex(
      (e) => e.PlaylistItemId === path.split("/")[4],
    );
    if (source < 0) {
      res.writeHead(400);
      return res.end();
    }
    entries.splice(
      Number(path.split("/").at(-1)),
      0,
      ...entries.splice(source, 1),
    );
    return send({});
  }
  if (path === "/Studios")
    return list([{ Name: "Example Studio", Id: "studio1" }]);
  if (path === "/Items" && q.get("includeItemTypes") === "Playlist")
    return list([playlist]);
  if (path === "/Items") lastQuery = q;
  if (path === "/Items/m3")
    return send({
      ...items[3],
      Chapters: [
        { StartPositionTicks: 0, Name: "Opening" },
        { StartPositionTicks: 200000000, Name: "Finale" },
      ],
      Trickplay: {
        src: {
          320: {
            Width: 320,
            Height: 180,
            Interval: 1000,
            TileWidth: 4,
            TileHeight: 4,
            ThumbnailCount: 40,
          },
        },
      },
    });
  if (path.includes("/Trickplay/"))
    return send(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
      "image/png",
    );
  if (path === "/MediaSegments/m3")
    return list([
      { Id: "s", Type: "Intro", StartTicks: 0, EndTicks: 160000000 },
    ]);
  if (path === "/DisplayPreferences/usersettings" && req.method === "POST")
    storedPrefs = body.CustomPrefs;
  if (path === "/DisplayPreferences/usersettings")
    return send(
      req.method === "POST"
        ? {}
        : { Id: "usersettings", Client: "veil", CustomPrefs: storedPrefs },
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
  if (path.endsWith("/Similar")) return list(items.slice(1));
  if (path.includes("/RemoteSearch/Subtitles/")) return send([]);
  if (path.endsWith("/Seasons")) return list([{ Id: "s1", Name: "Season 1" }]);
  if (path.startsWith("/Shows/")) return list([ep, ep2]);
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
          MediaStreams: all.find(i => i.Type === "Episode" && path === "/Items/" + i.Id + "/PlaybackInfo")?.MediaSources[0].MediaStreams || [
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
    if (r.url().includes("fixture-secret") || r.url().includes("testToken"))
      errors.push("Token exposed");
  });
  const click = (s) => page.locator(s).first().click(),
    link = (name) => click('nav a[href="#' + name + '"]'),
    btn = (name) => page.locator('[data-tooltip=' + JSON.stringify(name) + ']').first().click(),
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
  await see(".detail-progress");
  assert.equal(await page.locator(".detail-progress").getAttribute("aria-valuenow"), "25");
  assert.equal(await page.locator(".detail-time").innerText(), "0:10 / 0:40");
  assert.equal(await page.locator(".detail-actions .play").innerText(), "Resume");
  await see(".rail-heading-controls");
  await see("aside nav");
  await see('.summary-logo[data-loaded="true"]');
  assert.match(await page.locator(".summary-logo").getAttribute("src"), /\/Items\/m1\/Images\/Logo\?/);
  assert(await page.locator(".details-head").evaluate(el =>
    Math.abs(parseFloat(getComputedStyle(el).marginTop) - innerWidth * 0.05) < 1
  ));
  assert(await page.locator(".detail-actions + .detail-tags").isVisible());
  assert.match(await page.locator(".detail-genres").innerText(), /Animation.*Drama/);
  assert.match(await page.locator(".detail-studios").innerText(), /Fixture Studio/);
  assert(!(await page.locator(".detail-tags").innerText()).includes("OPUS"));
  await page.locator('[data-tooltip="Playback settings"]').hover();
  await see('.veil-tooltip:popover-open');
  assert.equal(await page.locator('.veil-tooltip').innerText(), "Playback settings");
  await btn("Playback settings");
  await see('[aria-label="Audio track"]');
  await click('[aria-label="Audio track"]');
  await see('.veil-dropdown-menu:popover-open');
  await page.keyboard.press("Escape");
  await page.locator('.veil-dropdown-menu').waitFor({state:"detached"});
  await see('.settings-popup[open]');
  await click('[aria-label="Bitrate"]');
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await see('.settings-popup[open]');
  await click('[aria-label="Bitrate"]');
  await page.getByRole("option", {name:"Original",exact:true}).click();
  await see('[aria-label="Subtitle track"]');
  await see('[aria-label="Bitrate"]');
  await snapshot("details-desktop");
  await see(".detail-subtitle-trigger");
  await click(".detail-subtitle-trigger");
  await see(".detail-subtitle-panel:not([hidden])");
  await page.getByRole("button", { name: "Search providers" }).click();
  await page.getByText("No matches. Check the configured subtitle providers.").waitFor();
  await click(".detail-subtitle-trigger");
  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    assert(await page.locator('.detail-actions button:visible, .playback-prefs [role="combobox"]:visible').evaluateAll(nodes => nodes.every(n => {const r=n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.width > 0})));
    assert.equal(await page.locator(".summary-logo").isVisible(), false);
    await snapshot("details-" + width);
  }
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.keyboard.press("Escape");
  await page.locator(".settings-popup").waitFor({state:"hidden"});
  await page.keyboard.press("Escape");
  await see(".hero");
  await btn("Add to watchlist");
  await see('[data-tooltip="Remove from watchlist"]');
  await link("watchlist");
  await click(".grid a");
  await btn("Mark watched");
  await see('[data-tooltip="Mark unwatched"]');
  const downloaded = page.waitForEvent("download");
  await btn("Playback settings");
  await see('.settings-popup [role="combobox"][aria-label="Bitrate"]');
  await page.keyboard.press("Escape");
  await btn("More options");
  await btn("Download original");
  await page.keyboard.press("Escape");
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
  // Global language list and a show override that resolves different stream indices.
  await page.locator('[aria-label="Reorder Japanese audio"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".language-order .sortable-row")?.textContent.includes("Japanese"));
  await page.goto("http://127.0.0.1:4418/#item/ep");
  await btn("Playback settings");
  await click('[aria-label="Audio track"]');
  await page.getByRole("option", {name:"English OPUS [ADV]",exact:true}).click();
  await click('[aria-label="Subtitle track"]');
  await page.getByRole("option", {name:"Off",exact:true}).click();
  await page.waitForFunction(() => {
    const p = JSON.parse(localStorage[localStorage.server + ":alice"]);
    return p.trackPreferences?.["series:show"]?.sub?.off === true;
  });
  assert.equal(JSON.parse(storedPrefs.veil_prefs).trackPreferences["series:show"].audio.language, "en");
  await page.goto("http://127.0.0.1:4418/#item/ep2");
  await btn("Playback settings");
  assert.match(await page.locator('[aria-label="Audio track"]').innerText(), /English OPUS/);
  assert.match(await page.locator('[aria-label="Subtitle track"]').innerText(), /Off/);
  await page.keyboard.press("Escape");
  const beforePlay = calls.length;
  await click(".play");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
  const requests = calls.slice(beforePlay);
  assert(!requests.some(c => c.path === "/Items/ep2" && c.method === "GET"));
  const startRequest = requests.find(c => c.path === "/Items/ep2/PlaybackInfo");
  assert.equal(startRequest.body.AudioStreamIndex, 11);
  assert.equal(startRequest.body.SubtitleStreamIndex, -1);
  await btn("Audio");
  await click('.tracks [data-value="12"]');
  await page.waitForFunction(() => JSON.parse(localStorage[localStorage.server + ":alice"]).trackPreferences["series:show"].audio.language === "ja");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
  assert(calls.slice(beforePlay).some(c => c.path === "/Items/ep2/PlaybackInfo" && c.body.AudioStreamIndex === 12));
  await btn("Audio");
  await click('.tracks [data-value="11"]');
  await page.waitForFunction(() => JSON.parse(localStorage[localStorage.server + ":alice"]).trackPreferences["series:show"].audio.language === "en");
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);

  await btn("Close player");
  await page.locator("video").waitFor({state:"detached"});
  await btn("Playback settings");
  await page.getByRole("button", {name:"Use global language preferences"}).click();
  assert.match(await page.locator('[aria-label="Audio track"]').innerText(), /Japanese/);
  await page.keyboard.press("Escape");
  await link("settings");
  await page.locator('[aria-label="Reorder English audio"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  console.log("Ordered language settings, show-wide override, different episode indexes, precomputed playback and reset OK");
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
  await see('.grid a[data-tooltip="Film 2"]');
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
  await see('.bar button[data-tooltip="Play"]:focus');
  await page.keyboard.press("ArrowRight");
  await see('.bar button[data-tooltip="Back 10 seconds"]:focus');
  for (let step = 0; step < 12; step++) {
    if (await page.locator('[data-tooltip="Bitrate"]:focus').count()) break;
    await page.keyboard.press("ArrowRight");
  }
  await see('[data-tooltip="Bitrate"]:focus');
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await see(".tracks button:focus");
  await page.keyboard.press("Escape");
  await see('[data-tooltip="Bitrate"]:focus');
  for (let step = 0; step < 12; step++) {
    if (await page.locator('[data-tooltip="Back 10 seconds"]:focus').count()) break;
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
  await link("settings");
  const preferenceResponse = page.waitForResponse(
    (r) =>
      r.url().includes("/DisplayPreferences/") &&
      r.request().method() === "POST",
  );
  await page.locator('[aria-label="Reorder Recently Added"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await preferenceResponse;
  assert.equal(JSON.parse(storedPrefs.veil_prefs).homeOrder[0], "recent");
  await link("search");
  await btn("Filters");
  await click('[aria-label="Filter by studio"]');
  await page.getByRole("listbox", {name:"Filter by studio"}).getByRole("option", {name:"Example Studio"}).click();
  await see(".grid a");
  assert.equal(lastQuery.get("studioIds"), "studio1");
  await click('.grid a[href="#item/m3"]');
  await btn("More options");
  await page.getByRole("button", { name: "Watch later", exact: true }).click();
  await see(
    '[aria-pressed="true"].list-actions button, .list-actions button[aria-pressed="true"]',
  );
  await page.getByRole("button", { name: "Add to playlist", exact: true }).click();
  await page.fill('[aria-label="List name"]', "Movie night");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await see(".list-contents .entry");
  assert.equal(entries[0].Id, "m3");
  assert.equal(calls.find((c) => c.path === "/Playlists").body.IsPublic, false);
  const post = async (url, data) =>
    page.evaluate(
      async ({ url, data }) => {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Veil": "1" },
          body: JSON.stringify(data),
        });
        return r.status;
      },
      { url, data },
    );
  assert.equal(await post("/jf/Playlists/p1/Items?ids=m4", {}), 200);
  assert.equal(await post("/jf/Playlists/p1/Items?ids=m3", {}), 200);
  await page.reload();
  await see(".entry:nth-last-child(3)");
  await btn("Move down");
  await page.waitForFunction(
    () => document.querySelector(".entry a")?.hash === "#item/m4",
  );
  assert.deepEqual(
    entries.map((i) => i.PlaylistItemId),
    ["entry2", "entry1", "entry3"],
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('.entry [data-tooltip="Remove from list"]').last().click();
  await page.waitForFunction(
    () => document.querySelectorAll(".entry").length === 2,
  );
  assert.deepEqual(
    entries.map((i) => i.PlaylistItemId),
    ["entry2", "entry1"],
  );
  await page.getByRole("button", { name: "Play all" }).click();
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  await btn("Next in queue");
  await see(".skip-segment");
  await see(".chapter-marker");
  await page.locator(".seek-wrap").hover();
  await see(".seek-thumb");
  await click(".skip-segment");
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime >= 16,
  );
  await btn("Playback stats");
  await see(".player-stats");
  await btn("Close player");
  await page.locator("video").waitFor({ state: "detached" });
  const oldEntries = entries;
  entries = [entries[0], { ...entries[0] }];
  await page.reload();
  await page
    .getByText("Jellyfin returned identical entry IDs.", { exact: false })
    .waitFor();
  assert.equal(await page.locator('[data-tooltip="Remove from list"]').count(), 0);
  assert.equal(
    await page.evaluate(
      async () =>
        (
          await fetch("/jf/Playlists/p1/Items?entryIds=entry2", {
            method: "DELETE",
            headers: { "X-Veil": "1" },
          })
        ).status,
    ),
    409,
  );
  assert.equal(entries.length, 2);
  entries = oldEntries;
  console.log("Ambiguous duplicate playlist entries protected in UI and proxy");
  assert.equal(
    await post("/jf/veil/session", { account: "alice", command: "stop" }),
    403,
  );
  assert.equal(await post("/jf/Items/m1", {}), 403);
  admin = true;
  await link("movies");
  await click(".grid a");
  await btn("More options");
  await page.getByRole("button",{name:"Edit metadata"}).waitFor();
  await page.keyboard.press("Escape");
  await click("aside .user");
  await page.getByText("Dashboard", { exact: true }).click();
  await see(".ae-panel");
  await page.getByText("Server inventory", { exact: true }).click();
  await see('[aria-label="Server section"]');
  assert.equal(
    await post("/jf/veil/session", {
      account: "alice",
      id: "device1",
      owner: "alice",
      command: "stop",
      item: "gone",
    }),
    409,
  );
  assert.equal(
    await post("/jf/veil/session", {
      account: "alice",
      id: "device1",
      owner: "alice",
      command: "message",
      text: "Fixture only",
    }),
    200,
  );
  assert(calls.some((c) => c.path === "/Sessions/device1/Message"));
  admin = false;
  await click('[aria-label="Close panel"]');
  await page.keyboard.press("Escape");
  console.log(
    "Preferences, studio filter, duplicate playlist rows, queue, segments, chapters, Trickplay, stats and admin gates OK",
  );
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
  await page.locator(".sort-options").waitFor({ state: "detached" });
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
  await page.getByRole("button", { name: "Use Quick Connect" }).click();
  await see(".quick-code");
  assert.equal(await page.locator(".quick-code").innerText(), "738429");
  assert(!(await page.content()).includes("fixture-secret"));
  await see(".hero");
  assert.equal(quickPolls, 2);
  await click(".mobile-tabs button");
  await click('.mobile-drawer a[href="#explore"]');
  await see('.grid a[href="#playlist/p1"]');
  await page.getByRole("button", { name: "Watch later", exact: true }).click();
  await see('.entry a[href="#item/m3"]');
  assert.deepEqual(errors, []);
  console.log("Quick Connect, mobile Explore and Watch later readback OK");
  console.log("History, profile, logout OK");
} catch (e) {
  console.error(
    e.stack || e.message,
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
