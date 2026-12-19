import { Explore, Playlist } from "../pages/Explore.jsx";
import AmbientBackground from "../components/AmbientBackground.jsx";
import MobileNavigation from "../components/MobileNavigation.jsx";
import Player from "../components/Player.jsx";
import { prepareTracks } from "../player/languagePrefs.mjs";
import { loadStreamPrefs } from "../player/streamPrefs.js";
import { useEffect, useState, useRef } from "react";

import { api } from "../services/api.js";
import { useDownloads } from "../pages/Downloads.jsx";
import { SessionContext, loadStored } from "./session.js";
import { nav } from "./navigation.js";
import { Avatar, Sidebar } from "../components/Sidebar.jsx";

import { Home } from "../pages/Home.jsx";
import { Browse } from "../pages/Browse.jsx";
import { Details } from "../pages/Details.jsx";
import { Preferences } from "../pages/Preferences.jsx";

function Shell({ user, logout }) {
  const offlineDownloads = useDownloads();
  const key = localStorage.server + ":" + user.Id;
  const [path, routeTo] = useState(location.hash.slice(1) || "home"),
    [playing, setPlaying] = useState(null),
    [refresh, bump] = useState(0),
    [changes, merge] = useState({}),
    [notice, tell] = useState(""),
    [prefs, save] = useState(() =>
      loadStored(key, { rotate: true, autoplay: true, subs: true, rate: 0 }),
    ),
    [userConfig, setUserConfig] = useState(() => user.Configuration || null);
  const preparedItems = useRef(new Map());
  const introCache = useRef(new Map());
  async function hasIntro(item) {
    if (!introCache.current.has(item.Id)) {
      const fallback = (item.Chapters || []).some(c => /\b(intro|opening|op)\b/i.test(c.Name || ""));
      const request = api("/MediaSegments/" + item.Id, { userId: user.Id }, "GET", undefined, AbortSignal.timeout(3000))
        .then(d => fallback || (d?.Items || []).some(s => s.Type === "Intro" && s.EndTicks > s.StartTicks))
        .catch(() => fallback);
      introCache.current.set(item.Id, request);
    }
    return introCache.current.get(item.Id);
  }
  const prefsRef = useRef(prefs);
  const emptyConfig = useRef({});
  const launch = useRef(0);
  const rotation = useRef({ generation: 0, locked: false, fullscreen: false });

  // Start while the play click still carries the browser's user activation.
  function beginMobilePlayback() {
    if (!window.matchMedia("(pointer: coarse) and (max-width: 950px)").matches)
      return;
    const orientation = window.screen.orientation;
    if (!orientation?.lock || rotation.current.locked) return;
    const state = rotation.current;
    const generation = ++state.generation;
    // Android Chrome may require element fullscreen even for installed PWAs.
    const enter = document.fullscreenElement
      ? Promise.resolve()
      : document.documentElement.requestFullscreen?.().then(() => {
          state.fullscreen = true;
        });
    if (!enter) return;
    Promise.resolve(enter)
      .then(async () => {
        if (state.generation !== generation) {
          if (
            state.fullscreen &&
            document.fullscreenElement === document.documentElement
          ) {
            state.fullscreen = false;
            await document.exitFullscreen().catch(() => {});
          }
          return;
        }
        await orientation.lock("landscape");
        if (state.generation !== generation) orientation.unlock();
        else state.locked = true;
      })
      .catch(() => {});
  }

  function endMobilePlayback() {
    const state = rotation.current;
    state.generation++;
    if (state.locked) {
      state.locked = false;
      try {
        window.screen.orientation.unlock();
      } catch {}
    }
    if (
      state.fullscreen &&
      document.fullscreenElement === document.documentElement
    ) {
      state.fullscreen = false;
      document.exitFullscreen().catch(() => {});
    }
  }

  useEffect(() => () => endMobilePlayback(), []);
  const pending = useRef(new Set());
  const writes = useRef(Promise.resolve());
  const displayPrefsRef = useRef(null);
  const dirtyKeysRef = useRef(new Set());
  const [route, rawId] = path.split("/");
  const id = /^[a-zA-Z0-9_-]+$/.test(rawId || "") ? rawId : undefined;
  useEffect(() => {
    let active = true;
    api("/Users/Me")
      .then((me) => {
        if (active && me?.Configuration) setUserConfig(me.Configuration);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user.Id]);
  useEffect(() => {
    let active = true;
    dirtyKeysRef.current = new Set();
    api("/DisplayPreferences/usersettings", {
      userId: user.Id,
      client: "veil",
    })
      .then((dp) => {
        if (!active || !dp) return;
        if (!dirtyKeysRef.current.size) displayPrefsRef.current = dp;
        const raw = dp.CustomPrefs?.veil_prefs;
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return;
        const merged = { ...prefsRef.current };
        for (const [k, v] of Object.entries(parsed)) {
          if (!dirtyKeysRef.current.has(k)) merged[k] = v;
        }
        prefsRef.current = merged;
        try {
          localStorage[key] = JSON.stringify(merged);
        } catch {}
        save(merged);
      })
      .catch(() => {
        // Keep localStorage preferences when server preferences are unavailable.
      });
    return () => {
      active = false;
    };
  }, [user.Id, key]);
  function updatePrefs(next) {
    const prev = prefsRef.current;
    next = typeof next === "function" ? next(prev) : next;
    for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
      if (prev[k] !== next[k]) dirtyKeysRef.current.add(k);
    }
    prefsRef.current = next;
    save(next);
    try {
      localStorage[key] = JSON.stringify(next);
    } catch {}
    const base = displayPrefsRef.current || {
      Id: "usersettings",
      Client: "veil",
      CustomPrefs: {},
    };
    const payload = {
      ...base,
      CustomPrefs: {
        ...(base.CustomPrefs || {}),
        veil_prefs: JSON.stringify(next),
      },
    };
    displayPrefsRef.current = payload;
    writes.current = writes.current
      .then(() =>
        api(
          "/DisplayPreferences/usersettings",
          { userId: user.Id, client: "veil" },
          "POST",
          payload,
        ),
      )
      .catch(() => tell("Preferences saved locally. Server sync failed."));
  }
  useEffect(() => {
    function change() {
      history.replaceState({ veil: true }, "");
      launch.current++;
      preparedItems.current.clear();
      routeTo(location.hash.slice(1) || "home");
      setPlaying(null);
      scrollTo(0, 0);
    }
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => tell(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  const patch = (i) => ({
    ...i,
    UserData: { ...i.UserData, ...changes[i.Id] },
  });
  async function change(i, kind) {
    if (pending.current.has(i.Id)) return;
    pending.current.add(i.Id);
    const prop = kind === "Favorite" ? "IsFavorite" : "Played",
      value = !i.UserData?.[prop];
    try {
      await api(
        "/User" + kind + "Items/" + i.Id,
        { userId: user.Id },
        value ? "POST" : "DELETE",
      );
      merge((prev) => ({
        ...prev,
        [i.Id]: {
          ...prev[i.Id],
          [prop]: value,
          ...(kind === "Played" ? { PlaybackPositionTicks: 0 } : {}),
        },
      }));
      tell(
        kind === "Favorite"
          ? value
            ? "Added to watchlist"
            : "Removed from watchlist"
          : value
            ? "Marked watched"
            : "Marked unwatched",
      );
    } catch (e) {
      tell(e.message);
    } finally {
      pending.current.delete(i.Id);
    }
  }
  function download(i, options = {}) {
    offlineDownloads.open(i, { ...options, prefs: prefsRef.current });
  }
  // Details and season lists call this as soon as their full metadata arrives.
  function preparePlayback(item, settings = prefsRef.current) {
    if (!item?.Id || item.IsMissing || item.LocationType === "Virtual")
      return null;
    const version = loadStreamPrefs(user.Id, item.Id).mediaSourceId;
    const config = userConfig || user.Configuration || emptyConfig.current;
    const existing = preparedItems.current.get(item.Id);
    if (!item.MediaSources?.length && existing?.item.MediaSources?.length)
      item = existing.item;
    if (
      existing?.item === item &&
      existing.settings === settings &&
      existing.config === config &&
      existing.version === version
    )
      return existing.prepared;
    const prepared = prepareTracks(item, settings, config, version);
    preparedItems.current.set(item.Id, {
      item,
      settings,
      config,
      version,
      prepared,
    });
    return prepared;
  }
  async function play(item, restart = false, remaining = null) {
    if (!item?.Id || item.IsMissing || item.LocationType === "Virtual")
      return tell("This title is unavailable.");
    beginMobilePlayback();
    const serial = ++launch.current;
    const cached = preparedItems.current.get(item.Id);
    let full = cached?.item || item;
    // A details page already fetched the streams needed for playback.
    const hydrated =
      full.MediaSources?.some(
        (s) => Array.isArray(s.MediaStreams) && s.MediaStreams.length,
      ) ||
      (cached && full.MediaStreams?.length);
    try {
      if (!hydrated) {
        const result = await api(
          "/Items/" + item.Id,
          {
            userId: user.Id,
            fields: "MediaSources,MediaStreams,Chapters,Trickplay,Overview",
          },
          "GET",
          undefined,
          AbortSignal.timeout(6000),
        );
        if (result?.Id === item.Id)
          full = {
            ...full,
            ...result,
            SeriesId: result.SeriesId || full.SeriesId,
          };
      }
    } catch (e) {
      if (launch.current === serial)
        tell("Playback details unavailable. Trying the selected item.");
    }
    if (launch.current === serial) {
      const scope = full.SeriesId || full.Id;
      const skipIntro = prefsRef.current.introOverrides?.[scope] ?? !!prefsRef.current.autoSkipIntro;
      const prepared = preparePlayback(full);
      setPlaying({
        item: { ...patch(full), prepared },
        skipIntro,
        restart,
        remaining,
        serial,
      });
    }
  }
  function playList(items, shuffle = false) {
    const list = items.filter(
      (i) =>
        i.Id &&
        !i.IsMissing &&
        i.LocationType !== "Virtual" &&
        (i.MediaType === "Video" ||
          ["Video", "Episode", "Movie", "MusicVideo"].includes(i.Type)),
    );
    if (!list.length) return tell("No playable videos in this list.");
    if (shuffle)
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    play(list[0], true, list.slice(1));
  }
  function close() {
    endMobilePlayback();
    launch.current++;
    setPlaying(null);
    merge({});
    bump((n) => n + 1);
  }
  return (
    <SessionContext.Provider
      value={{
        user,
        play,
        playList,
        preparePlayback,
        hasIntro,
        change,
        patch,
        prefs,
        update: updatePrefs,
        download,
        downloads: offlineDownloads.records,
        tell,
        refreshMedia: () => bump(n => n + 1),
        userConfig,
        setUserConfig,
      }}
    >
      <div className="veil-app-shell" inert={!!playing}>
        <AmbientBackground />
        <Sidebar route={route} logout={logout} />
        <MobileNavigation
          routes={nav}
          route={route}
          user={user}
          logout={logout}
          avatar={<Avatar />}
        />
        <main key={path + refresh}>
          {route === "explore" ? (
            <Explore />
          ) : route === "playlist" && id ? (
            <Playlist id={id} />
          ) : route === "item" && id ? (
            <Details id={id} />
          ) : [
              "search",
              "movies",
              "tv",
              "watchlist",
              "collections",
              "library",
              "history",
              "person",
            ].includes(route) ? (
            <Browse route={route} id={id} />
          ) : ["settings", "profile", "downloads", "sources"].includes(
              route,
            ) ? (
            <Preferences route={route} logout={logout} />
          ) : (
            <Home />
          )}
        </main>
      </div>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {playing && (
        <Player
          key={playing.serial}
          {...playing}
          user={user}
          userConfig={userConfig}
          prefs={prefs}
          skipIntro={playing.skipIntro}
          updatePrefs={updatePrefs}
          preparePlayback={preparePlayback}
          close={close}
          next={(item) => {
            if (launch.current === playing.serial)
              play(
                item,
                playing.remaining !== null,
                playing.remaining?.slice(1) ?? null,
              );
          }}
        />
      )}
    </SessionContext.Provider>
  );
}

export { Shell };
