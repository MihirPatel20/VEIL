import { BITRATES_MBPS } from "../player/bitrates.js";
import { Download, Settings, History, LogOut } from "lucide-react";
import { api } from "../services/api.js";
import { useSession } from "../app/session.js";
import { nav, go, itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import { Avatar } from "../components/Sidebar.jsx";
import PageHeader, { pageCategory } from "../components/PageHeader.jsx";
import { Libraries } from "../components/MediaList.jsx";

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
