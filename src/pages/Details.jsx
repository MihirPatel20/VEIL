import { recordRecentlyOpened } from "../services/recentlyOpened.js";
import { SkipForward } from "lucide-react";
import { Tooltip } from "../components/Tooltip.jsx";
import { Dropdown } from "../components/Dropdown.jsx";
import { createPortal } from "react-dom";
import { ItemMetadataDialog } from "../components/AccountMenu.jsx";
import { PlaylistPosterAction } from "../components/PlaylistPosterAction.jsx";
import {
  SaveToList,
  QueueButtons,
  MediaPanel,
  SubtitleSearch,
  canFindSubtitles,
} from "./Explore.jsx";
import "../styles/details.css";
import { Artwork } from "../components/Artwork.jsx";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Download,
  Play,
  ArrowLeft,
  Film,
  EllipsisVertical,
  SlidersHorizontal,
  Video,
  Link2,
  Info,
  Share2,
  Shield,
  ExternalLink,
  SquarePen,
  RefreshCw,
  RotateCcw,
  Star,
  AudioLines,
  Captions,
  Signal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  api,
  requestJson,
  art,
  fields,
  title,
  position,
  clock,
  T,
} from "../services/api.js";
import { BITRATES_MBPS } from "../player/bitrates.js";
import { loadStreamPrefs, saveStreamPrefs } from "../player/streamPrefs.js";
import {
  trackLanguageLabel,
  sortTrackOptions,
  changeTrackPreference,
  prepareTracks,
  trackOverride,
} from "../player/languagePrefs.mjs";
import { useSession } from "../app/session.js";
import { go, itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import { Backdrop, Favorite, PlayButton, WatchedActionIcon } from "../components/MediaActions.jsx";
import { Rail, Grid } from "../components/MediaList.jsx";

function formatOverview(text) {
  if (!text) return null;
  return String(text)
    .split(/<br\s*\/?>/i)
    .map((part, idx) => (
      <Fragment key={idx}>
        {idx > 0 && <br />}
        {idx > 0 ? part.replace(/^\s+/, "") : part}
      </Fragment>
    ));
}

function Overview({ text }) {
  const ref = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  if (!text) return null;
  return (
    <div className="overview-block">
      <p
        ref={ref}
        className={expanded ? "overview-text" : "overview-text clamped"}
      >
        {formatOverview(text)}
      </p>
      {(clamped || expanded) && (
        <button
          type="button"
          className="read-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}

function Episodes({ series, onEpisodes }) {
  const { user, play, preparePlayback, prefs, userConfig } = useSession(),
    [season, set] = useState(""),
    [expanded, setExpanded] = useState(false);
  const q = { userId: user.Id };
  const [seasons, wait] = useData(
    () => api("/Shows/" + series.Id + "/Seasons", q),
    [series.Id],
  );
  const selected = season || seasons?.Items[0]?.Id;
  const [eps, waiting] = useData(
    () =>
      selected
        ? api("/Shows/" + series.Id + "/Episodes", {
            ...q,
            seasonId: selected,
            fields: fields + ",MediaSources,Chapters,Trickplay",
          })
        : null,
    [selected],
  );
  useEffect(() => {
    setExpanded(false);
  }, [selected]);
  useEffect(() => {
    const items = (eps?.Items || []).map((i) => ({
      ...i,
      SeriesId: i.SeriesId || series.Id,
    }));
    onEpisodes?.(items);
  }, [eps, onEpisodes, series.Id]);
  useEffect(() => {
    for (const item of eps?.Items || [])
      preparePlayback({ ...item, SeriesId: item.SeriesId || series.Id });
  }, [eps, prefs, userConfig, series.Id]);
  if (!seasons) return wait;
  if (!seasons.Items.length) return <p>No seasons available.</p>;
  const list = eps?.Items || [];
  const visible = expanded ? list : list.slice(0, 5);
  const remaining = list.length - 5;
  return (
    <section>
      <div className="season-tabs" role="tablist" aria-label="Seasons">
        {seasons.Items.map((s) => (
          <button
            key={s.Id}
            type="button"
            role="tab"
            aria-selected={s.Id === selected}
            onClick={() => set(s.Id)}
          >
            {s.Name}
          </button>
        ))}
      </div>
      {eps
        ? visible.map((i) => (
            <article key={i.Id}>
              <Tooltip
                disabled={i.IsMissing || i.LocationType === "Virtual"}
                title={"Play " + i.Name}
                onClick={() =>
                  play({ ...i, SeriesId: i.SeriesId || series.Id })
                }
              >
                <Artwork
                  src={"/jf/Items/" + i.Id + "/Images/Primary?maxWidth=420"}
                  alt=""
                />
                <Play fill="white" />
              </Tooltip>
              <a href={"#" + itemPath(i)}>
                <h2>
                  {i.IndexNumber}. {i.Name} {i.UserData?.Played && "\u2713"}
                </h2>
                <p>{formatOverview(i.Overview)}</p>
                {position(i) > 0 && (
                  <small>Resume at {clock(position(i))}</small>
                )}
              </a>
            </article>
          ))
        : waiting}
      {remaining > 0 && (
        <button
          type="button"
          className="read-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more episodes (" + remaining + ")"}
        </button>
      )}
    </section>
  );
}
function PlaybackPrefs({ target, user, userConfig, prefs, update, children }) {
  const sources = target?.MediaSources || [];
  const { preparePlayback } = useSession();
  const [version, setVersion] = useState(
    () => loadStreamPrefs(user.Id, target.Id).mediaSourceId,
  );
  const cfg = userConfig || user.Configuration || {};
  const prepared = prepareTracks(target, prefs, cfg, version);
  const activeSource = sources.find((s) => s.Id === prepared.mediaSourceId);
  const { audios, subs, audio: audioVal, sub: subVal } = prepared;
  const override = trackOverride(prefs, target);
  function chooseTrack(key, raw) {
    if (key === "mediaSourceId") {
      saveStreamPrefs(user.Id, target.Id, { mediaSourceId: raw });
      setVersion(raw);
      preparePlayback(target);
      return;
    }
    const stream = (key === "audio" ? audios : subs).find(
      (t) => t.Index === Number(raw),
    );
    if (key === "audio" && !stream) return;
    update((prev) => changeTrackPreference(prev, target, key, stream));
  }

  return (
    <div className="playback-prefs" role="group" aria-label="Playback options">
      {sources.length > 0 && (
        <Dropdown
          variant="row"
          icon={Video}
          label="Video version"
          aria-label="Media version"
          value={activeSource?.Id || ""}
          onChange={(e) => chooseTrack("mediaSourceId", e.target.value)}
        >
          {sources.map((s) => (
            <option key={s.Id} value={s.Id}>
              {s.Name || s.Container || s.Id}
            </option>
          ))}
        </Dropdown>
      )}
      {audios.length > 0 && (
        <Dropdown
          variant="row"
          icon={AudioLines}
          notifyOnReselect
          label="Audio track"
          aria-label="Audio track"
          value={audioVal}
          onChange={(e) => chooseTrack("audio", e.target.value)}
        >
          {sortTrackOptions(audios, prefs, cfg, "audio").map((t) => (
            <option key={t.Index} value={t.Index}>
              {trackLanguageLabel(t)}
            </option>
          ))}
        </Dropdown>
      )}
      {(subs.length > 0 || target.SeriesId) && (
        <Dropdown
          variant="row"
          icon={Captions}
          notifyOnReselect
          label="Subtitle track"
          aria-label="Subtitle track"
          value={subVal}
          onChange={(e) => chooseTrack("sub", e.target.value)}
        >
          <option value={-1}>Off</option>
          {sortTrackOptions(subs, prefs, cfg, "sub").map((t) => (
            <option key={t.Index} value={t.Index}>
              {trackLanguageLabel(t)}
            </option>
          ))}
        </Dropdown>
      )}
      <Dropdown
        variant="row"
        icon={Signal}
        label="Streaming quality"
        aria-label="Bitrate"
        value={Number(prefs.rate || 0)}
        onChange={(e) => update({ ...prefs, rate: Number(e.target.value) })}
      >
        {BITRATES_MBPS.map((n) => (
          <option key={n} value={n}>
            {n ? n + " Mbps" : "Auto (adaptive)"}
          </option>
        ))}
      </Dropdown>
      <small className="track-scope-note">
        {target.SeriesId
          ? "Track selections apply to this entire show."
          : "Track selections apply to this title."}
      </small>
      {(override.audio || override.sub) && (
        <button
          type="button"
          className="read-more"
          onClick={() =>
            update((prev) => changeTrackPreference(prev, target, "reset"))
          }
        >
          Use global language preferences
        </button>
      )}
      {children}
    </div>
  );
}

function ResumeProgress({ item }) {
  const duration = Number(item.RunTimeTicks) / T;
  const elapsed = Math.max(0, position(item));
  if (!Number.isFinite(duration) || duration <= 0 || elapsed <= 0) return null;
  const value = Math.min(duration, elapsed);
  return (
    <div className="detail-resume">
      <div
        className="detail-progress"
        role="progressbar"
        aria-label="Watched progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((value / duration) * 100)}
        aria-valuetext={clock(value) + " of " + clock(duration)}
      >
        <span style={{ width: (value / duration) * 100 + "%" }} />
      </div>
      <span className="detail-time">
        {clock(value)} / {clock(duration)}
      </span>
    </div>
  );
}

function Facts({ item: i, target }) {
  const minutes = Math.round((target || i).RunTimeTicks / T / 60);
  return (
    <>
      {i.OriginalTitle && i.OriginalTitle !== i.Name && (
        <h2 className="original-title">{i.OriginalTitle}</h2>
      )}
      <div className="detail-facts">
        {i.ProductionYear && <span>{i.ProductionYear}</span>}
        {minutes > 0 && (
          <span>
            {minutes >= 60 ? Math.floor(minutes / 60) + "h " : ""}
            {minutes % 60}m
          </span>
        )}
        {i.OfficialRating && (
          <span>
            <em>{i.OfficialRating}</em>
          </span>
        )}
        {i.CommunityRating > 0 && (
          <span>
            <Star fill="currentColor" />
            {i.CommunityRating.toFixed(1)}
          </span>
        )}
      </div>
    </>
  );
}

function DetailTags({ item: i }) {
  const genres = [...new Set(i.Genres || [])].filter(Boolean);
  const studios = [...new Set(i.Studios?.map((x) => x.Name).filter(Boolean))];
  return (
    <>
      {(genres.length > 0 || studios.length > 0) && (
        <div className="detail-tags">
          {genres.length > 0 && (
            <div className="detail-genres" aria-label="Genres">
              {genres.join(" \u00b7 ")}
            </div>
          )}
          {studios.length > 0 && (
            <div className="detail-studios">
              <strong>Studio</strong>
              <span>{studios.join(", ")}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Trailer({ item, clip }) {
  const { play } = useSession();
  const url = item.RemoteTrailers?.find((t) => /^https:\/\//i.test(t.Url))?.Url;
  return clip || url ? (
    <Tooltip
      className="round"
      title="Play trailer"
      onClick={() =>
        clip
          ? play(clip, true)
          : window.open(url, "_blank", "noopener,noreferrer")
      }
    >
      <Film />
    </Tooltip>
  ) : null;
}

function Popup({ label, icon: Icon, side, children }) {
  const button = useRef(null),
    panel = useRef(null);
  const [open, set] = useState(false);
  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    el.showModal();
    function place() {
      const r = button.current.getBoundingClientRect();
      const w = el.offsetWidth,
        h = el.offsetHeight;
      const beside = innerWidth - r.right > w + 24;
      const x = beside ? r.right + 12 : r.left + r.width / 2 - w / 2;
      const y = beside ? r.top - 8 : r.bottom + 12;
      el.style.left = Math.max(10, Math.min(x, innerWidth - w - 10)) + "px";
      el.style.top = Math.max(10, Math.min(y, innerHeight - h - 12)) + "px";
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      el.close();
    };
  }, [open, side]);
  return (
    <>
      <Tooltip
        ref={button}
        title={label}
        aria-expanded={open}
        className="round"
        onClick={() => set(true)}
      >
        <Icon />
      </Tooltip>
      <dialog
        ref={panel}
        aria-label={label}
        className={"detail-popup " + (side ? "more-popup" : "settings-popup")}
        onCancel={() => set(false)}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.target === e.currentTarget &&
            e.clientX &&
            (e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom)
          )
            set(false);
        }}
      >
        {open && (
          <>
            <header>
              {label}
              <button aria-label="Close menu" onClick={() => set(false)}>
                &times;
              </button>
            </header>
            {children}
          </>
        )}
      </dialog>
    </>
  );
}

function MediaInfoDialog({ item, target, source, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);
  const streams = source?.MediaStreams || target?.MediaStreams || [];
  const sizeText =
    source?.Size > 0
      ? source.Size >= 1073741824
        ? (source.Size / 1073741824).toFixed(2) + " GB"
        : Math.round(source.Size / 1048576) + " MB"
      : null;
  const endsAt =
    target?.RunTimeTicks > 0
      ? new Date(
          Date.now() +
            Math.max(0, target.RunTimeTicks / T - position(target)) * 1000,
        ).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : null;
  return createPortal(
    <dialog
      ref={ref}
      className="ae-panel list-dialog info-dialog"
      aria-label="Media info"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <header>
        <h2>Media info</h2>
        <button type="button" aria-label="Close dialog" onClick={close}>
          &times;
        </button>
      </header>
      <div className="ae-body info-dialog-body">
        <div className="info-dialog-row">
          <span>Title</span>
          <strong>{target?.Name || item.Name}</strong>
        </div>
        {(source?.Name || source?.Container) && (
          <div className="info-dialog-row">
            <span>Source</span>
            <strong>{source?.Name || source?.Container}</strong>
          </div>
        )}
        {source?.Container && (
          <div className="info-dialog-row">
            <span>Container</span>
            <strong>{source.Container.toUpperCase()}</strong>
          </div>
        )}
        {sizeText && (
          <div className="info-dialog-row">
            <span>File size</span>
            <strong>{sizeText}</strong>
          </div>
        )}
        {endsAt && (
          <div className="info-dialog-row">
            <span>Ends at</span>
            <strong>{endsAt}</strong>
          </div>
        )}
        {streams.length > 0 && (
          <div className="info-dialog-streams">
            <h3>Streams</h3>
            {streams.map((t) => (
              <div className="info-dialog-row" key={t.Index}>
                <span>{t.Type}</span>
                <strong>{t.DisplayTitle || t.Codec}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

export function Options({ item, target: suppliedTarget, episodes }) {
  const { user, download, tell } = useSession();
  const [nextEpisode] = useData(async (signal) => {
    if (suppliedTarget || item.Type !== "Series") return null;
    const query = { userId: user.Id, limit: 1, fields: "MediaSources,MediaStreams,Chapters" };
    const next = await api("/Shows/NextUp", { ...query, seriesId: item.Id, enableResumable: true }, "GET", undefined, signal);
    const episode = next?.Items?.[0] || (await api("/Shows/" + item.Id + "/Episodes", { ...query, isMissing: false }, "GET", undefined, signal))?.Items?.[0];
    return episode && !episode.IsMissing && episode.LocationType !== "Virtual"
      ? { ...episode, SeriesId: episode.SeriesId || item.Id } : null;
  }, [item.Id, suppliedTarget?.Id, user.Id]);
  const target = suppliedTarget || nextEpisode;
  const [account] = useData(() => api("/veil/account"), []);
  const [info, set] = useState(false);
  const [editing, edit] = useState(false);
  const [detail] = useData(
    () => info && target ? api("/Items/" + target.Id, { userId: user.Id, fields: "MediaSources,MediaStreams,Chapters" }) : null,
    [info, target?.Id],
  );
  async function refreshMetadata() {
    try {
      await requestJson("/jf/veil/refresh-item", { method: "POST", data: { id: item.Id, account: user.Id } });
      tell("Metadata refresh requested.");
    } catch (e) { tell(e.message); }
  }
  const web =
    account?.web && account.web + "#/details?id=" + encodeURIComponent(item.Id);
  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      tell("Link copied");
    } catch {
      window.prompt("Copy link", url);
    }
  }
  const version = target && loadStreamPrefs(user.Id, target.Id).mediaSourceId;
  const source =
    (detail || target)?.MediaSources?.find((s) => s.Id === version) ||
    (detail || target)?.MediaSources?.[0];
  const stream =
    target &&
    new URL("/jf/Videos/" + target.Id + "/stream?static=true", location.origin);
  if (source?.Id) stream.searchParams.set("mediaSourceId", source.Id);
  return (
    <>
      {episodes?.length > 0 && <QueueButtons items={episodes} />}
      <SaveToList item={item} />
      {(target || item.Type === "Series" || item.Type === "Season") && user.Policy?.EnableContentDownloading !== false && (
        <Tooltip title="Download for offline playback" onClick={() => download(["Series", "Season"].includes(item.Type) ? item : target, { season: episodes?.[0]?.ParentIndexNumber })}>
          <Download />
          Download{item.Type === "Series" ? " episodes" : ""}
        </Tooltip>
      )}
      {target && (
        <Tooltip
          aria-label="Copy stream URL"
          title="Requires an active VEIL session"
          onClick={() => copy(stream.href)}
        >
          <Link2 />
          Copy stream URL
        </Tooltip>
      )}
      <button aria-expanded={info} onClick={() => set(true)}>
        <Info />
        Media info
      </button>
      {info && (
        <MediaInfoDialog
          item={item}
          target={detail || target}
          source={source}
          close={() => set(false)}
        />
      )}
      <button
        onClick={() => {
          const url = web || new URL("#item/" + item.Id, location.href).href;
          if (navigator.share)
            navigator.share({ title: item.Name, url }).catch((e) => {
              if (e.name !== "AbortError") copy(url);
            });
          else copy(url);
        }}
      >
        <Share2 />
        Share
      </button>
      {item.Type === "Playlist" && <PlaylistPosterAction playlist={item} />}
      {account?.admin && web && (
        <>
          <div className="management">
            <Shield />
            Management
          </div>
          <button aria-expanded={editing} onClick={() => edit(true)}>
            <SquarePen />
            Edit metadata
          </button>
          {editing &&
            createPortal(
              <ItemMetadataDialog
                id={item.Id}
                web={account.web}
                user={user}
                close={() => edit(false)}
              />,
              document.body,
            )}
          <button onClick={refreshMetadata}><RefreshCw />Refresh metadata</button>
          <a href={web} target="_blank" rel="noopener noreferrer">
            <ExternalLink />
            Manage in Jellyfin
          </a>
          <small>
            Use the Jellyfin item menu to edit images or subtitles, or identify
            the title.
          </small>
        </>
      )}
    </>
  );
}

function Details({ id }) {
  const {
    user,
    userConfig,
    patch,
    change,
    play,
    prefs,
    update,
    preparePlayback,
    hasIntro,
  } = useSession();
  const [seasonEps, setSeasonEps] = useState([]);
  const [data, wait] = useData(async () => {
    const q = { userId: user.Id },
      detailFields =
        fields +
        ",OriginalTitle,Studios,MediaSources,People,Chapters,Trickplay",
      item = await api("/Items/" + id, { ...q, fields: detailFields });
    let first = item;
    if (item.Type === "Series") {
      first =
        (
          await api("/Shows/NextUp", {
            ...q,
            seriesId: id,
            limit: 1,
            enableResumable: true,
            fields: detailFields,
          })
        ).Items[0] ||
        (
          await api("/Shows/" + id + "/Episodes", {
            ...q,
            limit: 1,
            isMissing: false,
            fields: detailFields,
          })
        ).Items[0];
    }
    if (item.Type === "Series" && first)
      first = { ...first, SeriesId: first.SeriesId || item.Id };
    return { item, first };
  }, [id]);
  useEffect(() => {
    if (data?.item?.Id) recordRecentlyOpened(user.Id, data.item);
  }, [data, user.Id]);
  const [intro, setIntro] = useState(null);
  useEffect(() => {
    let active = true;
    setIntro(null);
    if (data?.first && data.first.Type !== "Series") {
      hasIntro(data.first).then(found => { if (active) setIntro(found ? data.first.Id : null); });
    }
    return () => { active = false; };
  }, [data]);
  const extras = useExtras(
    data?.item.MediaType === "Video" ||
      ["Movie", "Video", "Episode", "Series"].includes(data?.item.Type)
      ? id
      : null,
  );
  useEffect(() => {
    if (
      data?.first &&
      data.first.Type !== "Series" &&
      (data.first.MediaType === "Video" ||
        ["Movie", "Episode", "Video"].includes(data.first.Type))
    )
      preparePlayback(data.first);
  }, [data, prefs, userConfig]);
  if (!data) return wait;
  const i = patch(data.item),
    series = i.Type === "Series",
    folder = i.IsFolder || i.Type === "BoxSet",
    video =
      i.MediaType === "Video" || ["Episode", "Movie", "Video"].includes(i.Type);
  const candidate = series && data.first ? patch(data.first) : video ? i : null;
  const target =
    candidate?.IsMissing || candidate?.LocationType === "Virtual"
      ? null
      : candidate;
  const subtitleToolbar = target && canFindSubtitles(target, user);
  return (
    <div className="details page">
      {i.Type === "Episode" && i.ImageTags?.Primary ? (
        <div className="backdrop">
          <Artwork
            src={"/jf/Items/" + i.Id + "/Images/Primary?maxWidth=1600"}
            alt=""
          />
        </div>
      ) : (
        <Backdrop item={i} />
      )}
      <Tooltip
        className="round"
        title="Back"
        onClick={() => (history.state?.veil ? history.back() : go("home"))}
      >
        <ArrowLeft />
      </Tooltip>
      <div className="details-head">
        <div className="summary">
          {i.SeriesId && (
            <a className="episode-series-pill" href={"#item/" + i.SeriesId}>
              <Artwork
                className="episode-series-poster"
                src={"/jf/Items/" + i.SeriesId + "/Images/Primary?maxWidth=160"}
                alt=""
              />
              <div>
                <b>{i.SeriesName}</b>
                <span>
                  Season {i.ParentIndexNumber ?? "?"} &middot; Episode{" "}
                  {i.IndexNumber ?? "?"}
                </span>
              </div>
            </a>
          )}
          <h1>{i.Name}</h1>
          <Facts item={i} target={target} />
          <Overview key={i.Id} text={i.Overview} />
          {series && target && <small>Next up &middot; {title(target)}</small>}
          {target && <ResumeProgress item={target} />}
          <div className="actions detail-actions">
            {target && <PlayButton item={target} compact />}
            {target && position(target) > 0 && (
              <Tooltip
                className="round"
                title="Play from beginning"
                onClick={() => play(target, true)}
              >
                <RotateCcw />
              </Tooltip>
            )}
            {target && intro === target.Id && (
              <Tooltip
                className="round"
                aria-pressed={prefs.introOverrides?.[target.SeriesId || target.Id] ?? !!prefs.autoSkipIntro}
                title={(prefs.introOverrides?.[target.SeriesId || target.Id] ?? !!prefs.autoSkipIntro) ? "Disable auto-skip intro" : "Enable auto-skip intro"}
                onClick={() => {
                  const scope = target.SeriesId || target.Id;
                  update(prev => ({ ...prev, introOverrides: {
                    ...prev.introOverrides,
                    [scope]: !(prev.introOverrides?.[scope] ?? !!prev.autoSkipIntro),
                  } }));
                }}
              >
                <SkipForward />
              </Tooltip>
            )}
            {(video || series) && (
              <Trailer item={i} clip={extras?.trailers[0]} />
            )}
            {(video || series) && (
              <Tooltip
                className="round"
                aria-pressed={!!i.UserData?.Played}
                title={i.UserData?.Played ? "Mark unwatched" : "Mark watched"}
                onClick={() => change(i, "Played")}
              >
                <WatchedActionIcon item={i} />
              </Tooltip>
            )}
            <Favorite item={i} />
            {target && (
              <Popup label="Playback settings" icon={SlidersHorizontal}>
                <PlaybackPrefs
                  key={target.Id}
                  target={target}
                  user={user}
                  userConfig={userConfig}
                  prefs={prefs}
                  update={update}
                >
                  {subtitleToolbar && (
                    <SubtitleSearch key={target.Id} item={target} toolbar />
                  )}
                </PlaybackPrefs>
              </Popup>
            )}
            {(video || series) && (
              <Popup label="More options" icon={EllipsisVertical} side>
                <Options
                  item={i}
                  target={target}
                  episodes={series ? seasonEps : null}
                />
              </Popup>
            )}
          </div>
          <DetailTags item={i} />
        </div>
        {!i.SeriesId && i.ImageTags?.Logo && (
          <Artwork className="summary-logo" src={art(i, "Logo", 900)} alt="" />
        )}
      </div>
      <MediaPanel item={i} skipSubtitleSearch={subtitleToolbar} />
      {series ? (
        <>
          <Episodes series={i} onEpisodes={setSeasonEps} />
          <Similar id={id} />
        </>
      ) : folder && !["BoxSet", "MusicArtist"].includes(i.Type) ? (
        <Grid route="collection" query={{ parentId: id, recursive: false }} />
      ) : i.Type === "BoxSet" ||
        [
          "Photo",
          "Audio",
          "Book",
          "AudioBook",
          "MusicArtist",
          "TvChannel",
        ].includes(i.Type) ? null : video ? (
        <>
          {i.Type === "Episode" && i.SeriesId && <NextEpisodes episode={i} />}
          <Similar id={id} />
        </>
      ) : (
        <p>This media type cannot be played by VEIL.</p>
      )}
      {i.People?.length > 0 && <CastAndCrew people={i.People} />}
      {(video || series) && <Extras data={extras} play={play} />}
    </div>
  );
}
function CastAndCrew({ people }) {
  const list = people.slice(0, 18);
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
    update();
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [list.length]);
  return (
    <section className="cast-section">
      <div className="rail-heading">
        <h2>Cast &amp; Crew</h2>
        {list.length > 1 && (
          <div className="rail-heading-controls">
            {[-1, 1].map((d, k) => (
              <Tooltip
                key={d}
                disabled={!arrows[k]}
                title={d > 0 ? "Next Cast & Crew" : "Previous Cast & Crew"}
                onClick={() =>
                  ref.current?.scrollBy({
                    left: d * ref.current.clientWidth,
                    behavior: "smooth",
                  })
                }
              >
                {d > 0 ? <ChevronRight /> : <ChevronLeft />}
              </Tooltip>
            ))}
          </div>
        )}
      </div>
      <div className="cast-track" ref={ref}>
        {list.map((p, idx) => (
          <Tooltip
            as="a"
            key={p.Id + "-" + (p.Role || p.Type || "") + "-" + idx}
            className="cast-card"
            href={"#person/" + p.Id}
            title={p.Name}
          >
            <div className="cast-avatar">
              <span>{(p.Name || "?")[0]}</span>
              {p.PrimaryImageTag && (
                <Artwork
                  loading="lazy"
                  src={"/jf/Items/" + p.Id + "/Images/Primary?maxWidth=260"}
                  alt={p.Name}
                />
              )}
            </div>
            <b>{p.Name}</b>
            <small>{p.Role || p.Type}</small>
          </Tooltip>
        ))}
      </div>
    </section>
  );
}
function useExtras(id) {
  const { user } = useSession();
  const [data] = useData(async () => {
    if (!id) return null;
    const [trailers, specials] = await Promise.all([
      api("/Items/" + id + "/LocalTrailers", { userId: user.Id }).catch(
        () => [],
      ),
      api("/Items/" + id + "/SpecialFeatures", { userId: user.Id }).catch(
        () => [],
      ),
    ]);
    const toList = (res) =>
      Array.isArray(res) ? res : Array.isArray(res?.Items) ? res.Items : [];
    return {
      trailers: toList(trailers),
      specials: toList(specials),
    };
  }, [id]);
  return data;
}
function Extras({ data, play }) {
  if (!data || (!data.trailers.length && !data.specials.length)) return null;
  const items = [
    ...data.trailers.map((t) => ({ ...t, _kind: "Trailer" })),
    ...data.specials.map((s) => ({ ...s, _kind: "Extra" })),
  ];
  return (
    <section className="extras-section">
      <h2>Trailers &amp; Extras</h2>
      <div className="extras-row">
        {items.map((x) => (
          <button
            key={x.Id}
            className="extra-chip"
            onClick={() => play(x, true)}
          >
            <Play size={15} fill="currentColor" />
            <span>{x.Name || x._kind}</span>
            <small>{x._kind}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
function NextEpisodes({ episode }) {
  const { user, play } = useSession();
  const [expanded, setExpanded] = useState(false);
  const [data] = useData(
    () =>
      api("/Shows/" + episode.SeriesId + "/Episodes", {
        userId: user.Id,
        startItemId: episode.Id,
        fields,
      }).catch(() => null),
    [episode.Id, episode.SeriesId],
  );
  const items = (data?.Items || []).filter((x) => x.Id !== episode.Id);
  if (!items.length) return null;
  const visible = expanded ? items : items.slice(0, 5);
  const remaining = items.length - 5;
  return (
    <section className="next-episodes">
      <h2>Next Episodes</h2>
      {visible.map((i) => (
        <article key={i.Id}>
          <button title={"Play " + i.Name} onClick={() => play(i)}>
            <Artwork
              src={"/jf/Items/" + i.Id + "/Images/Primary?maxWidth=420"}
              alt=""
            />
            <Play fill="white" />
          </button>
          <a href={"#" + itemPath(i)}>
            <h2>
              {i.ParentIndexNumber != null
                ? "S" + i.ParentIndexNumber + " "
                : ""}
              E{i.IndexNumber}. {i.Name} {i.UserData?.Played && "✓"}
            </h2>
            <p>{formatOverview(i.Overview)}</p>
            {position(i) > 0 && <small>Resume at {clock(position(i))}</small>}
          </a>
        </article>
      ))}
      {remaining > 0 && (
        <button
          type="button"
          className="read-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more episodes (" + remaining + ")"}
        </button>
      )}
    </section>
  );
}
function Similar({ id }) {
  const { user } = useSession();
  const [data] = useData(
    () => api("/Items/" + id + "/Similar", { userId: user.Id, limit: 14 }),
    [id],
  );
  return <Rail name="More Like This" items={data?.Items} headerControls />;
}

export { Details };
