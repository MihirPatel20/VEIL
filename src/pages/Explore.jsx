import { createPortal } from "react-dom";
import { Tooltip } from "../components/Tooltip.jsx";
import { Dropdown } from "../components/Dropdown.jsx";
import { useState, useRef, useEffect, useId } from "react";
import {
  ArrowUp,
  ArrowDown,
  Minus,
  Shuffle,
  Play,
  ListPlus,
  Clock,
  Check,
  Search,
  X,
} from "lucide-react";
import { api, list, art, title } from "../services/api.js";
import { useSession } from "../app/session.js";
import { itemPath, go } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import PageHeader from "../components/PageHeader.jsx";
import { Card, Grid } from "../components/MediaList.jsx";
import "../styles/explore.css";

const sections = {
  Playlists: "Playlists",
  Later: "Watch later",
  Genres: "Genres",
  Studios: "Studios",
  Upcoming: "Upcoming",
  Missing: "Missing episodes",
  Music: "Music",
  AudioBook: "Audiobooks",
  Photo: "Photos",
  Book: "Books",
  MusicVideo: "Music videos",
  LiveTv: "Live TV",
};
const audioType = (i) => ["Audio", "AudioBook"].includes(i.Type);
function useCommand() {
  const [busy, set] = useState(false),
    lock = useRef(false);
  const { tell } = useSession();
  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    try {
      await action();
    } catch (e) {
      tell(e.message);
    } finally {
      lock.current = false;
      set(false);
    }
  }
  return [busy, run];
}

export function Explore() {
  const [tab, select] = useState("Playlists");
  const { user } = useSession();
  return (
    <div className="page">
      <PageHeader category="Library" title="Explore" />
      <div className="media-filters" aria-label="Browse by">
        {Object.entries(sections)
          .filter(
            ([key]) =>
              key !== "LiveTv" || user.Policy?.EnableLiveTvAccess !== false,
          )
          .map(([key, label]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => select(key)}
            >
              {label}
            </button>
          ))}
      </div>
      {tab === "Later" ? <Later /> : <Directory key={tab} tab={tab} />}
      <WebEntry />
    </div>
  );
}

function Later() {
  const { prefs, update } = useSession();
  const list = Array.isArray(prefs.later) ? prefs.later : [];
  return list.length ? (
    list.map((i) => (
      <div className="entry" key={i.Id}>
        <a href={"#item/" + i.Id}>{i.Name}</a>
        <Tooltip
          title="Remove from Watch later"
          onClick={() =>
            update({ ...prefs, later: list.filter((x) => x.Id !== i.Id) })
          }
        >
          <Minus />
        </Tooltip>
      </div>
    ))
  ) : (
    <p className="empty">
      Choose Watch later on a movie or show to save it here.
    </p>
  );
}
function WebEntry() {
  const [data] = useData(() => api("/veil/account"), []);
  return data?.web ? (
    <p className="web-entry">
      <a href={data.web} target="_blank" rel="noopener noreferrer">
        Open Jellyfin Web ↗
      </a>{" "}
      · Separate sign-in may be required.
    </p>
  ) : null;
}

function Directory({ tab }) {
  const { user } = useSession();
  const [facet, setFacet] = useState(null),
    [kind, change] = useState("MusicArtist"),
    [page, setPage] = useState(0);
  const [tv, setTV] = useState("Channels");
  const isFacet = tab === "Genres" || tab === "Studios";
  const args = { userId: user.Id, limit: 60, startIndex: page * 60 };
  const [data, pending] = useData(
    (signal) => {
      const get = (path) => api(path, args, "GET", undefined, signal);
      if (isFacet) return get("/" + tab);
      if (tab === "Upcoming") return get("/Shows/Upcoming");
      if (tab === "LiveTv")
        return get("/LiveTv/" + tv).then((x) =>
          Array.isArray(x) ? { Items: x } : x,
        );
      return true;
    },
    [tab, tv, page, user.Id],
  );
  if (!data) return pending;
  if (isFacet && facet)
    return (
      <>
        <button className="facet-back" onClick={() => setFacet(null)}>
          ← {sections[tab]}
        </button>
        <h2>{facet.Name}</h2>
        <Grid
          route={tab}
          query={{
            includeItemTypes: "Movie,Series",
            [tab === "Genres" ? "genreIds" : "studioIds"]: facet.Id,
          }}
        />
      </>
    );
  if (data === true) {
    const query = {
      includeItemTypes:
        tab === "Playlists"
          ? "Playlist"
          : tab === "Music"
            ? kind
            : tab === "Missing"
              ? "Episode"
              : tab,
      sortBy: "SortName",
      sortOrder: "Ascending",
    };
    if (tab === "Missing")
      Object.assign(query, { isMissing: true, locationTypes: "Virtual" });
    return (
      <>
        {tab === "Music" && (
          <div className="media-filters">
            {[
              ["MusicArtist", "Artists"],
              ["MusicAlbum", "Albums"],
              ["Audio", "Songs"],
            ].map(([id, label]) => (
              <button
                key={id}
                aria-pressed={kind === id}
                onClick={() => change(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <Grid key={kind} route={tab} query={query} />
      </>
    );
  }
  const rows = data.Items || [];
  return (
    <>
      {tab === "LiveTv" && (
        <div className="media-filters">
          {["Channels", "Programs", "Recordings", "Timers", "SeriesTimers"].map(
            (t) => (
              <button
                aria-pressed={tv === t}
                key={t}
                onClick={() => {
                  setTV(t);
                  setPage(0);
                }}
              >
                {t === "SeriesTimers" ? "Series timers" : t}
              </button>
            ),
          )}
        </div>
      )}
      <div className="explore-index">
        {rows.map((i) =>
          isFacet ? (
            <button key={i.Id} onClick={() => setFacet(i)}>
              {i.Name}
            </button>
          ) : (
            <div key={i.Id}>
              {i.ChannelName && <small>{i.ChannelName} · </small>}
              {tab === "Upcoming" ||
              tv === "Programs" ||
              tv.endsWith("Timers") ? (
                <strong>{title(i)}</strong>
              ) : (
                <a href={"#item/" + i.Id}>{title(i)}</a>
              )}
              {(i.StartDate || i.PremiereDate) && (
                <small>
                  {new Date(i.StartDate || i.PremiereDate).toLocaleString()}
                </small>
              )}
              {i.CurrentProgram && <small>{i.CurrentProgram.Name}</small>}
            </div>
          ),
        )}
      </div>
      {!rows.length && (
        <p className="empty">No {sections[tab].toLowerCase()} available.</p>
      )}
      {data.TotalRecordCount > 60 && !tv.endsWith("Timers") && (
        <div className="pager">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          {page + 1}
          <button
            disabled={(page + 1) * 60 >= data.TotalRecordCount}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}

export function SaveToList({ item }) {
  const [type, toggle] = useState("");
  const { prefs, update } = useSession();
  const later = Array.isArray(prefs.later) ? prefs.later : [];
  const added = later.some((x) => x.Id === item.Id);
  return (
    <div className="list-actions">
      {["BoxSet","Playlist"].map(kind=><button key={kind} aria-expanded={type===kind} onClick={()=>toggle(type===kind?"":kind)}><ListPlus/>Add to {kind==="BoxSet"?"collection":"playlist"}</button>)}
      {type && <ListPicker key={type} initialType={type} item={item} close={()=>toggle("")}/>}
      <button
        aria-pressed={added}
        onClick={() =>
          update({
            ...prefs,
            later: added
              ? later.filter((x) => x.Id !== item.Id)
              : [...later, { Id: item.Id, Name: title(item) }],
          })
        }
      >
        {added ? <Check size={17} aria-hidden="true" /> : <Clock size={17} aria-hidden="true" />}
        {added ? "Remove from Watch later" : "Watch later"}
      </button>

    </div>
  );
}
function ListPicker({ item, close, initialType }) {
  const { user, tell } = useSession();
  const [type, change] = useState(initialType),
    [target, pick] = useState(""),
    [name, rename] = useState("");
  const [busy, run] = useCommand();
  const dialogRef = useRef(null);
  const [data, pending] = useData(
    (signal) =>
      list(user.Id, { includeItemTypes: type, sortBy: "SortName" }, signal),
    [type, user.Id],
  );
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);
  const path = type === "Playlist" ? "/Playlists" : "/Collections";
  function submit(e) {
    e?.preventDefault();
    run(async () => {
      const result = target
        ? await api(
            path + "/" + target + "/Items",
            { ids: item.Id, userId: user.Id },
            "POST",
          )
        : type === "Playlist"
          ? await api(path, {}, "POST", {
              Name: name.trim(),
              Ids: [item.Id],
              UserId: user.Id,
              IsPublic: false,
            })
          : await api(path, { name: name.trim(), ids: item.Id }, "POST");
      const id = target || result?.Id;
      if (!id)
        throw Error(
          "List update could not be confirmed. Refresh before retrying.",
        );
      tell("List updated");
      close();
      go((type === "Playlist" ? "playlist/" : "item/") + id);
    });
  }
  const heading = type === "Playlist" ? "Add to playlist" : "Add to collection";
  return createPortal(
    <dialog
      ref={dialogRef}
      className="ae-panel list-dialog"
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <header>
        <h2>{heading}</h2>
        <button
          type="button"
          aria-label="Close dialog"
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </header>
      <form className="ae-body list-dialog-form" onSubmit={submit}>
        <label className="list-dialog-field">
          <span>Type</span>
          <Dropdown
            aria-label="List type"
            disabled={busy}
            value={type}
            onChange={(e) => {
              change(e.target.value);
              pick("");
            }}
          >
            <option value="Playlist">Playlist</option>
            <option value="BoxSet">Collection</option>
          </Dropdown>
        </label>
        {!data ? (
          pending
        ) : (
          <>
            <label className="list-dialog-field">
              <span>Destination</span>
              <Dropdown
                disabled={busy}
                aria-label="Destination"
                value={target}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Create new</option>
                {data.Items.map((i) => (
                  <option key={i.Id} value={i.Id}>
                    {i.Name}
                  </option>
                ))}
              </Dropdown>
            </label>
            {!target && (
              <label className="list-dialog-field">
                <span>Name</span>
                <input
                  aria-label="List name"
                  disabled={busy}
                  maxLength={180}
                  placeholder={
                    type === "Playlist" ? "Playlist name" : "Collection name"
                  }
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        <div className="list-dialog-actions">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary"
            disabled={busy || !data || (!target && !name.trim())}
          >
            {busy ? "Saving…" : target ? "Add" : "Create"}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}

export function QueueButtons({ items }) {
  const { playList } = useSession();
  return (
    <div className="list-actions">
      <button onClick={() => playList(items)}>
        <Play size={16} />
        Play all
      </button>
      <button onClick={() => playList(items, true)}>
        <Shuffle size={16} />
        Shuffle
      </button>
    </div>
  );
}
export function Playlist({ id, collection }) {
  const { user, tell } = useSession();
  const [version, reload] = useState(0),
    [busy, run] = useCommand();
  const path = (collection ? "/Collections/" : "/Playlists/") + id + "/Items";
  const [data, pending] = useData(
    async (signal) => {
      const get = (url, q) =>
        api(url, { userId: user.Id, ...q }, "GET", undefined, signal);
      const [owner, rows] = await Promise.all([
        collection || get("/Items/" + id),
        collection
          ? get("/Items", { parentId: id, recursive: false })
          : get(path),
      ]);
      return { owner, rows: rows.Items || [] };
    },
    [id, version, user.Id],
  );
  if (!data) return pending;
  const { owner, rows } = data;
  const seen = new Set(),
    duplicates = new Set();
  if (!collection)
    for (const i of rows) {
      if (seen.has(i.PlaylistItemId)) duplicates.add(i.PlaylistItemId);
      seen.add(i.PlaylistItemId);
    }
  function modify(i, entry, to) {
    const remove = to === undefined;
    if (
      remove &&
      !window.confirm(
        "Remove " +
          title(i) +
          " from " +
          owner.Name +
          "? The media file will stay in your library.",
      )
    )
      return;
    run(async () => {
      if (remove)
        await api(
          path,
          collection ? { ids: entry } : { entryIds: entry },
          "DELETE",
        );
      else await api(path + "/" + entry + "/Move/" + to, {}, "POST");
      reload((n) => n + 1);
      tell(remove ? "Removed from list" : "Order updated");
    });
  }
  return (
    <div className={collection ? "list-contents" : "page list-contents"}>
      {!collection && <PageHeader category="Playlist" title={owner.Name} />}
      {!collection && (
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              const name = prompt("Playlist name", owner.Name)?.trim();
              if (name && name !== owner.Name) {
                await api("/veil/rename-playlist", {}, "POST", {
                  id,
                  name,
                  account: user.Id,
                });
                reload((n) => n + 1);
              }
            })
          }
        >
          Rename playlist
        </button>
      )}
      {!rows.length ? (
        <p className="empty">This list is empty.</p>
      ) : (
        <>
          {rows.some(
            (i) =>
              i.MediaType === "Video" ||
              ["Movie", "Video", "Episode"].includes(i.Type),
          ) && <QueueButtons items={rows} />}
          {duplicates.size > 0 && (
            <p role="status">
              Jellyfin returned identical entry IDs. Edits to repeated entries
              are disabled to keep both copies safe.
            </p>
          )}
          {collection ? (
            <div className="grid">
              {rows.map((i) => (
                <div key={i.Id}>
                  <Card item={i} caption="collection" />
                  <Tooltip
                    disabled={busy}
                    title="Remove from collection"
                    onClick={() => modify(i, i.Id)}
                  >
                    <Minus size={14} /> Remove
                  </Tooltip>
                </div>
              ))}
            </div>
          ) : (
            rows.map((i, n) => {
              const entry = duplicates.has(i.PlaylistItemId)
                ? null
                : i.PlaylistItemId;
              return (
                <div className="entry" key={n + "-" + i.Id}>
                  <a href={"#" + itemPath(i)}>
                    {n + 1}. {title(i)}
                  </a>
                  {!collection && entry && (
                    <>
                      <Tooltip
                        title="Move up"
                        disabled={busy || !n}
                        onClick={() => modify(i, entry, n - 1)}
                      >
                        <ArrowUp />
                      </Tooltip>
                      <Tooltip
                        title="Move down"
                        disabled={busy || n === rows.length - 1}
                        onClick={() => modify(i, entry, n + 1)}
                      >
                        <ArrowDown />
                      </Tooltip>
                    </>
                  )}
                  {entry && (
                    <Tooltip
                      title="Remove from list"
                      disabled={busy}
                      onClick={() => modify(i, entry)}
                    >
                      <Minus />
                    </Tooltip>
                  )}
                </div>
              );
            })
          )}
        </>
      )}
    </div>
  );
}

export function canFindSubtitles(item, user) {
  return ["Movie", "Episode", "Video"].includes(item.Type) &&
    Boolean(user.Policy?.IsAdministrator || user.Policy?.EnableSubtitleManagement);
}
export function MediaPanel({ item, skipSubtitleSearch = false }) {
  const { user } = useSession();
  if (item.Type === "BoxSet")
    return <Playlist id={item.Id} collection={item} />;
  if (item.Type === "Photo")
    return (
      <img
        className="full-photo"
        src={art(item, "Primary", 2560)}
        alt={item.Name}
      />
    );
  if (audioType(item)) return <AudioPanel item={item} />;
  if (item.Type === "Book" && user.Policy?.EnableContentDownloading !== false)
    return (
      <a download href={"/jf/Items/" + item.Id + "/Download"}>
        Download book
      </a>
    );
  if (item.Type === "MusicArtist")
    return (
      <Grid
        route="albums"
        query={{ artistIds: item.Id, includeItemTypes: "MusicAlbum" }}
      />
    );
  if (item.Type === "TvChannel") return <WebEntry />;
  if (!skipSubtitleSearch && canFindSubtitles(item, user))
    return <SubtitleSearch item={item} />;
  return null;
}
function AudioPanel({ item }) {
  const [lyrics] = useData(
    () => api("/Audio/" + item.Id + "/Lyrics").catch(() => null),
    [item.Id],
  );
  const ref = useRef(null);
  const { user, tell } = useSession();
  useEffect(() => {
    const audio = ref.current;
    let active = false;
    function report(path) {
      api("/Sessions/Playing" + path, {}, "POST", {
        ItemId: item.Id,
        MediaSourceId: item.MediaSources?.[0]?.Id || item.Id,
        PositionTicks: Math.round(audio.currentTime * 1e7),
        IsPaused: audio.paused,
        PlayMethod: "DirectPlay",
      }).catch(() => tell("Could not sync audio position."));
    }
    const start = () => {
      if (!active) {
        active = true;
        report("");
      }
    };
    const progress = () => {
      if (active) report("/Progress");
    };
    const stop = () => {
      if (active) {
        active = false;
        report("/Stopped");
      }
    };
    const resume = () => {
      if (item.Type === "AudioBook" && item.UserData?.PlaybackPositionTicks)
        audio.currentTime = item.UserData.PlaybackPositionTicks / 1e7;
    };
    audio.addEventListener("loadedmetadata", resume);
    audio.addEventListener("playing", start);
    audio.addEventListener("pause", progress);
    audio.addEventListener("ended", stop);
    const timer = setInterval(() => {
      if (!audio.paused) progress();
    }, 10000);
    return () => {
      clearInterval(timer);
      stop();
      audio.removeEventListener("loadedmetadata", resume);
      audio.removeEventListener("playing", start);
      audio.removeEventListener("pause", progress);
      audio.removeEventListener("ended", stop);
      audio.pause();
    };
  }, [item.Id, user.Id]);
  return (
    <>
      <audio
        controls
        preload="metadata"
        ref={ref}
        src={"/jf/Audio/" + item.Id + "/stream?static=true"}
        onError={() => tell("Audio format unavailable in this browser.")}
      />
      {lyrics?.Lyrics?.length > 0 && (
        <details>
          <summary>Lyrics</summary>
          {lyrics.Lyrics.map((line, n) => (
            <p key={n}>{line.Text}</p>
          ))}
        </details>
      )}
    </>
  );
}

export function SubtitleSearch({ item, toolbar = false }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const [language, setLanguage] = useState("eng"),
    [rows, setRows] = useState(null),
    [busy, run] = useCommand();
  const { tell } = useSession();
  const base = "/Items/" + item.Id + "/RemoteSearch/Subtitles/";
  const panel = (
    <div id={panelId} className="subtitle-search-panel">
      <div className="list-actions">
        <input
          aria-label="Subtitle language code"
          maxLength={3}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value.toLowerCase());
            setRows(null);
          }}
          disabled={busy}
        />
        <button
          disabled={busy || !/^[a-z]{3}$/.test(language)}
          onClick={() => run(async () => setRows(await api(base + language)))}
        >
          Search providers
        </button>
      </div>
      {rows?.length === 0 && (
        <p>No matches. Check the configured subtitle providers.</p>
      )}
      {rows?.map((s) => (
        <div className="entry" key={s.Id}>
          {s.Name || s.Provider}
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                if (!confirm("Download this subtitle to the shared library?"))
                  return;
                await api(base + encodeURIComponent(s.Id), {}, "POST");
                tell("Subtitle download requested. Reopen to refresh tracks.");
                setRows(null);
              })
            }
          >
            Download
          </button>
        </div>
      ))}
    </div>
  );
  if (toolbar) return (
    <>
      <button type="button" className="detail-subtitle-trigger" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(v => !v)}>
        <Search size={17} aria-hidden="true" /> Find subtitles
      </button>
      <div className="detail-subtitle-panel" hidden={!open}>{panel}</div>
    </>
  );
  return <details className="subtitle-search"><summary>Find subtitles</summary>{panel}</details>;
}
