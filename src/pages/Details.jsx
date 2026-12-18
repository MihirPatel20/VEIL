import { Artwork } from "../components/Artwork.jsx";
import { useState } from "react";
import {
  Download,
  Play,
  ArrowLeft,
  Eye,
  EyeOff,
  RotateCcw,
  Star,
} from "lucide-react";
import { api, fields, title, position, clock } from "../services/api.js";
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
                <p>{i.Overview}</p>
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
function Details({ id }) {
  const { user, patch, change, play, download } = useSession();
  const [data, wait] = useData(async () => {
    const q = { userId: user.Id },
      item = await api("/Items/" + id, q);
    let first = item;
    if (item.Type === "Series") {
      first =
        (
          await api("/Shows/NextUp", {
            ...q,
            seriesId: id,
            limit: 1,
            enableResumable: true,
          })
        ).Items[0] ||
        (await api("/Shows/" + id + "/Episodes", { ...q, limit: 1 })).Items[0];
    }
    if (
      item &&
      ["Movie", "Series", "Episode", "Video", "BoxSet"].includes(item.Type)
    ) {
      try {
        const key = JSON.stringify([
          "recently-opened",
          localStorage.server,
          user.Id,
        ]);
        const entry = {
          Id: item.Id,
          Name: item.Name,
          SeriesName: item.SeriesName,
          SeriesId: item.SeriesId,
          Type: item.Type,
          ProductionYear: item.ProductionYear,
          ImageTags: item.ImageTags,
          SeriesPrimaryImageTag: item.SeriesPrimaryImageTag,
          ParentIndexNumber: item.ParentIndexNumber,
          IndexNumber: item.IndexNumber,
          RunTimeTicks: item.RunTimeTicks,
          UserData: item.UserData,
        };
        const saved = JSON.parse(localStorage.getItem(key) || "null");
        const legacy = JSON.parse(
          localStorage.getItem(
            JSON.stringify(["last-opened", localStorage.server, user.Id]),
          ) || "null",
        );
        const prev = Array.isArray(saved)
          ? saved
          : legacy?.Id
            ? [legacy]
            : [];
        const next = [entry, ...prev.filter((x) => x?.Id !== item.Id)];
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Ignore storage errors when browser storage is disabled.
      }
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
        <p>{i.Overview}</p>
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
    </div>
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
