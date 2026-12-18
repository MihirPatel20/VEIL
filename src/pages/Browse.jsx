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
} from "lucide-react";
import { api } from "../services/api.js";
import { useSession, loadStored } from "../app/session.js";
import { nav } from "../app/navigation.js";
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
  const { user } = useSession(),
    [text, type] = useState(""),
    [term, search] = useState(""),
    [kind, setKind] = useState(""),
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
    const next = [entry, ...recentlyOpened.filter((x) => x.Id !== item.Id)];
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
        title={lib.Name || nav.find((x) => x[0] === route)?.[1] || "Watch History"}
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
      </div>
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
      {route === "search" && !term ? (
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
