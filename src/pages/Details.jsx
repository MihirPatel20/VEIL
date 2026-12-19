import { Artwork } from "../components/Artwork.jsx";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Download,
  Play,
  ArrowLeft,
  Eye,
  EyeOff,
  RotateCcw,
  Star,
  AudioLines,
  Captions,
  Signal,
} from "lucide-react";
import { api, art, fields, title, position, clock } from "../services/api.js";
import { BITRATES_MBPS } from "../player/bitrates.js";
import {
  loadStreamPrefs,
  saveStreamPrefs,
  matchLanguageStream,
} from "../player/streamPrefs.js";
import { useSession } from "../app/session.js";
import { go, itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import {
  Backdrop,
  Meta,
  Favorite,
  PlayButton,
} from "../components/MediaActions.jsx";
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
      <p ref={ref} className={expanded ? "overview-text" : "overview-text clamped"}>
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

function Episodes({ series }) {
  const { user, play } = useSession(),
    [season, set] = useState("");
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
          fields,
        })
        : null,
    [selected],
  );
  if (!seasons) return wait;
  if (!seasons.Items.length) return <p>No seasons available.</p>;
  return (
    <section>
      <select
        aria-label="Season"
        value={selected}
        onChange={(e) => set(e.target.value)}
      >
        {seasons.Items.map((s) => (
          <option key={s.Id} value={s.Id}>
            {s.Name}
          </option>
        ))}
      </select>
      {eps
        ? eps.Items.map((i) => (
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
                {i.IndexNumber}. {i.Name} {i.UserData?.Played && "✓"}
              </h2>
              <p>{formatOverview(i.Overview)}</p>
              {position(i) > 0 && (
                <small>Resume at {clock(position(i))}</small>
              )}
            </a>
          </article>
        ))
        : waiting}
    </section>
  );
}
function PlaybackPrefs({ target, user, userConfig, prefs, update }) {
  const sources = target?.MediaSources || [];
  const [picked, setPicked] = useState(() =>
    loadStreamPrefs(user.Id, target?.Id),
  );
  useEffect(() => {
    setPicked(loadStreamPrefs(user.Id, target?.Id));
  }, [user.Id, target?.Id]);

  const activeSource =
    (picked.mediaSourceId &&
      sources.find((s) => s.Id === picked.mediaSourceId)) ||
    sources[0];
  const streams = activeSource?.MediaStreams || target?.MediaStreams || [];
  const audios = streams.filter((s) => s.Type === "Audio");
  const subs = streams.filter((s) => s.Type === "Subtitle");
  const cfg = userConfig || user.Configuration || {};
  const prefAudio = matchLanguageStream(audios, cfg.AudioLanguagePreference);
  const prefSub =
    cfg.SubtitleMode !== "None"
      ? matchLanguageStream(subs, cfg.SubtitleLanguagePreference)
      : null;

  const audioVal =
    picked.audio !== undefined && audios.some((t) => t.Index === picked.audio)
      ? picked.audio
      : (prefAudio?.Index ??
        audios.find((t) => t.IsDefault)?.Index ??
        audios[0]?.Index ??
        "");
  const subVal =
    picked.sub !== undefined &&
    (picked.sub === -1 || subs.some((t) => t.Index === picked.sub))
      ? picked.sub
      : prefs.subs
        ? (prefSub?.Index ?? subs.find((t) => t.IsDefault)?.Index ?? -1)
        : -1;

  function chooseTrack(key, raw) {
    if (key === "mediaSourceId") {
      const next = { mediaSourceId: raw, audio: undefined, sub: undefined };
      setPicked(next);
      saveStreamPrefs(user.Id, target.Id, next);
      return;
    }
    const val = Number(raw);
    const next = { ...picked, [key]: val };
    setPicked(next);
    saveStreamPrefs(user.Id, target.Id, { [key]: val });
  }

  return (
    <div className="playback-prefs" role="group" aria-label="Playback options">
      {sources.length > 1 && (
        <label className="pref-chip">
          <select
            aria-label="Media version"
            value={activeSource?.Id || ""}
            onChange={(e) => chooseTrack("mediaSourceId", e.target.value)}
          >
            {sources.map((s) => (
              <option key={s.Id} value={s.Id}>
                {s.Name || s.Container || s.Id}
              </option>
            ))}
          </select>
        </label>
      )}
      {audios.length > 0 && (
        <label className="pref-chip">
          <AudioLines size={15} aria-hidden="true" />
          <select
            aria-label="Audio track"
            value={audioVal}
            onChange={(e) => chooseTrack("audio", e.target.value)}
          >
            {audios.map((t) => (
              <option key={t.Index} value={t.Index}>
                {t.DisplayTitle || t.Language || "Track " + t.Index}
              </option>
            ))}
          </select>
        </label>
      )}
      {subs.length > 0 && (
        <label className="pref-chip">
          <Captions size={15} aria-hidden="true" />
          <select
            aria-label="Subtitle track"
            value={subVal}
            onChange={(e) => chooseTrack("sub", e.target.value)}
          >
            <option value={-1}>Subtitles: Off</option>
            {subs.map((t) => (
              <option key={t.Index} value={t.Index}>
                {t.DisplayTitle || t.Language || "Track " + t.Index}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="pref-chip">
        <Signal size={15} aria-hidden="true" />
        <select
          aria-label="Bitrate"
          value={Number(prefs.rate || 0)}
          onChange={(e) => update({ ...prefs, rate: Number(e.target.value) })}
        >
          {BITRATES_MBPS.map((n) => (
            <option key={n} value={n}>
              {n ? n + " Mbps" : "Original preferred"}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function Details({ id }) {
  const { user, userConfig, patch, change, play, download, prefs, update } =
    useSession();
  const [data, wait] = useData(async () => {
    const q = { userId: user.Id },
      detailFields = fields + ",MediaSources,People,Chapters,Trickplay",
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
            fields: detailFields,
          })
        ).Items[0];
    }
    return { item, first };
  }, [id]);
  if (!data) return wait;
  const i = patch(data.item),
    series = i.Type === "Series",
    folder = i.IsFolder || i.Type === "BoxSet",
    video =
      i.MediaType === "Video" || ["Episode", "Movie", "Video"].includes(i.Type);
  const target = series ? data.first : video ? i : null;
  return (
    <div className="details page">
      <Backdrop item={i} />
      <button
        className="round"
        title="Back"
        onClick={() => (history.state?.veil ? history.back() : go("home"))}
      >
        <ArrowLeft />
      </button>
      <div className="details-head">
        <div className="summary">
          {i.SeriesId && (
            <a href={"#item/" + i.SeriesId}>
              {i.SeriesName} · S{i.ParentIndexNumber} E{i.IndexNumber}
            </a>
          )}
          <h1>{i.Name}</h1>
        <Meta item={i} />
        <p className="genres">
          {i.CommunityRating > 0 && (
            <>
              <Star />
              {i.CommunityRating.toFixed(1)}
            </>
          )}
          {i.Genres?.join("  ·  ")}
        </p>
        <Overview key={i.Id} text={i.Overview} />
        {series && target && <small>Next up · {title(target)}</small>}
        <div className="actions">
          {target && <PlayButton item={target} />}
          {target && position(target) > 0 && (
            <button
              className="round"
              title="Play from beginning"
              onClick={() => play(target, true)}
            >
              <RotateCcw />
            </button>
          )}
          <Favorite item={i} />
          {video && (
            <>
              <button
                className="round"
                title={i.UserData?.Played ? "Mark unwatched" : "Mark watched"}
                onClick={() => change(i, "Played")}
              >
                {i.UserData?.Played ? <EyeOff /> : <Eye />}
              </button>
              {user.Policy?.EnableContentDownloading !== false && (
                <button
                  className="round"
                  title="Download original"
                  onClick={() => download(i)}
                >
                  <Download />
                </button>
              )}
            </>
          )}
        </div>
          {target && (
            <PlaybackPrefs
              key={target.Id}
              target={target}
              user={user}
              userConfig={userConfig}
              prefs={prefs}
              update={update}
            />
          )}
        </div>
        {!i.SeriesId && i.ImageTags?.Logo && (
          <Artwork
            className="summary-logo"
            src={art(i, "Logo", 900)}
            alt=""
          />
        )}
      </div>
      {series ? (
        <Episodes series={i} />
      ) : folder ? (
        <Grid route="collection" query={{ parentId: id, recursive: false }} />
      ) : video ? (
        <Similar id={id} />
      ) : (
        <p>This media type cannot be played by VEIL.</p>
      )}
      {i.People?.length > 0 && <CastAndCrew people={i.People} />}
      {(video || series) && <Extras id={id} play={play} />}
    </div>
  );
}
function CastAndCrew({ people }) {
  const list = people.slice(0, 18);
  return (
    <section className="cast-section">
      <h2>Cast &amp; Crew</h2>
      <div className="cast-track">
        {list.map((p, idx) => (
          <a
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
          </a>
        ))}
      </div>
    </section>
  );
}
function Extras({ id, play }) {
  const { user } = useSession();
  const [data] = useData(async () => {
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
function Similar({ id }) {
  const { user } = useSession();
  const [data] = useData(
    () => api("/Items/" + id + "/Similar", { userId: user.Id, limit: 14 }),
    [id],
  );
  return <Rail name="More Like This" items={data?.Items} />;
}

export { Details };
