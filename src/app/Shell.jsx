import AmbientBackground from "../components/AmbientBackground.jsx";
import MobileNavigation from "../components/MobileNavigation.jsx";
import Player from "../components/Player.jsx";
import { useEffect, useState, useRef } from "react";

import { api, title } from "../services/api.js";
import { SessionContext, loadStored } from "./session.js";
import { nav } from "./navigation.js";
import { Avatar, Sidebar } from "../components/Sidebar.jsx";

import { Home } from "../pages/Home.jsx";
import { Browse } from "../pages/Browse.jsx";
import { Details } from "../pages/Details.jsx";
import { Preferences } from "../pages/Preferences.jsx";

function Shell({ user, logout }) {
  const key = localStorage.server + ":" + user.Id;
  const [path, routeTo] = useState(location.hash.slice(1) || "home"),
    [playing, setPlaying] = useState(null),
    [refresh, bump] = useState(0),
    [changes, merge] = useState({}),
    [notice, tell] = useState(""),
    [prefs, save] = useState(() =>
      loadStored(key, { rotate: true, autoplay: true, subs: true, rate: 0 }),
    ),
    [downloads, remember] = useState(() => loadStored(key + "-downloads", [])),
    [userConfig, setUserConfig] = useState(() => user.Configuration || null);
  const pending = useRef(new Set());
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
        displayPrefsRef.current = dp;
        const raw = dp.CustomPrefs?.veil_prefs;
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return;
        save((prev) => {
          const merged = { ...prev };
          for (const [k, v] of Object.entries(parsed)) {
            if (!dirtyKeysRef.current.has(k)) merged[k] = v;
          }
          try {
            localStorage[key] = JSON.stringify(merged);
          } catch {}
          return merged;
        });
      })
      .catch(() => {
        // Keep localStorage preferences when server preferences are unavailable.
      });
    return () => {
      active = false;
    };
  }, [user.Id, key]);
  function updatePrefs(next) {
    save((prev) => {
      for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
        if (prev[k] !== next[k]) dirtyKeysRef.current.add(k);
      }
      return next;
    });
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
    api(
      "/DisplayPreferences/usersettings",
      { userId: user.Id, client: "veil" },
      "POST",
      payload,
    ).catch(() => {});
  }
  useEffect(() => {
    function change() {
      history.replaceState({ veil: true }, "");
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
  function download(i) {
    const a = document.createElement("a");
    a.href = "/jf/Items/" + i.Id + "/Download";
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
    const records = [
      { Name: title(i), Id: i.Id },
      ...downloads.filter((x) => x.Id !== i.Id),
    ].slice(0, 100);
    remember(records);
    localStorage[key + "-downloads"] = JSON.stringify(records);
    tell("Download requested");
  }
  const play = (item, restart = false) => setPlaying({ item, restart });
  function close() {
    setPlaying(null);
    merge({});
    bump((n) => n + 1);
  }
  return (
    <SessionContext.Provider
      value={{
        user,
        play,
        change,
        patch,
        prefs,
        update: updatePrefs,
        download,
        downloads,
        tell,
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
          {route === "item" && id ? (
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
          key={playing.item.Id}
          {...playing}
          user={user}
          userConfig={userConfig}
          prefs={prefs}
          updatePrefs={updatePrefs}
          close={close}
          next={play}
        />
      )}
    </SessionContext.Provider>
  );
}

export { Shell };
