import { ContextMenu } from "./ContextMenu.jsx";
import { Options } from "../pages/Details.jsx";
import { Play, Eye, EllipsisVertical, Check, X } from "lucide-react";
import { WatchedActionIcon, WatchlistActionIcon } from "./MediaActions.jsx";
import { api } from "../services/api.js";
import { Tooltip } from "./Tooltip.jsx";
import { Artwork } from "./Artwork.jsx";
import { useEffect, useState, useRef } from "react";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { art, list, title, position, params, T } from "../services/api.js";
import { useSession } from "../app/session.js";
import { itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";

function Card({ item, caption, onSelect, following = [], selection, select, onRemoveResume }) {
  const { play, playList, change, user, patch } = useSession();
  const [removingResume, setRemovingResume] = useState(false);
  const i = patch(item);
  const episodeCard = caption === "search" && i.Type === "Episode";
  const episodeImageKind = !i.ImageTags?.Primary && i.ImageTags?.Thumb ? "Thumb" : "Primary";
  const episodeImage = episodeCard ? "/jf/Items/" + i.Id + "/Images/" + episodeImageKind +
    "?" + params({ maxWidth: 720, quality: 92, tag: i.ImageTags?.[episodeImageKind] }) : null;
  const p = Math.min(100, ((position(i) * T) / i.RunTimeTicks) * 100) || 0;
  const playable = ["Movie", "Episode", "Video", "MusicVideo"].includes(i.Type) || i.MediaType === "Video";
  const canPlay = playable || i.Type === "Series";
  async function start() {
    if (i.Type !== "Series") return play(i);
    try {
      const next = await api("/Shows/NextUp", { userId: user.Id, seriesId: i.Id, limit: 1 });
      const episode = next.Items?.[0] || (await api("/Shows/" + i.Id + "/Episodes", { userId: user.Id, limit: 1 })).Items?.[0];
      if (episode) play({ ...episode, SeriesId: episode.SeriesId || i.Id });
    } catch {}
  }
  const content = <>
    {canPlay && <button onClick={start}><Play />Play</button>}
    {playable && following.length > 1 && <button onClick={() => playList(following)}><Play />Play all from here</button>}
    {onRemoveResume && <button disabled={removingResume} title="Clears the saved resume position" onClick={async () => {
      setRemovingResume(true);
      try { await onRemoveResume(i); } finally { setRemovingResume(false); }
    }}><X />Remove from history</button>}
    <button onClick={() => change(i, "Played")}><WatchedActionIcon item={i} />{i.UserData?.Played ? "Mark unwatched" : "Mark watched"}</button>
    <button onClick={() => change(i, "Favorite")}><WatchlistActionIcon item={i} />{i.UserData?.IsFavorite ? "Remove from watchlist" : "Add to watchlist"}</button>
    {select && <button onClick={() => select(i)}><Check />{selection ? "Deselect" : "Select"}</button>}
    <Options item={i} target={playable ? i : null} />
  </>;
  return (
    <ContextMenu className={"card-shell" + (episodeCard ? " episode-card" : "")} content={content}>
      {(openMenu) => <>
        <Tooltip as="a" className="card" href={"#" + itemPath(i)} title={title(i)}
          onClick={e => { if (selection || select?.mode) { e.preventDefault(); select?.(i); } else onSelect?.(i); }}>
          <div className={"poster" + (selection ? " card-selected" : "")}>
            <span>{episodeCard ? i.Name : i.SeriesName || i.Name}</span>
            <Artwork loading="lazy" src={episodeImage || art(i)} alt={episodeCard ? i.Name : title(i)} />
            {p > 0 ? <div className="progress"><div style={{ width: p + "%" }} /></div>
              : i.UserData?.Played ? <Eye className="watched" aria-label="Watched" /> : null}
          </div>
          {episodeCard ? (
            <div className="episode-card-caption">
              <b>{i.Name}</b>
              <small className="episode-series-name">{i.SeriesName}</small>
              <small className="episode-number">
                {i.ParentIndexNumber != null ? "Season " + i.ParentIndexNumber : "Season unknown"}
                {" · "}
                {i.IndexNumber != null ? "Episode " + i.IndexNumber : "Episode unknown"}
              </small>
            </div>
          ) : caption && <><b>{title(i)}</b><small>{caption === "history" && i.UserData?.LastPlayedDate
            ? new Date(i.UserData.LastPlayedDate).toLocaleDateString()
            : [i.ProductionYear, i.Type].filter(Boolean).join(" · ")}</small></>}
        </Tooltip>
        <div className="card-tools">
          <div className="card-tools-bottom">
            <button aria-label={i.UserData?.Played ? "Mark unwatched" : "Mark watched"} aria-pressed={!!i.UserData?.Played} onClick={() => change(i, "Played")}><WatchedActionIcon item={i} size={17}/></button>
            <button aria-label={i.UserData?.IsFavorite ? "Remove from watchlist" : "Add to watchlist"} aria-pressed={!!i.UserData?.IsFavorite} onClick={() => change(i, "Favorite")}><WatchlistActionIcon item={i} size={17}/></button>
            {canPlay && <button className="card-play" aria-label={"Play " + title(i)} onClick={start}><Play fill="currentColor" size={20}/></button>}
          </div>
          <button className="card-more" aria-label="More options" onClick={openMenu}><EllipsisVertical size={17}/></button>
        </div>
      </>}
    </ContextMenu>
  );
}
function useCardSelection() {
  const [selected, setSelected] = useState([]);
  const toggle = (item) => setSelected(prev => prev.some(i => i.Id === item.Id)
    ? prev.filter(i => i.Id !== item.Id) : [...prev, item]);
  toggle.mode = selected.length > 0;
  return { selected, toggle, clear: () => setSelected([]) };
}
function SelectionBar({ selection }) {
  const { playList, change } = useSession();
  if (!selection.selected.length) return null;
  return <div className="card-selection-bar">
    <span>{selection.selected.length} selected</span>
    <button onClick={() => { playList(selection.selected); selection.clear(); }}>Play selected</button>
    <button onClick={() => { selection.selected.forEach(i => { if (!i.UserData?.IsFavorite) change(i, "Favorite"); }); selection.clear(); }}>Add to watchlist</button>
    <button onClick={selection.clear}>Clear</button>
  </div>;
}
function Rail({ name, items, headerControls = false, onRemoveResume }) {
  const selection = useCardSelection();
  const ref = useRef(null);
  const [arrows, setArrows] = useState([false, false]);
  useEffect(() => {
    const track = ref.current;
    if (!track) return;
    const update = () =>
      setArrows([
        track.scrollLeft > 2,
        track.scrollLeft + track.clientWidth < track.scrollWidth - 2,
      ]);
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [items?.length]);
  if (!items?.length) return null;
  return (
    <section className="rail">
      {headerControls ? (
        <div className="rail-heading">
          <h2>{name}</h2>
          {items.length > 1 && <div className="rail-heading-controls">
            {[-1, 1].map((d, k) => (
              <Tooltip key={d} disabled={!arrows[k]} title={(d > 0 ? "Next " : "Previous ") + name} onClick={() => ref.current.scrollBy({left: d * ref.current.clientWidth, behavior: "smooth"})}>
                {d > 0 ? <ChevronRight /> : <ChevronLeft />}
              </Tooltip>
            ))}
          </div>}
        </div>
      ) : <h2>{name}</h2>}
      <SelectionBar selection={selection} />
      <div className="track" ref={ref}>
        {items.map((i, index) => (
          <Card key={i.Id} item={i} following={items.slice(index)} select={selection.toggle} selection={selection.selected.some(x => x.Id === i.Id)} onRemoveResume={onRemoveResume} />
        ))}
      </div>
      {!headerControls && items.length > 1 &&
        [-1, 1].map(
          (d, k) =>
            arrows[k] && (
              <Tooltip
                key={d}
                title={(d > 0 ? "Next " : "Previous ") + name}
                className={"slide " + (d > 0 ? "right" : "left")}
                onClick={() =>
                  ref.current.scrollBy({
                    left: d * ref.current.clientWidth,
                    behavior: "smooth",
                  })
                }
              >
                {d > 0 ? <ChevronRight /> : <ChevronLeft />}
              </Tooltip>
            ),
        )}
    </section>
  );
}
function LibraryTile({ item, detected }) {
  const { prefs, update } = useSession();
  const mode = prefs.libraryTitleModes?.[item.Id] || "auto";
  const artwork = art(item, "Primary", 720);
  const hideTitle = mode === "hide" || (mode === "auto" && detected);
  function setMode(value) {
    update(prev => ({ ...prev, libraryTitleModes: { ...prev.libraryTitleModes, [item.Id]: value } }));
  }
  const actions = [["auto", "Automatic title"], ["show", "Always show title"], ["hide", "Hide title"]];
  return (
    <ContextMenu className="library-tile card-shell" content={actions.map(([value, label]) => (
      <button key={value} onClick={() => setMode(value)} aria-pressed={value === mode}>
        <Check style={{ visibility: value === mode ? "visible" : "hidden" }} />{label}
      </button>
    ))}>
      {openMenu => <>
        <a href={"#library/" + item.Id} className={hideTitle ? "library-title-hidden" : undefined} aria-label={item.Name}>
          <Artwork key={artwork} loading="lazy" src={artwork} alt="" />
          <b>{item.Name}</b>
        </a>
        <div className="card-tools">
          <button className="card-more" aria-label={"Title options for " + item.Name} onClick={openMenu}>
            <EllipsisVertical size={17} />
          </button>
        </div>
      </>}
    </ContextMenu>
  );
}
function Libraries({ items }) {
  const [detected, setDetected] = useState({});
  const { user } = useSession();
  const visibleItems = items.filter(i =>
    i.CollectionType?.toLowerCase() !== "playlists" &&
    i.Type !== "PlaylistFolder" &&
    !(!i.CollectionType && i.Name?.trim().toLowerCase() === "playlists")
  );
  const imageVersion = JSON.stringify(visibleItems.map(i => [i.Id, i.Name, i.ImageTags?.Primary]));
  useEffect(() => {
    if (!visibleItems.some(i => i.ImageTags?.Primary)) return;
    const controller = new AbortController();
    api("/veil/library-artwork", {}, "GET", undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setDetected(result || {}); })
      .catch(() => {});
    return () => controller.abort();
  }, [user.Id, imageVersion]);
  return (
    <section className="libraries">
      <h2>Libraries</h2>
      <div>
        {visibleItems.map((i) => (
          <LibraryTile key={i.Id} item={i} detected={detected[i.Id]?.containsTitle && detected[i.Id].tag === i.ImageTags?.Primary && detected[i.Id].name === i.Name} />
        ))}
      </div>
      {!visibleItems.length && <p>No libraries are visible to this account.</p>}
    </section>
  );
}
function Grid({ query, route, onSelect, heading, sectionClass, optional = false, emptyText = "No matching titles." }) {
  const selection = useCardSelection();
  const { user, patch } = useSession(),
    [page, set] = useState(0),
    [listVersion, refreshLists] = useState(0),
    limit = 42;
  useEffect(() => {
    if (route !== "playlists" && route !== "collections") return;
    function onCreated(event) {
      if (event.detail === (route === "playlists" ? "Playlist" : "BoxSet")) refreshLists(n => n + 1);
    }
    window.addEventListener("veil:list-created", onCreated);
    return () => window.removeEventListener("veil:list-created", onCreated);
  }, [route]);
  const [data, fallback] = useData(
    (signal) =>
      list(user.Id, { limit, startIndex: page * limit, ...query }, signal),
    [page, query, listVersion],
  );
  if (!data) return optional ? null : fallback;
  const items = data.Items.map(patch).filter(
    (i) => route !== "watchlist" || i.UserData?.IsFavorite,
  );
  if (optional && !page && !items.length) return null;
  const contents = (
    <>
      {heading && (sectionClass || items.length > 0) && <h2 className={sectionClass ? undefined : "search-result-heading"}>{heading}</h2>}
      <SelectionBar selection={selection} />
      {items.length ? (
        <div className={"grid" + (route === "search" && query.includeItemTypes === "Episode" ? " episode-grid" : "")}>
          {items.map((i, index) => (
            <Card key={i.Id} item={i} caption={route} onSelect={onSelect} following={items.slice(index)} select={selection.toggle} selection={selection.selected.some(x => x.Id === i.Id)} />
          ))}
        </div>
      ) : (
        <p className="empty">{emptyText}</p>
      )}
      {data.TotalRecordCount > limit && (
        <div className="pager">
          <button
            disabled={!page}
            onClick={() => {
              set(page - 1);
              scrollTo(0, 0);
            }}
          >
            <ChevronLeft />
            Previous
          </button>
          {page + 1} / {Math.ceil(data.TotalRecordCount / limit)}
          <button
            disabled={(page + 1) * limit >= data.TotalRecordCount}
            onClick={() => {
              set(page + 1);
              scrollTo(0, 0);
            }}
          >
            Next
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  );
  return sectionClass ? <section className={sectionClass} aria-label={heading}>{contents}</section> : contents;
}

export { Card, Rail, Libraries, Grid };
