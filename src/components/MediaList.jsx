import { Tooltip } from "./Tooltip.jsx";
import { Artwork } from "./Artwork.jsx";
import { useEffect, useState, useRef } from "react";
import { ChevronRight, ChevronLeft, Check } from "lucide-react";
import { art, list, title, position, T } from "../services/api.js";
import { useSession } from "../app/session.js";
import { itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";

function Card({ item: i, caption, onSelect }) {
  const p = Math.min(100, ((position(i) * T) / i.RunTimeTicks) * 100) || 0;
  return (
    <Tooltip as="a"
      className="card"
      href={"#" + itemPath(i)}
      title={title(i)}
      onClick={onSelect ? () => onSelect(i) : undefined}
    >
      <div className="poster">
        <span>{i.SeriesName || i.Name}</span>
        <Artwork loading="lazy" src={art(i)} alt={title(i)} />
        {p > 0 ? (
          <div className="progress">
            <div style={{ width: p + "%" }} />
          </div>
        ) : i.UserData?.Played ? (
          <Check className="watched" />
        ) : null}
      </div>
      {caption && (
        <>
          <b>{title(i)}</b>
          <small>
            {caption === "history" && i.UserData?.LastPlayedDate
              ? new Date(i.UserData.LastPlayedDate).toLocaleDateString()
              : [i.ProductionYear, i.Type].filter(Boolean).join(" · ")}
          </small>
        </>
      )}
    </Tooltip>
  );
}
function Rail({ name, items, headerControls = false }) {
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
      <div className="track" ref={ref}>
        {items.map((i) => (
          <Card key={i.Id} item={i} />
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
function Libraries({ items }) {
  return (
    <section className="libraries">
      <h2>Libraries</h2>
      <div>
        {items.map((i) => (
          <a href={"#library/" + i.Id} key={i.Id}>
            <Artwork loading="lazy" src={art(i, "Primary", 720)} alt="" />
            <b>{i.Name}</b>
          </a>
        ))}
      </div>
      {!items.length && <p>No libraries are visible to this account.</p>}
    </section>
  );
}
function Grid({ query, route, onSelect }) {
  const { user, patch } = useSession(),
    [page, set] = useState(0),
    limit = 42;
  const [data, fallback] = useData(
    (signal) =>
      list(user.Id, { limit, startIndex: page * limit, ...query }, signal),
    [page, query],
  );
  if (!data) return fallback;
  const items = data.Items.map(patch).filter(
    (i) => route !== "watchlist" || i.UserData?.IsFavorite,
  );
  return (
    <>
      {items.length ? (
        <div className="grid">
          {items.map((i) => (
            <Card key={i.Id} item={i} caption={route} onSelect={onSelect} />
          ))}
        </div>
      ) : (
        <p className="empty">No matching titles.</p>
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
}

export { Card, Rail, Libraries, Grid };
