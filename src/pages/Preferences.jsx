import "../styles/settings.css";
import { Dropdown } from "../components/Dropdown.jsx";
import { SortableList } from "../components/SortableList.jsx";
import { useState } from "react";
import { LANGUAGES, languageOrder } from "../player/languagePrefs.mjs";
import { homeRows, rowOrder } from "./Home.jsx";
import { BITRATES_MBPS } from "../player/bitrates.js";
import {
  Settings,
  History,
  LogOut,
  Languages,
  PlayCircle,
  Home as HomeIcon,
  ChevronRight,
} from "lucide-react";
import { api } from "../services/api.js";
import { useSession } from "../app/session.js";
import { nav, go } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import { Avatar } from "../components/Sidebar.jsx";
import PageHeader, { pageCategory } from "../components/PageHeader.jsx";
import { Libraries, Grid } from "../components/MediaList.jsx";
import { DownloadsPage } from "./Downloads.jsx";

function LanguagePreferences({ user }) {
  const { prefs, update, userConfig } = useSession();
  const cfg = userConfig || user.Configuration || {};
  const labels = Object.fromEntries(
    LANGUAGES.map(([code, label]) => [code, label]),
  );
  function setOrder(kind, order) {
    update((prev) => ({
      ...prev,
      languageOrder: { ...prev.languageOrder, [kind]: order },
    }));
  }
  return (
    <section className="settings-card language-preferences">
      <h2>
        <Languages size={21} /> Playback languages
      </h2>
      <p>
        Drag to set language priority. Movie and show preferences take precedence.
      </p>
      <div className="language-columns">
        {["audio", "sub"].map((kind) => {
          const name = kind === "audio" ? "Audio" : "Subtitle";
          const order = languageOrder(prefs, cfg, kind);
          const available = LANGUAGES.filter(([code]) => !order.includes(code));
          return (
            <div className="language-order" key={kind}>
              <h3>{name} language priority</h3>
              <SortableList
                label={name + " language priority"}
                items={order}
                getLabel={(code) => labels[code] || code}
                itemContext={name.toLowerCase()}
                numbered
                onChange={(next) => setOrder(kind, next)}
                onRemove={(code) => setOrder(kind, order.filter((c) => c !== code))}
              />
              <Dropdown
                aria-label={`Add ${name.toLowerCase()} language`}
                value=""
                disabled={!available.length}
                onChange={(e) => setOrder(kind, [...order, e.target.value])}
              >
                <option value="" disabled>
                  Add a language
                </option>
                {available.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </Dropdown>
              <small>
                {kind === "audio"
                  ? "Other languages: default or first available track."
                  : "Other languages: default track, otherwise off."}
              </small>
            </div>
          );
        })}
      </div>
      <label className="setting">
        Subtitle mode
        <Dropdown
          aria-label="Subtitle mode"
          value={prefs.subtitleMode || cfg.SubtitleMode || "Default"}
          onChange={(e) =>
            update((prev) => ({ ...prev, subtitleMode: e.target.value }))
          }
        >
          <option value="Default">Default</option>
          <option value="Always">Always</option>
          <option value="OnlyForced">Only forced</option>
          <option value="Smart">Smart</option>
          <option value="None">None</option>
        </Dropdown>
      </label>
    </section>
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
function SettingSwitch({ label, checked, onChange }) {
  return (
    <label className="settings-switch-row">
      <span>{label}</span>
      <input
        className="settings-switch"
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={onChange}
      />
    </label>
  );
}

function SettingsPanel({ user, prefs, update, logout }) {
  const toggle = (key, label, defaultValue = false) => (
    <SettingSwitch
      key={key}
      label={label}
      checked={prefs[key] ?? defaultValue}
      onChange={() =>
        update((prev) => ({ ...prev, [key]: !(prev[key] ?? defaultValue) }))
      }
    />
  );
  return (
    <div className="settings-layout">
      <a className="settings-account" href="#profile">
        <Avatar />
        <div>
          <strong>{user.Name}</strong>
          <small>{localStorage.server}</small>
        </div>
        <ChevronRight size={19} />
      </a>
      <div className="settings-grid">
        <section className="settings-card">
          <h2>
            <PlayCircle size={21} /> Playback
          </h2>
          {toggle("autoplay", "Play next episode automatically", true)}
          {toggle("autoSkipIntro", "Always skip intros")}
          {toggle("subs", "Enable subtitles by default", true)}
          <label className="setting">
            Streaming bitrate
            <Dropdown
              aria-label="Streaming bitrate"
              value={prefs.rate ?? 0}
              onChange={(e) =>
                update((prev) => ({ ...prev, rate: Number(e.target.value) }))
              }
            >
              {BITRATES_MBPS.map((n) => (
                <option key={n} value={n}>
                  {n ? n + " Mbps" : "Auto (adaptive)"}
                </option>
              ))}
            </Dropdown>
          </label>
        </section>
        <section className="settings-card">
          <h2>
            <HomeIcon size={21} /> Home
          </h2>
          {toggle("rotate", "Rotate featured movies", true)}
          <p className="settings-order-hint">Drag sections to reorder. Use the switches to show or hide them.</p>
          <SortableList
            label="Home sections"
            items={rowOrder(prefs.homeOrder)}
            getLabel={(key) => homeRows[key]}
            onChange={(homeOrder) => update((prev) => ({ ...prev, homeOrder }))}
            renderAction={(key) => {
              const prefKey = {
                resume: "showResume", recent: "showRecent", next: "showNextUp",
                because: "showBecause", libraries: "showLibraries",
              }[key];
              return (
                <input
                  className="settings-switch"
                  type="checkbox"
                  role="switch"
                  aria-label={"Show " + homeRows[key]}
                  checked={prefs[prefKey] !== false}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    update((prev) => ({ ...prev, [prefKey]: checked }));
                  }}
                />
              );
            }}
          />
        </section>
        <LanguagePreferences user={user} />
      </div>
      <button className="settings-signout" onClick={logout}>
        <LogOut size={18} /> Sign out to switch profiles
      </button>
    </div>
  );
}

function Preferences({ route, logout }) {
  const { user, prefs, update } = useSession();
  const [views, wait] = useData(
    () => (route === "sources" ? api("/UserViews", { userId: user.Id }) : null),
    [route],
  );
  return (
    <div className="page">
      <PageHeader
        category={pageCategory(route)}
        title={nav.find((x) => x[0] === route)?.[1] || "Profile"}
      />
      {route === "sources" ? (
        <div className="library-overview">
          {views ? <Libraries items={views.Items} /> : wait}
          <Grid
            route="playlists"
            heading="Playlists"
            sectionClass="library-playlists"
            optional
            query={{ includeItemTypes: "Playlist", sortBy: "SortName", sortOrder: "Ascending" }}
          />
          <section className="library-collections" aria-labelledby="library-collections-title">
            <h2 id="library-collections-title">Collections</h2>
            <Grid
              route="collections"
              query={{ includeItemTypes: "BoxSet", sortBy: "SortName", sortOrder: "Ascending" }}
              emptyText="No collections in your library yet."
            />
          </section>
        </div>
      ) : route === "downloads" ? (
        <DownloadsPage />
      ) : route === "settings" ? (
        <SettingsPanel
          user={user}
          prefs={prefs}
          update={update}
          logout={logout}
        />
      ) : (
        <div className="options">
          <h2>
            <Avatar />
            {user.Name}
          </h2>
          <p>{localStorage.server}</p>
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
