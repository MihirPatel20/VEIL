import { Bookmark, BookmarkX, Eye, EyeOff, Play } from "lucide-react";
import { Tooltip } from "./Tooltip.jsx";
import { Artwork } from "./Artwork.jsx";
import { art, position, clock, T } from "../services/api.js";
import { useSession } from "../app/session.js";

function Backdrop({ item }) {
  return (
    <div className="backdrop" key={item.Id}>
      <Artwork alt="" fetchPriority="high" src={art(item, "Backdrop", 2560)} />
    </div>
  );
}
function Meta({ item: i }) {
  const mins = Math.round(i.RunTimeTicks / T / 60),
    v = i.MediaStreams?.find((x) => x.Type === "Video"),
    format = [
      v?.Width >= 3800 ? "4K" : v?.Width >= 1900 ? "HD" : "",
      v?.VideoRangeType?.startsWith("DOVI")
        ? "Dolby Vision"
        : v?.VideoRange === "HDR"
          ? "HDR"
          : "",
    ]
      .filter(Boolean)
      .join("  ");
  return (
    <div className="meta">
      {[
        i.ProductionYear,
        mins > 0 &&
          (mins >= 60 ? Math.floor(mins / 60) + "h " : "") + (mins % 60) + "m",
        i.OfficialRating,
        format,
      ]
        .filter(Boolean)
        .map((v, k) => (
          <span key={k}>{v}</span>
        ))}
    </div>
  );
}
function WatchedActionIcon({ item, ...props }) {
  const Icon = item.UserData?.Played ? EyeOff : Eye;
  return <Icon aria-hidden="true" {...props} />;
}
function WatchlistActionIcon({ item, ...props }) {
  const Icon = item.UserData?.IsFavorite ? BookmarkX : Bookmark;
  return <Icon aria-hidden="true" {...props} />;
}
function Favorite({ item }) {
  const { change } = useSession(),
    saved = item.UserData?.IsFavorite;
  return (
    <Tooltip
      className="round"
      title={saved ? "Remove from watchlist" : "Add to watchlist"}
      aria-pressed={Boolean(saved)}
      onClick={() => change(item, "Favorite")}
    >
      <WatchlistActionIcon item={item} />
    </Tooltip>
  );
}
function PlayButton({ item, hero = false, compact = false }) {
  const { play } = useSession();
  return (
    <button className="play" onClick={() => play(item)}>
      <Play fill="currentColor" />
      {!hero && position(item) > 0
        ? compact && item.RunTimeTicks > 0 ? "Resume" : "Resume " + clock(position(item))
        : "Play"}
    </button>
  );
}

export { Backdrop, Meta, Favorite, PlayButton, WatchedActionIcon, WatchlistActionIcon };
