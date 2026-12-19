import { Tooltip } from "../components/Tooltip.jsx";
import { Dropdown } from "../components/Dropdown.jsx";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  History,
  X,
  Sparkles,
  Film,
  Tv,
  SlidersHorizontal,
  Copy,
  Shuffle,
} from "lucide-react";
import { api, list } from "../services/api.js";
import { useSession, loadStored } from "../app/session.js";
import { nav, itemPath } from "../app/navigation.js";
import { useData } from "../hooks/useData.jsx";
import SortPicker from "../components/SortPicker.jsx";
import PageHeader, { pageCategory } from "../components/PageHeader.jsx";
import { Card, Grid } from "../components/MediaList.jsx";

const mediaTypes = [
  ["", "All", Sparkles],
  ["Movie", "Movies", Film],
  ["Series", "TV Shows", Tv],
  ["Episode", "Episodes", SlidersHorizontal],
  ["BoxSet", "Collections", Copy],
];

function Browse({ route, id }) {
  const { user, tell } = useSession(),
    [text, type] = useState(""),
    [term, search] = useState(""),
    [kind, setKind] = useState(""),
    [sort, order] = useState("SortName"),
    [expanded, expand] = useState(false),
    [studio, setStudio] = useState(""),
    [genre, setGenre] = useState(""),
    [year, setYear] = useState(""),
    [rating, setRating] = useState(""),
    [watched, setWatched] = useState(""),
    [letter, setLetter] = useState("");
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
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 700px)").matches,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef(null);
  const recentOpenedKey = JSON.stringify([
    "recently-opened",
    localStorage.server,
    user.Id,
  ]);
  const legacyLastKey = JSON.stringify([
    "last-opened",
    localStorage.server,
    user.Id,
  ]);
  function rememberOpened(item) {
    if (!item?.Id || route !== "search") return;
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
    const rawSaved = loadStored(recentOpenedKey, null);
    const current = Array.isArray(rawSaved)
      ? rawSaved.filter((x) => x?.Id)
      : (() => {
          const legacy = loadStored(legacyLastKey, null);
          return legacy?.Id ? [legacy] : [];
        })();
    const next = [entry, ...current.filter((x) => x.Id !== item.Id)];
    try {
      localStorage.setItem(recentOpenedKey, JSON.stringify(next));
    } catch {
      // Ignore storage errors when browser storage is disabled.
    }
  }
  const savedOpened = loadStored(recentOpenedKey, null);
  const recentlyOpened = Array.isArray(savedOpened)
    ? savedOpened.filter((x) => x?.Id)
    : (() => {
        const legacy = loadStored(legacyLastKey, null);
        return legacy?.Id ? [legacy] : [];
      })();
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    if (!searchOpen) return;
    function dismiss(e) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [searchOpen]);
  const [facets] = useData(async () => {
    if (!["movies", "tv", "library", "search"].includes(route)) return null;
    if (route === "library" && !lib) return null;
    const facetParams = {
      userId: user.Id,
      includeItemTypes:
        route === "movies" ||
        (route === "library" && lib?.CollectionType === "movies")
          ? "Movie"
          : route === "tv" ||
              (route === "library" && lib?.CollectionType === "tvshows")
            ? "Series"
            : "Movie,Series",
      parentId: route === "library" ? id : undefined,
      recursive: true,
    };
    const [g, studios, y] = await Promise.all([
      api("/Genres", facetParams).catch(() => ({ Items: [] })),
      api("/Studios", facetParams).catch(() => ({ Items: [] })),
      api("/Years", facetParams).catch(() => ({ Items: [] })),
    ]);
    return {
      studios: studios?.Items || [],
      genres: (g?.Items || []).map((x) => x.Name).filter(Boolean),
      years: (y?.Items || [])
        .map((x) => x.Name)
        .filter(Boolean)
        .sort((a, b) => Number(b) - Number(a)),
    };
  }, [route, id, lib?.CollectionType, user.Id]);
  if (!lib) return wait;
  const typed = text.trim().toLowerCase();
  const matchingRecent = typed
    ? recent.filter((q) => q.toLowerCase().includes(typed))
    : recent;
  const showDropdown =
    route === "search" && searchOpen && matchingRecent.length > 0;
  const types = {
    movies: "Movie",
    tv: "Series",
    collections: "BoxSet",
    history: "Movie,Episode,Video",
  };
  const query = {
    includeItemTypes:
      kind || types[route] || "Movie,Series,BoxSet,Video,Episode",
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
  if (route === "person")
    Object.assign(query, {
      personIds: id,
      includeItemTypes: "Movie,Series",
      recursive: true,
    });
  if (studio) query.studioIds = studio;
  if (genre) query.genres = genre;
  if (year) query.years = year;
  if (rating) query.officialRatings = rating;
  if (watched) query.filters = watched;
  if (letter) query.nameStartsWith = letter;
  async function surpriseMe() {
    try {
      const data = await list(user.Id, {
        ...query,
        limit: 1,
        sortBy: "Random",
      });
      const pick = data?.Items?.[0];
      if (pick) location.hash = itemPath(pick);
      else tell?.("No matching titles found.");
    } catch {
      tell?.("Could not pick a random title.");
    }
  }
  const showFacets = ["movies", "tv", "library", "search"].includes(route);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  if (route === "history")
    Object.assign(query, {
      filters: "IsPlayed",
      sortBy: "DatePlayed",
      sortOrder: "Descending",
    });
  return (
    <div className={route === "search" ? "page search-page" : "page"}>
      <PageHeader
        category={pageCategory(route)}
        title={
          lib.Name || nav.find((x) => x[0] === route)?.[1] || "Watch History"
        }
      />
      <div className="tools">
        <div
          className="search-field"
          ref={searchBoxRef}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setSearchOpen(false);
            }
          }}
        >
          <label>
            <Search />
            <input
              type="search"
              value={text}
              aria-label="Search titles"
              aria-expanded={showDropdown}
              placeholder={
                route === "search" && !isMobile
                  ? "Search movies, shows, collections and episodes..."
                  : "Search titles"
              }
              autoComplete="off"
              enterKeyHint="search"
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchOpen(false);
                  return;
                }
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                rememberSearch(text);
                search(text.trim());
                setSearchOpen(false);
                e.currentTarget.blur();
              }}
              onChange={(e) => {
                type(e.target.value);
                setSearchOpen(true);
              }}
            />
          </label>
          {showDropdown && (
            <div
              className="recent-dropdown"
              role="listbox"
              aria-label="Recent searches"
            >
              <header>
                <span>Recent searches</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => saveRecent([])}
                >
                  Clear all
                </button>
              </header>
              {matchingRecent.map((q) => (
                <div className="recent-dropdown-row" key={q}>
                  <button
                    type="button"
                    role="option"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      type(q);
                      search(q);
                      rememberSearch(q);
                      setSearchOpen(false);
                    }}
                  >
                    <History size={16} />
                    <span>{q}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={"Remove " + q}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => saveRecent(recent.filter((v) => v !== q))}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        {route !== "history" && <SortPicker value={sort} onChange={order} />}
        {route === "search" && (
          <Tooltip
            className="shuffle-btn"
            title="Filters"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <SlidersHorizontal size={17} />
          </Tooltip>
        )}
        {showFacets && route !== "search" && (
          <Tooltip
            type="button"
            className="shuffle-btn"
            title="Surprise me"
            aria-label="Surprise me"
            onClick={surpriseMe}
          >
            <Shuffle size={17} />
          </Tooltip>
        )}
      </div>
      {showFacets && (route !== "search" || expanded) && (
        <>
          <div className="browse-filters" role="group" aria-label="Filters">
            {facets?.genres?.length > 0 && (
              <Dropdown
                aria-label="Filter by genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
              >
                <option value="">All genres</option>
                {facets.genres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </Dropdown>
            )}
            {facets?.studios?.length > 0 && (
              <Dropdown
                aria-label="Filter by studio"
                value={studio}
                onChange={(e) => setStudio(e.target.value)}
              >
                <option value="">All studios</option>
                {facets.studios.map((s) => (
                  <option value={s.Id} key={s.Id}>
                    {s.Name}
                  </option>
                ))}
              </Dropdown>
            )}
            {facets?.years?.length > 0 && (
              <Dropdown
                aria-label="Filter by year"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              >
                <option value="">All years</option>
                {facets.years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Dropdown>
            )}
            <Dropdown
              aria-label="Filter by content rating"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
            >
              <option value="">All ratings</option>
              {[
                "G",
                "PG",
                "PG-13",
                "R",
                "NC-17",
                "TV-Y",
                "TV-G",
                "TV-PG",
                "TV-14",
                "TV-MA",
              ].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Dropdown>
            <Dropdown
              aria-label="Filter by watched status"
              value={watched}
              onChange={(e) => setWatched(e.target.value)}
            >
              <option value="">All status</option>
              <option value="IsUnplayed">Unwatched</option>
              <option value="IsPlayed">Watched</option>
            </Dropdown>
            {(studio || genre || year || rating || watched || letter) && (
              <button
                type="button"
                className="clear-filters"
                onClick={() => {
                  setStudio("");
                  setGenre("");
                  setYear("");
                  setRating("");
                  setWatched("");
                  setLetter("");
                }}
              >
                Clear
              </button>
            )}
          </div>
          <div className="alpha-bar" role="group" aria-label="Jump to letter">
            <button
              type="button"
              aria-pressed={!letter}
              onClick={() => setLetter("")}
            >
              All
            </button>
            {alphabet.map((ch) => (
              <button
                key={ch}
                type="button"
                aria-pressed={letter === ch}
                onClick={() => setLetter(letter === ch ? "" : ch)}
              >
                {ch}
              </button>
            ))}
          </div>
        </>
      )}
      {route === "search" && (
        <div role="group" aria-label="Media type" className="media-filters">
          {mediaTypes.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
      {route === "search" &&
      !term &&
      !(genre || studio || year || watched || rating || letter || kind) ? (
        recentlyOpened.length > 0 ? (
          <section className="recently-opened" aria-label="Recently opened">
            <h2>Recently opened</h2>
            <div className="grid">
              {recentlyOpened.map((item) => (
                <Card key={item.Id} item={item} caption="search" />
              ))}
            </div>
          </section>
        ) : (
          <p className="search-hint">Search across your libraries.</p>
        )
      ) : (
        <div
          onClickCapture={(e) => {
            if (e.target.closest(".grid a")) rememberSearch(term);
          }}
        >
          <Grid
            key={JSON.stringify(query)}
            query={query}
            route={route}
            onSelect={route === "search" ? rememberOpened : undefined}
          />
        </div>
      )}
    </div>
  );
}

export { Browse };
