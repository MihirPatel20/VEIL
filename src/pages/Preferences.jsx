import { useState } from "react";
import { BITRATES_MBPS } from "../player/bitrates.js";
import { Download, Settings, History, LogOut } from "lucide-react";
import { api } from "../services/api.js";
import { useSession } from "../app/session.js";
import { nav, go, itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import { Avatar } from "../components/Sidebar.jsx";
import PageHeader, { pageCategory } from "../components/PageHeader.jsx";
import { Libraries } from "../components/MediaList.jsx";

function ServerLanguagePrefs({ user }) {
  const cfg = user.Configuration || {};
  const [audioLang, setAudioLang] = useState(
    cfg.AudioLanguagePreference || "",
  );
  const [subLang, setSubLang] = useState(
    cfg.SubtitleLanguagePreference || "",
  );
  const [subMode, setSubMode] = useState(cfg.SubtitleMode || "Default");
  const [status, setStatus] = useState("");

  async function save(patch) {
    setStatus("Saving…");
    try {
      const next = {
        ...cfg,
        AudioLanguagePreference: audioLang,
        SubtitleLanguagePreference: subLang,
        SubtitleMode: subMode,
        ...patch,
      };
      await api(
        "/Users/Configuration",
        { userId: user.Id },
        "POST",
        next,
      );
      setStatus("Saved to Jellyfin profile");
    } catch {
      setStatus("Could not update Jellyfin profile");
    }
  }

  const langs = [
    ["", "Server default"],
    ["eng", "English"],
    ["jpn", "Japanese"],
    ["hin", "Hindi"],
    ["spa", "Spanish"],
    ["fra", "French"],
    ["deu", "German"],
    ["kor", "Korean"],
    ["zho", "Chinese"],
  ];

  return (
    <>
      <label className="setting">
        Preferred audio language
        <select
          value={audioLang}
          onChange={(e) => {
            setAudioLang(e.target.value);
            save({ AudioLanguagePreference: e.target.value });
          }}
        >
          {langs.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        Preferred subtitle language
        <select
          value={subLang}
          onChange={(e) => {
            setSubLang(e.target.value);
            save({ SubtitleLanguagePreference: e.target.value });
          }}
        >
          {langs.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        Subtitle mode
        <select
          value={subMode}
          onChange={(e) => {
            setSubMode(e.target.value);
            save({ SubtitleMode: e.target.value });
          }}
        >
          <option value="Default">Default</option>
          <option value="Always">Always</option>
          <option value="OnlyForced">Only forced</option>
          <option value="Smart">Smart</option>
          <option value="None">None</option>
        </select>
      </label>
      {status && <small>{status}</small>}
    </>
  );
}

function Preferences({ route, logout }) {
  const { user, prefs, update, downloads, download } = useSession();
  const [views, wait] = useData(
    () => (route === "sources" ? api("/UserViews", { userId: user.Id }) : null),
    [route],
  );
  const check = (key, label) => (
    <label className="setting">
      {label}
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={() => update({ ...prefs, [key]: !prefs[key] })}
      />
    </label>
  );
  return (
    <div className="page">
      <PageHeader
        category={pageCategory(route)}
        title={nav.find((x) => x[0] === route)?.[1] || "Profile"}
      />
      {route === "sources" ? (
        <>
          <p>{localStorage.server}</p>
          {views ? <Libraries items={views.Items} /> : wait}
        </>
      ) : route === "downloads" ? (
        <>
          <p>
            Original files requested on this device. Check your browser’s
            downloads for file locations and transfer status.
          </p>
          {downloads.map((i) => (
            <div className="setting" key={i.Id}>
              <a href={"#" + itemPath(i)}>{i.Name}</a>
              <button onClick={() => download(i)}>
                <Download />
                Download again
              </button>
            </div>
          ))}
        </>
      ) : (
        <div className="options">
          <h2>
            <Avatar />
            {user.Name}
          </h2>
          <p>{localStorage.server}</p>
          {route === "settings" ? (
            <>
              {check("rotate", "Rotate featured movies")}
              {check("autoplay", "Play next episode automatically")}
              {check("subs", "Use server subtitle defaults")}
              <label className="setting">
                Show Continue Watching on Home
                <input
                  type="checkbox"
                  checked={prefs.showResume !== false}
                  onChange={() =>
                    update({
                      ...prefs,
                      showResume: prefs.showResume === false,
                    })
                  }
                />
              </label>
              <label className="setting">
                Show Recently Added on Home
                <input
                  type="checkbox"
                  checked={prefs.showRecent !== false}
                  onChange={() =>
                    update({
                      ...prefs,
                      showRecent: prefs.showRecent === false,
                    })
                  }
                />
              </label>
              <label className="setting">
                Show Next Up on Home
                <input
                  type="checkbox"
                  checked={prefs.showNextUp !== false}
                  onChange={() =>
                    update({
                      ...prefs,
                      showNextUp: prefs.showNextUp === false,
                    })
                  }
                />
              </label>
              <label className="setting">
                Show Libraries on Home
                <input
                  type="checkbox"
                  checked={prefs.showLibraries !== false}
                  onChange={() =>
                    update({
                      ...prefs,
                      showLibraries: prefs.showLibraries === false,
                    })
                  }
                />
              </label>
              <label className="setting">
                Streaming bitrate
                <select
                  value={prefs.rate}
                  onChange={(e) =>
                    update({ ...prefs, rate: Number(e.target.value) })
                  }
                >
                  {BITRATES_MBPS.map((n) => (
                    <option key={n} value={n}>
                      {n ? n + " Mbps" : "Original preferred"}
                    </option>
                  ))}
                </select>
              </label>
              <ServerLanguagePrefs user={user} />
            </>
          ) : (
            <>
              <button onClick={() => go("history")}>
                <History />
                Watch history
              </button>
              <button onClick={() => go("settings")}>
                <Settings />
                Settings
              </button>
            </>
          )}
          <button onClick={logout}>
            <LogOut />
            Sign out to switch profiles
          </button>
        </div>
      )}
    </div>
  );
}

export { Preferences };
