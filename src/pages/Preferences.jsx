import { Dropdown } from "../components/Dropdown.jsx";
import { useEffect, useState } from "react";
import { homeRows, rowOrder } from "./Home.jsx";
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
  const { userConfig, setUserConfig } = useSession();
  const [cfg, setCfg] = useState(
    () => userConfig || user.Configuration || null,
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api("/Users/Me", {}, "GET", undefined, controller.signal)
      .then((me) => {
        if (!controller.signal.aborted && me?.Configuration) {
          setCfg(me.Configuration);
          setUserConfig?.(me.Configuration);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user.Id]);

  const audioLang = cfg?.AudioLanguagePreference || "";
  const subLang = cfg?.SubtitleLanguagePreference || "";
  const subMode = cfg?.SubtitleMode || "Default";

  async function save(patch) {
    if (!cfg) {
      setStatus("Could not load current Jellyfin profile settings.");
      return;
    }
    const next = { ...cfg, ...patch };
    setCfg(next);
    setSaving(true);
    setStatus("Saving…");
    try {
      await api("/Users/Configuration", { userId: user.Id }, "POST", next);
      setUserConfig?.(next);
      setStatus("Saved to Jellyfin profile");
    } catch {
      setCfg(cfg);
      setStatus("Could not update Jellyfin profile");
    } finally {
      setSaving(false);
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

  const disabled = loading || saving || !cfg;

  return (
    <>
      <label className="setting">
        Preferred audio language
        <Dropdown
          disabled={disabled}
          aria-label="Preferred audio language" value={audioLang}
          onChange={(e) => save({ AudioLanguagePreference: e.target.value })}
        >
          {langs.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </Dropdown>
      </label>
      <label className="setting">
        Preferred subtitle language
        <Dropdown
          disabled={disabled}
          aria-label="Preferred subtitle language" value={subLang}
          onChange={(e) => save({ SubtitleLanguagePreference: e.target.value })}
        >
          {langs.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </Dropdown>
      </label>
      <label className="setting">
        Subtitle mode
        <Dropdown
          disabled={disabled}
          aria-label="Subtitle mode" value={subMode}
          onChange={(e) => save({ SubtitleMode: e.target.value })}
        >
          <option value="Default">Default</option>
          <option value="Always">Always</option>
          <option value="OnlyForced">Only forced</option>
          <option value="Smart">Smart</option>
          <option value="None">None</option>
        </Dropdown>
      </label>
      <label className="setting">
        Play default audio track
        <input
          type="checkbox"
          disabled={disabled}
          checked={cfg?.PlayDefaultAudioTrack !== false}
          onChange={() =>
            save({
              PlayDefaultAudioTrack: cfg?.PlayDefaultAudioTrack === false,
            })
          }
        />
      </label>
      <label className="setting">
        Remember audio selections
        <input
          type="checkbox"
          disabled={disabled}
          checked={cfg?.RememberAudioSelections !== false}
          onChange={() =>
            save({
              RememberAudioSelections: cfg?.RememberAudioSelections === false,
            })
          }
        />
      </label>
      <label className="setting">
        Remember subtitle selections
        <input
          type="checkbox"
          disabled={disabled}
          checked={cfg?.RememberSubtitleSelections !== false}
          onChange={() =>
            save({
              RememberSubtitleSelections:
                cfg?.RememberSubtitleSelections === false,
            })
          }
        />
      </label>
      {status && <small role="status">{status}</small>}
    </>
  );
}

function PasswordEditor({ user }) {
  const [msg, say] = useState(""),
    [saving, set] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { current, next, again } = Object.fromEntries(new FormData(form));
    if (next !== again) return say("The new passwords do not match.");
    set(true);
    say("");
    try {
      await api("/veil/password", {}, "POST", {
        current,
        next,
        account: user.Id,
      });
      form.reset();
      say("Password updated.");
    } catch (e) {
      say(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <details>
      <summary>Change password</summary>
      <form onSubmit={submit}>
        <label>
          Current password
          <input
            type="password"
            name="current"
            autoComplete="current-password"
          />
        </label>
        <label>
          New password
          <input
            type="password"
            name="next"
            autoComplete="new-password"
            required
          />
        </label>
        <label>
          Repeat new password
          <input
            type="password"
            name="again"
            autoComplete="new-password"
            required
          />
        </label>
        <button disabled={saving}>Update password</button>
        {msg && <p role="status">{msg}</p>}
      </form>
    </details>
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
              <label className="setting">
                Auto-skip intros
                <input
                  type="checkbox"
                  checked={!!prefs.autoSkipIntro}
                  onChange={() =>
                    update({
                      ...prefs,
                      autoSkipIntro: !prefs.autoSkipIntro,
                    })
                  }
                />
              </label>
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
                Show Because You Watched on Home
                <input
                  type="checkbox"
                  checked={prefs.showBecause !== false}
                  onChange={() =>
                    update({
                      ...prefs,
                      showBecause: prefs.showBecause === false,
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
                <Dropdown
                  aria-label="Streaming bitrate" value={prefs.rate}
                  onChange={(e) =>
                    update({ ...prefs, rate: Number(e.target.value) })
                  }
                >
                  {BITRATES_MBPS.map((n) => (
                    <option key={n} value={n}>
                      {n ? n + " Mbps" : "Original preferred"}
                    </option>
                  ))}
                </Dropdown>
              </label>
              <h2>Home order</h2>
              {rowOrder(prefs.homeOrder).map((key, n, order) => {
                function move(delta) {
                  const copy = order.slice();
                  copy.splice(n, 1);
                  copy.splice(n + delta, 0, key);
                  update({ ...prefs, homeOrder: copy });
                }
                return (
                  <div key={key} className="home-order">
                    <span>{homeRows[key]}</span>
                    <button
                      disabled={!n}
                      aria-label={"Move " + homeRows[key] + " up"}
                      onClick={() => move(-1)}
                    >
                      ↑
                    </button>
                    <button
                      disabled={n === order.length - 1}
                      aria-label={"Move " + homeRows[key] + " down"}
                      onClick={() => move(1)}
                    >
                      ↓
                    </button>
                  </div>
                );
              })}
              <ServerLanguagePrefs user={user} />
            </>
          ) : (
            <>
              {user.Policy?.EnableUserPreferenceAccess !== false && (
                <PasswordEditor user={user} />
              )}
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
