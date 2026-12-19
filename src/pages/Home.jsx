import { Tooltip } from "../components/Tooltip.jsx";
import { Artwork } from "../components/Artwork.jsx";
import { useEffect, useState } from "react";
import { api, art, fields, list } from "../services/api.js";
import { useSession } from "../app/session.js";
import { itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import {
  Backdrop,
  Meta,
  Favorite,
  PlayButton,
} from "../components/MediaActions.jsx";
import { Rail, Libraries } from "../components/MediaList.jsx";

const FEATURED_INTERVAL_MS = 6000;

function Hero({ items }) {
  const [idx, set] = useState(0),
    [hoveredControl, setHoveredControl] = useState(false),
    [keyboardFocus, setKeyboardFocus] = useState(false),
    { prefs } = useSession();
  const i = items[idx] || items[0];
  useEffect(() => {
    if (
      hoveredControl ||
      keyboardFocus ||
      !prefs.rotate ||
      items.length < 2 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setTimeout(() => set(current => (current + 1) % items.length), FEATURED_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [hoveredControl, keyboardFocus, idx, items.length, prefs.rotate]);
  return (
    <header
      className="hero"
      onMouseOver={(e) => setHoveredControl(Boolean(e.target.closest(".heroBody a, .heroBody button")))}
      onMouseLeave={() => setHoveredControl(false)}
      onFocus={(e) => setKeyboardFocus(e.target.matches(":focus-visible"))}
      onBlur={() => setKeyboardFocus(false)}
      onTouchStart={(e) => (e.currentTarget.dataset.tx = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const start = Number(e.currentTarget.dataset.tx);
        delete e.currentTarget.dataset.tx;
        if (!Number.isFinite(start) || items.length < 2) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40)
          set((idx + (dx < 0 ? 1 : -1) + items.length) % items.length);
      }}
    >
      <Backdrop item={i} />
      <div className="heroBody" key={i.Id}>
        <Tooltip as="a" href={"#" + itemPath(i)} className="logo" title={i.Name}>
          {i.ImageTags?.Logo && (
            <Artwork src={art(i, "Logo", 900)} alt={i.Name} />
          )}
          <h1>{i.Name}</h1>
        </Tooltip>
        <Meta item={i} />
        <div className="actions">
          <PlayButton item={i} hero />
          <Favorite item={i} />
        </div>
      </div>
      {items.length > 1 && (
        <div className="dots">
          {items.map((x, k) => (
            <button
              key={x.Id}
              title={x.Name}
              aria-pressed={idx === k}
              onClick={() => set(k)}
            />
          ))}
        </div>
      )}
    </header>
  );
}
export const homeRows = {
  resume: "Continue Watching",
  recent: "Recently Added",
  next: "Next Up",
  because: "Because You Watched",
  libraries: "Libraries",
};
export function rowOrder(order) {
  const keys = Object.keys(homeRows);
  return [
    ...new Set([
      ...(Array.isArray(order) ? order.filter((k) => keys.includes(k)) : []),
      ...keys,
    ]),
  ];
}
function Home() {
  const {
    user: { Id: userId },
    patch,
    prefs,
    tell,
  } = useSession();
  const [resumeRevision, refreshResume] = useState(0);
  async function removeResume(item) {
    try {
      const data = await api(`/UserItems/${item.Id}/UserData`, { userId }, "POST", { PlaybackPositionTicks: 0 });
      if (data?.PlaybackPositionTicks !== 0) throw new Error("Jellyfin did not confirm that the resume position was cleared.");
      refreshResume(n => n + 1);
      tell("Removed from Continue Watching");
    } catch (error) {
      tell(error.message || "Could not remove from Continue Watching.");
    }
  }
  const showResume = prefs.showResume !== false;
  const showRecent = prefs.showRecent !== false;
  const showNextUp = prefs.showNextUp !== false;
  const showBecause = prefs.showBecause !== false;
  const showLibraries = prefs.showLibraries !== false;
  const [data, fallback] = useData(
    async (signal) => {
      const get = (path, q = {}) =>
        api(
          path,
          { userId, fields, limit: 28, ...q },
          "GET",
          undefined,
          signal,
        );
      const [resume, recent, movies, next, views] = await Promise.all([
        showResume || showBecause
          ? get("/UserItems/Resume", { mediaTypes: "Video" })
          : { Items: [] },
        showRecent
          ? get("/Items/Latest", {
              includeItemTypes: "Movie,Series,Episode,Video",
              groupItems: true,
            })
          : [],
        list(
          userId,
          { includeItemTypes: "Movie", limit: 24, sortBy: "Random" },
          signal,
        ),
        showNextUp ? get("/Shows/NextUp").catch(() => null) : null,
        showLibraries ? api("/UserViews", { userId }) : { Items: [] },
      ]);
      const seed = resume.Items?.[0];
      const seedId = seed?.SeriesId || seed?.Id;
      const because =
        showBecause && seedId
          ? await api("/Items/" + seedId + "/Similar", {
              userId,
              limit: 14,
            }).catch(() => null)
          : null;
      const featured = movies.Items.sort(
        (a, b) =>
          Number(!!b.BackdropImageTags?.length) -
          Number(!!a.BackdropImageTags?.length),
      ).slice(0, 5);
      return {
        resume: resume.Items,
        recent,
        featured,
        next: next?.Items,
        views: views.Items,
        becauseName: seed?.SeriesName || seed?.Name,
        because: because?.Items,
      };
    },
    [userId, showResume, showRecent, showNextUp, showBecause, showLibraries, resumeRevision],
  );
  if (!data) return fallback;
  const { featured, resume, recent, next, views, becauseName, because } = data;
  return (
    <div className={featured.length ? "home" : "page"}>
      {featured.length ? <Hero items={featured.map(patch)} /> : <h1>Home</h1>}
      {rowOrder(prefs.homeOrder).map((key) => {
        if (key === "libraries")
          return showLibraries && <Libraries key={key} items={views} />;
        if (key === "because")
          return (
            showBecause &&
            !!becauseName && (
              <Rail
                key={key}
                name={"Because You Watched " + becauseName}
                items={because}
              />
            )
          );
        return (
          <Rail
            key={key}
            name={homeRows[key]}
            items={{ resume, recent, next }[key]}
            onRemoveResume={key === "resume" ? removeResume : undefined}
          />
        );
      })}
    </div>
  );
}

export { Home };
