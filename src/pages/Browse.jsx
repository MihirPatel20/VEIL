import { useEffect, useState } from "react";
import { Search, History, X } from "lucide-react";
import { api } from "../services/api.js";
import { useSession, loadStored } from "../app/session.js";
import { nav } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import { Grid } from "../components/MediaList.jsx";

function Browse({ route, id }) {
  const { user } = useSession(),
    [text, type] = useState(""),
    [term, search] = useState(""),
    [sort, order] = useState("SortName");
  const recentKey = JSON.stringify([
    "recent-searches",
    localStorage.server,
    user.Id,
  ]);
  const [recent, setRecent] = useState(() => {
    const saved = loadStored(recentKey, []);
    return Array.isArray(saved)
      ? saved.filter((q) => typeof q === "string").slice(0, 10)
      : [];
  });
  function saveRecent(next) {
    setRecent(next);
    try {
      if (next.length) localStorage.setItem(recentKey, JSON.stringify(next));
      else localStorage.removeItem(recentKey);
    } catch {
      // Keep the list available in memory when browser storage is disabled.
    }
  }
  function rememberSearch(value) {
    const q = value.trim();
    if (!q || route !== "search") return;
    saveRecent(
      [q, ...recent.filter((v) => v.toLowerCase() !== q.toLowerCase())].slice(
        0,
        10,
      ),
    );
  }
  useEffect(() => {
    if (route !== "search" || !term || term !== text.trim()) return;
    const timer = setTimeout(() => rememberSearch(term), 1000);
    return () => clearTimeout(timer);
  }, [term, text, route]);
  const [lib, wait] = useData(
    () => (id ? api("/Items/" + id, { userId: user.Id }) : true),
    [id],
  );
  useEffect(() => {
    const t = setTimeout(() => search(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  if (!lib) return wait;
  const types = {
    movies: "Movie",
    tv: "Series",
    collections: "BoxSet",
    history: "Movie,Episode,Video",
  };
  const query = {
    includeItemTypes: types[route] || "Movie,Series,BoxSet,Video,Episode",
    searchTerm: term,
    sortBy: sort,
    sortOrder: sort === "SortName" ? "Ascending" : "Descending",
  };
  if (route === "library")
    Object.assign(query, {
      parentId: id,
      includeItemTypes:
        lib.CollectionType === "tvshows"
          ? "Series"
          : lib.CollectionType === "movies"
            ? "Movie"
            : term
              ? query.includeItemTypes
              : undefined,
      recursive: !!term || ["tvshows", "movies"].includes(lib.CollectionType),
    });
  if (route === "watchlist") query.isFavorite = true;
  if (route === "history")
    Object.assign(query, {
      filters: "IsPlayed",
      sortBy: "DatePlayed",
      sortOrder: "Descending",
    });
  return (
    <div className="page">
      <h1>
        {lib.Name || nav.find((x) => x[0] === route)?.[1] || "Watch history"}
      </h1>
      <div className="tools">
        <label>
          <Search />
          <input
            type="search"
            value={text}
            autoFocus={
              route === "search" &&
              !window.matchMedia("(max-width: 700px), (pointer: coarse)")
                .matches
            }
            placeholder="Search titles"
            autoComplete="off"
            enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              rememberSearch(text);
              search(text.trim());
              e.currentTarget.blur();
            }}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        {route !== "history" && (
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="SortName">Title A–Z</option>
            <option value="DateCreated">Recently added</option>
            <option value="PremiereDate">Release date</option>
            <option value="CommunityRating">Top rated</option>
          </select>
        )}
      </div>
      {route === "search" && !text.trim() && recent.length > 0 ? (
        <section className="recent-searches">
          <header>
            <h2>Recent searches</h2>
            <button onClick={() => saveRecent([])}>Clear all</button>
          </header>
          {recent.map((q) => (
            <div key={q}>
              <button
                onClick={() => {
                  type(q);
                  search(q);
                  rememberSearch(q);
                }}
              >
                <History size={18} />
                <span>{q}</span>
              </button>
              <button
                aria-label={"Remove " + q}
                onClick={() => saveRecent(recent.filter((v) => v !== q))}
              >
                <X size={17} />
              </button>
            </div>
          ))}
        </section>
      ) : route === "search" && !term ? (
        <p>
          Search movies, shows, collections and episodes across your libraries.
        </p>
      ) : (
        <div
          onClickCapture={(e) => {
            if (e.target.closest(".grid a")) rememberSearch(term);
          }}
        >
          <Grid key={JSON.stringify(query)} query={query} route={route} />
        </div>
      )}
    </div>
  );
}

export { Browse };
