import { createPortal } from "react-dom";
import { Tooltip } from "../components/Tooltip.jsx";
import { SortableList } from "../components/SortableList.jsx";
import { ContextMenu } from "../components/ContextMenu.jsx";
import { PlaylistPosterAction } from "../components/PlaylistPosterAction.jsx";
import { Artwork } from "../components/Artwork.jsx";
import { useState, useRef, useEffect, useId } from "react";
import {
  Minus,
  Shuffle,
  Play,
  ListPlus,
  FolderPlus,
  Folder,
  ListMusic,
  Plus,
  Clock3,
  Clock,
  Check,
  Search,
  X,
  Compass,
  Pencil,
  EllipsisVertical,
} from "lucide-react";
import { api, list, art, title, params } from "../services/api.js";
import { playlistTargetIds, readListMembership } from "../services/listMembership.js";
import { useSession } from "../app/session.js";
import { itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import PageHeader from "../components/PageHeader.jsx";
import { Card, Grid } from "../components/MediaList.jsx";
import "../styles/explore.css";

const sections = {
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
  const [tab, select] = useState("Genres");
  const { user } = useSession();
  return (
    <div className="page">
      <PageHeader category="Library" title="Explore" />
      <div className="explore-preview" role="note">
        <Compass aria-hidden="true" />
        <div>
          <strong>Explore is a work in progress</strong>
          <p>Discovering movies and shows beyond your Jellyfin library is coming in a future update. You can still browse your library here.</p>
        </div>
      </div>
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
      <Directory key={tab} tab={tab} />
      <WebEntry />
    </div>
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
      includeItemTypes: tab === "Music" ? kind : tab === "Missing" ? "Episode" : tab,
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
  return (
    <div className="list-actions">
      {["BoxSet","Playlist"].map(kind=><button key={kind} aria-expanded={type===kind} onClick={()=>toggle(type===kind?"":kind)}>{kind === "BoxSet" ? <FolderPlus /> : <ListPlus />}Add to {kind==="BoxSet"?"collection":"playlist"}</button>)}
      {type && <ListPicker key={type} initialType={type} item={item} close={()=>toggle("")}/>}


    </div>
  );
}
function ListPicker({ item, close, initialType: type }) {
  const { user, tell } = useSession();
  const [creating, setCreating] = useState(false),
    [name, rename] = useState(""),
    [error, setError] = useState(""),
    [membershipVersion, refreshMembership] = useState(0);
  const [busy, run] = useCommand();
  const dialogRef = useRef(null);
  const [data, pending] = useData(
    (signal) =>
      list(user.Id, { includeItemTypes: type, sortBy: "SortName", sortOrder: "Ascending" }, signal),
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
  const playlist = type === "Playlist";
  const kind = playlist ? "playlist" : "collection";
  const DestinationIcon = playlist ? ListMusic : Folder;
  const destinations = (data?.Items || []).filter((i) => i.Id !== item.Id);
  const path = playlist ? "/Playlists" : "/Collections";
  const [membership] = useData(async (signal) => {
    if (!destinations.length) return {};
    const result = {};
    let targetIds;
    try {
      targetIds = playlist ? await playlistTargetIds(item, user.Id, signal) : [item.Id];
    } catch {
      return Object.fromEntries(destinations.map(i => [i.Id, { status: "error" }]));
    }
    // Limit concurrent requests when an account owns many playlists.
    let next = 0;
    async function worker() {
      while (next < destinations.length && !signal.aborted) {
        const destination = destinations[next++];
        try {
          result[destination.Id] = await readListMembership({ destination, item, targetIds, playlist, userId: user.Id, signal });
        } catch {
          result[destination.Id] = { status: "error" };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(destinations.length, 4) }, worker));
    return result;
  }, [item.Id, type, user.Id, destinations.map(i => i.Id), membershipVersion]);

  function save(destination) {
    if (busy || (!destination && !name.trim())) return;
    const state = destination && membership?.[destination.Id];
    if (destination && !["available", "partial"].includes(state?.status)) return;
    run(async () => {
      setError("");
      try {
        if (destination) {
          // For a partially added series, append only the missing episodes.
          const ids = state.status === "partial" ? state.missing : [item.Id];
          for (let start = 0; start < ids.length; start += 80) {
            await api(path + "/" + destination.Id + "/Items", {
              ids: ids.slice(start, start + 80).join(","), userId: user.Id,
            }, "POST");
          }
        } else {
          const result = playlist
            ? await api(path, {}, "POST", {
                Name: name.trim(),
                Ids: [item.Id],
                UserId: user.Id,
                IsPublic: false,
              })
            : await api(path, { name: name.trim(), ids: item.Id }, "POST");
          if (!result?.Id)
            throw Error("List update could not be confirmed. Refresh before retrying.");
        }
      } catch (e) {
        setError(e.message || "Could not save. Please try again.");
        refreshMembership(n => n + 1);
        return;
      }
      tell("Added to " + (destination?.Name || name.trim()));
      close();
      if (!destination) window.dispatchEvent(new CustomEvent("veil:list-created", { detail: type }));
    });
  }

  const heading = creating ? "Create new " + kind : "Add to " + kind;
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
      <div className="ae-body list-dialog-form" aria-busy={busy}>
        {error && <p className="list-dialog-error" role="alert">{error}</p>}
        {!data ? (
          pending
        ) : creating ? (
          <form
            className="list-create-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <label className="list-dialog-field">
              <span>{playlist ? "Playlist name" : "Collection name"}</span>
              <input
                autoFocus
                disabled={busy}
                maxLength={180}
                placeholder={playlist ? "Playlist name" : "Collection name"}
                value={name}
                onChange={(e) => rename(e.target.value)}
                required
              />
            </label>
            <div className="list-dialog-actions">
              <button type="button" disabled={busy} onClick={() => { setError(""); setCreating(false); }}>
                Back
              </button>
              <button type="submit" className="primary" disabled={busy || !name.trim()}>
                {busy ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        ) : (
          <>
            {destinations.length > 0 && (
              <div
                className="list-destinations"
                role="group"
                aria-label={playlist ? "Existing playlists" : "Existing collections"}
              >
                {destinations.map((destination) => {
                  const state = membership?.[destination.Id];
                  const added = state?.status === "added";
                  const partial = state?.status === "partial";
                  return (
                    <button
                      key={destination.Id}
                      type="button"
                      className={added ? "list-destination-added" : ""}
                      disabled={busy || !state || added || state.status === "error"}
                      title={partial ? "Add remaining episodes" : undefined}
                      onClick={() => save(destination)}
                    >
                      <DestinationIcon aria-hidden="true" />
                      <span className="list-destination-name">{destination.Name}</span>
                      {added ? <span className="list-membership-status added"><Check aria-hidden="true" /> Added</span>
                        : partial ? <span className="list-membership-status partial">{state.count}/{state.total} added</span>
                        : state?.status === "error" ? <span className="list-membership-status">Could not check</span>
                        : !state ? <span className="list-membership-status">Checking...</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
            {membership && destinations.some(i => membership[i.Id]?.status === "error") && (
              <button className="list-membership-retry" type="button" disabled={busy} onClick={() => refreshMembership(n => n + 1)}>Retry checking</button>
            )}
            <button
              className="list-destination-create"
              type="button"
              disabled={busy}
              onClick={() => { setError(""); setCreating(true); }}
            >
              <Plus aria-hidden="true" />
              <span>Create new {kind}</span>
            </button>
          </>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

export function QueueButtons({ items, children, className = "" }) {
  const { playList } = useSession();
  return (
    <div className={"list-actions " + className}>
      <button onClick={() => playList(items)}>
        <Play size={16} />
        Play all
      </button>
      <button onClick={() => playList(items, true)}>
        <Shuffle size={16} />
        Shuffle
      </button>
      {children}
    </div>
  );
}

function PlaylistEntryLabel({ item }) {
  const episode = item.Type === "Episode";
  const kind = !item.ImageTags?.Primary && item.ImageTags?.Thumb ? "Thumb" : "Primary";
  const thumbnail = episode
    ? `/jf/Items/${item.Id}/Images/${kind}?${params({ maxWidth: 320, quality: 90, tag: item.ImageTags?.[kind] })}`
    : art(item, item.BackdropImageTags?.length ? "Backdrop" : "Primary", 320);
  const episodeNumber = [item.ParentIndexNumber != null ? `Season ${item.ParentIndexNumber}` : null, item.IndexNumber != null ? `Episode ${item.IndexNumber}` : null].filter(Boolean).join(" · ");
  const compactNumber = [item.ParentIndexNumber != null ? `S${item.ParentIndexNumber}` : null, item.IndexNumber != null ? `E${item.IndexNumber}` : null].filter(Boolean).join(" · ");
  const subtitle = [item.ProductionYear, item.Type].filter(Boolean).join(" · ");
  return <a className="playlist-entry-label" href={"#" + itemPath(item)}>
    <span className="playlist-entry-thumb">
      <Play size={18} aria-hidden="true" />
      <Artwork key={thumbnail} src={thumbnail} loading="lazy" alt="" />
    </span>
    <span className="playlist-entry-text">
      <strong>{item.Name}</strong>
      {episode ? <small className="playlist-episode-meta">
        {item.SeriesName && <span className="playlist-series-name">{item.SeriesName}</span>}
        {episodeNumber && <span className="playlist-episode-number">{episodeNumber}</span>}
        {compactNumber && <span className="playlist-episode-number-compact">{compactNumber}</span>}
      </small> : subtitle && <small>{subtitle}</small>}
    </span>
  </a>;
}

export function Playlist({ id, collection }) {
  const { user, tell } = useSession();
  const [version, reload] = useState(0),
    [busy, run] = useCommand();
  const [rowOverride, setRowOverride] = useState(null);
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
  const { owner } = data;
  const rows = rowOverride?.id === id && rowOverride.version === version ? rowOverride.rows : data.rows;
  const seen = new Set(),
    duplicates = new Set();
  if (!collection)
    for (const i of rows) {
      if (seen.has(i.PlaylistItemId)) duplicates.add(i.PlaylistItemId);
      seen.add(i.PlaylistItemId);
    }
  function modify(i, entry) {
    if (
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
      await api(path, collection ? { ids: entry } : { entryIds: entry }, "DELETE");
      reload((n) => n + 1);
      tell("Removed from list");
    });
  }
  const entryKeys = rows.map((i, index) => i.PlaylistItemId && !duplicates.has(i.PlaylistItemId)
    ? `entry:${i.PlaylistItemId}` : `row:${index}`);
  const byKey = new Map(entryKeys.map((key, index) => [key, rows[index]]));
  const safeEntry = key => key.startsWith("entry:");
  function reorder(next, { item, to }) {
    if (!safeEntry(item)) return;
    run(async () => {
      setRowOverride({ id, version, rows: next.map(key => byKey.get(key)) });
      try {
        await api(path + "/" + byKey.get(item).PlaylistItemId + "/Move/" + to, { userId: user.Id }, "POST");
      } catch (error) {
        setRowOverride({ id, version, rows });
        throw error;
      }
      try {
        const fresh = await api(path, { userId: user.Id });
        setRowOverride({ id, version, rows: fresh.Items || [] });
        tell("Order updated");
      } catch {
        tell("Order saved. Refresh the playlist to confirm.");
      }
    });
  }
  const hasPlayable = rows.some(i => i.MediaType === "Video" || ["Movie", "Video", "Episode"].includes(i.Type));
  const renameButton = !collection && (
    <button className="playlist-rename" aria-label="Rename playlist" title="Rename playlist" disabled={busy}
      onClick={() => run(async () => {
        const name = prompt("Playlist name", owner.Name)?.trim();
        if (name && name !== owner.Name) {
          await api("/veil/rename-playlist", {}, "POST", { id, name, account: user.Id });
          reload(n => n + 1);
        }
      })}>
      <Pencil size={16} /><span>Rename playlist</span>
    </button>
  );
  return (
    <div className={collection ? "list-contents" : "page list-contents playlist-page"}>
      {!collection && <PageHeader category="Playlist" title={owner.Name}
        actions={(
          <ContextMenu className="playlist-header-actions" content={<PlaylistPosterAction playlist={owner} disabled={busy} />}>
            {open => <button type="button" className="playlist-header-more" aria-label="Playlist options" onClick={open} disabled={busy}><EllipsisVertical size={18} /></button>}
          </ContextMenu>
        )}
      />}
      {!collection && (
        hasPlayable ? <QueueButtons items={rows} className="playlist-toolbar">{renameButton}</QueueButtons>
          : <div className="list-actions playlist-toolbar-only">{renameButton}</div>
      )}
      {!rows.length ? (
        <p className="empty">This list is empty.</p>
      ) : (
        <>
          {collection && hasPlayable && <QueueButtons items={rows} />}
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
            <div className="playlist-sortable">
              <SortableList
                label="Playlist order"
                items={entryKeys}
                getLabel={key => title(byKey.get(key))}
                renderLabel={key => <PlaylistEntryLabel item={byKey.get(key)} />}
                numbered
                disabled={busy}
                canMove={safeEntry}
                canRemove={safeEntry}
                onChange={reorder}
                onRemove={key => modify(byKey.get(key), byKey.get(key).PlaylistItemId)}
              />
            </div>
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
