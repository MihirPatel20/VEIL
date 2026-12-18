import MobileNavigation from "./components/MobileNavigation";
import AccountMenu from "./components/AccountMenu.jsx";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  House,
  Search,
  Film,
  Tv,
  Layers,
  Bookmark,
  Download,
  Server,
  Settings,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Play,
  Plus,
  Check,
  ArrowLeft,
  Eye,
  EyeOff,
  History,
  LogOut,
  UserRound,
  ArrowRight,
  RotateCcw,
  X,
  LoaderCircle,
  Star,
} from "lucide-react";
import { api, art, fields, list, title, position, clock, T } from "./services/api";
import Player from "./components/Player";
const C = createContext(),
  ctx = () => useContext(C);
const nav = [
  ["home", "Home", House],
  ["search", "Search", Search],
  ["movies", "Movies", Film],
  ["tv", "TV Shows", Tv],
  ["collections", "Collections", Layers],
  ["watchlist", "Watchlist", Bookmark],
  ["downloads", "Downloads", Download],
  ["sources", "Sources", Server],
  ["settings", "Settings", Settings],
];
const go = (path) => (location.hash = path);
const itemPath = (i) => "item/" + i.Id;
function load(key, fallback) {
  try {
    return JSON.parse(localStorage[key]) ?? fallback;
  } catch {
    return fallback;
  }
}
function useData(fn, deps) {
  const [state, set] = useState({}),
    [retry, refresh] = useState(0);
  const key = JSON.stringify([...deps, retry]);
  useEffect(() => {
    const a = new AbortController();
    Promise.resolve()
      .then(() => fn(a.signal))
      .then((value) => {
        if (!a.signal.aborted) set({ key, value });
      })
      .catch((e) => {
        if (!a.signal.aborted) set({ key, error: e.message });
      });
    return () => a.abort();
  }, [key]);
  return [
    state.key === key ? state.value : null,
    state.key === key && state.error ? (
      <div className="empty">
        {state.error}
        <button onClick={() => refresh(retry + 1)}>
          <RotateCcw />
          Retry
        </button>
      </div>
    ) : (
      <div className="busy">
        <LoaderCircle className="spin" />
      </div>
    ),
  ];
}
const Brand = ({ compact = false }) => (
  <div className="brand">
    <picture>
      {compact && <source media="(max-width: 700px)" srcSet="/mark.svg?veil" />}
      <img src="/veil.svg" alt="VEIL" />
    </picture>
  </div>
);
function Login({ onLogin, message }) {
  const [busy, set] = useState(false),
    [error, fail] = useState(message),
    [reveal, toggle] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.currentTarget));
    input.server = input.server.trim().replace(/\/+$/, "");
    input.username = input.username.trim();
    set(true);
    fail("");
    try {
      const device =
        localStorage.device ||
        (localStorage.device =
          crypto.randomUUID?.() ??
          "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
          }));
      const user = await api("/login", {}, "POST", { ...input, device });
      localStorage.server = input.server;
      onLogin(user);
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="login">
      <Brand />
      <form onSubmit={submit}>
        <h1>Welcome back</h1>
        <p>Sign in to your Jellyfin server.</p>
        <label>
          Server URL
          <input
            name="server"
            type="url"
            defaultValue={localStorage.server || "http://localhost:8096"}
            required
            placeholder="http://localhost:8096"
          />
        </label>
        <label>
          Username
          <input required name="username" autoComplete="username" />
        </label>
        <label>
          Password
          <div className="password">
            <input
              type={reveal ? "text" : "password"}
              name="password"
              autoComplete="current-password"
            />
            <button
              type="button"
              title={reveal ? "Hide password" : "Show password"}
              onClick={() => toggle(!reveal)}
            >
              {reveal ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Connecting…" : "Sign in"}
          <ArrowRight />
        </button>
      </form>
    </div>
  );
}
function Avatar() {
  const { user } = ctx();
  return (
    <span className="avatar">
      {user.Name[0]}
      {user.PrimaryImageTag && (
        <img
          src={
            "/jf/UserImage?userId=" + user.Id + "&tag=" + user.PrimaryImageTag
          }
          onError={(e) => (e.target.hidden = true)}
          alt=""
        />
      )}
    </span>
  );
}
function Sidebar({ route, logout }) {
  const { user } = ctx(),
    [open, set] = useState(false);
  useEffect(() => set(false), [route]);
  return (
    <aside>
      <Brand compact />
      <nav>
        {nav.map(([key, label, Icon]) => (
          <a
            href={"#" + key}
            key={key}
            aria-current={route === key ? "page" : undefined}
          >
            <Icon />
            {label}
          </a>
        ))}
      </nav>
      {open && (
        <>
          <div className="veil" onClick={() => set(false)} />
          <AccountMenu user={user} logout={logout} close={()=>set(false)} />
        </>
      )}
      <button aria-expanded={open} className="user" onClick={() => set(!open)}>
        <Avatar />
        <b>{user.Name}</b>
        <ChevronDown />
      </button>
    </aside>
  );
}
function Backdrop({ item }) {
  return (
    <div className="backdrop" key={item.Id}>
      <img
        alt=""
        fetchPriority="high"
        src={art(item, "Backdrop", 2560)}
        onError={(e) => (e.target.hidden = true)}
      />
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
function Favorite({ item }) {
  const { change } = ctx(),
    saved = item.UserData?.IsFavorite;
  return (
    <button
      className="round"
      title={saved ? "Remove from watchlist" : "Add to watchlist"}
      onClick={() => change(item, "Favorite")}
    >
      {saved ? <Check /> : <Plus />}
    </button>
  );
}
function PlayButton({ item, hero = false }) {
  const { play } = ctx();
  return (
    <button className="play" onClick={() => play(item)}>
      <Play fill="currentColor" />
      {!hero && position(item) > 0 ? "Resume " + clock(position(item)) : "Play"}
    </button>
  );
}
function Hero({ items }) {
  const [idx, set] = useState(0),
    [pause, hold] = useState(false),
    { prefs } = ctx();
  const i = items[idx] || items[0];
  useEffect(() => {
    if (
      pause ||
      !prefs.rotate ||
      items.length < 2 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setTimeout(() => set((idx + 1) % items.length), 12000);
    return () => clearTimeout(timer);
  }, [pause, idx, items, prefs.rotate]);
  return (
    <header
      className="hero"
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
    >
      <Backdrop item={i} />
      <div className="heroBody" key={i.Id}>
        <a href={"#" + itemPath(i)} className="logo" title={i.Name}>
          {i.ImageTags?.Logo && (
            <img
              src={art(i, "Logo", 900)}
              alt={i.Name}
              onError={(e) => (e.target.hidden = true)}
            />
          )}
          <h1>{i.Name}</h1>
        </a>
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
function Card({ item: i, caption }) {
  const p = Math.min(100, ((position(i) * T) / i.RunTimeTicks) * 100) || 0;
  return (
    <a className="card" href={"#" + itemPath(i)} title={title(i)}>
      <div className="poster">
        <span>{i.SeriesName || i.Name}</span>
        <img
          loading="lazy"
          src={art(i)}
          alt={title(i)}
          onError={(e) => (e.target.hidden = true)}
        />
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
    </a>
  );
}
function Rail({ name, items }) {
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
      <h2>{name}</h2>
      <div className="track" ref={ref}>
        {items.map((i) => (
          <Card key={i.Id} item={i} />
        ))}
      </div>
      {items.length > 1 &&
        [-1, 1].map(
          (d, k) =>
            arrows[k] && (
              <button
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
              </button>
            ),
        )}
    </section>
  );
}
function Home() {
  const {
    user: { Id: userId },
    patch,
  } = ctx();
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
        get("/UserItems/Resume", { mediaTypes: "Video" }),
        get("/Items/Latest", {
          includeItemTypes: "Movie,Series,Episode,Video",
          groupItems: true,
        }),
        list(
          userId,
          { includeItemTypes: "Movie", limit: 24, sortBy: "Random" },
          signal,
        ),
        get("/Shows/NextUp").catch(() => null),
        api("/UserViews", { userId }),
      ]);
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
      };
    },
    [userId],
  );
  if (!data) return fallback;
  const { featured, resume, recent, next, views } = data;
  return (
    <div className={featured.length ? "home" : "page"}>
      {featured.length ? <Hero items={featured.map(patch)} /> : <h1>Home</h1>}
      <Rail name="Continue Watching" items={resume} />
      <Rail name="Recently Added" items={recent} />
      <Rail name="Next Up" items={next} />
      <Libraries items={views} />
    </div>
  );
}
function Libraries({ items }) {
  return (
    <section className="libraries">
      <h2>Libraries</h2>
      <div>
        {items.map((i) => (
          <a href={"#library/" + i.Id} key={i.Id}>
            <img
              loading="lazy"
              src={art(i, "Primary", 720)}
              alt=""
              onError={(e) => (e.target.hidden = true)}
            />
            <b>{i.Name}</b>
          </a>
        ))}
      </div>
      {!items.length && <p>No libraries are visible to this account.</p>}
    </section>
  );
}
function Grid({ query, route }) {
  const { user, patch } = ctx(),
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
            <Card key={i.Id} item={i} caption={route} />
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
function Browse({ route, id }) {
  const { user } = ctx(),
    [text, type] = useState(""),
    [term, search] = useState(""),
    [sort, order] = useState("SortName");
  const recentKey = JSON.stringify(["recent-searches", localStorage.server, user.Id]);
  const [recent, setRecent] = useState(() => {
    const saved = load(recentKey, []);
    return Array.isArray(saved) ? saved.filter(q => typeof q === "string").slice(0, 10) : [];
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
    saveRecent([q, ...recent.filter(v => v.toLowerCase() !== q.toLowerCase())].slice(0, 10));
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
              !window.matchMedia("(max-width: 700px), (pointer: coarse)").matches
            }
            placeholder="Search titles"
            autoComplete="off"
            enterKeyHint="search"
            onKeyDown={e => {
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
          {recent.map(q => (
            <div key={q}>
              <button onClick={() => { type(q); search(q); rememberSearch(q); }}>
                <History size={18} /><span>{q}</span>
              </button>
              <button aria-label={"Remove " + q} onClick={() => saveRecent(recent.filter(v => v !== q))}>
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
        <div onClickCapture={e => {
          if (e.target.closest(".grid a")) rememberSearch(term);
        }}>
          <Grid key={JSON.stringify(query)} query={query} route={route} />
        </div>
      )}
    </div>
  );
}
function Episodes({ series }) {
  const { user, play } = ctx(),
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
                <img
                  src={"/jf/Items/" + i.Id + "/Images/Primary?maxWidth=420"}
                  alt=""
                  onError={(e) => (e.target.hidden = true)}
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
  const { user, patch, change, play, download } = ctx();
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
        onClick={() => (history.state?.aether ? history.back() : go("home"))}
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
  const { user } = ctx();
  const [data] = useData(
    () => api("/Items/" + id + "/Similar", { userId: user.Id, limit: 14 }),
    [id],
  );
  return <Rail name="More Like This" items={data?.Items} />;
}
function Preferences({ route, logout }) {
  const { user, prefs, update, downloads, download } = ctx();
  const [views, wait] = useData(
    () => (route === "sources" ? api("/UserViews", { userId: user.Id }) : null),
    [route],
  );
  const check = (key, label) => (
    <label className="setting">
      {label}
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={() => update({ ...prefs, [key]: !prefs[key] })}
      />
    </label>
  );
  return (
    <div className="page">
      <h1>{nav.find((x) => x[0] === route)?.[1] || "Profile"}</h1>
      {route === "sources" ? (
        <>
          <p>{localStorage.server}</p>
          {views ? <Libraries items={views.Items} /> : wait}
        </>
      ) : route === "downloads" ? (
        <>
          <p>
            Original files requested on this device. Check your browser’s
            downloads for file locations and transfer status.
          </p>
          {downloads.map((i) => (
            <div className="setting" key={i.Id}>
              <a href={"#" + itemPath(i)}>{i.Name}</a>
              <button onClick={() => download(i)}>
                <Download />
                Download again
              </button>
            </div>
          ))}
        </>
      ) : (
        <div className="options">
          <h2>
            <Avatar />
            {user.Name}
          </h2>
          <p>{localStorage.server}</p>
          {route === "settings" ? (
            <>
              {check("rotate", "Rotate featured movies")}
              {check("autoplay", "Play next episode automatically")}
              {check("subs", "Use server subtitle defaults")}
              <label className="setting">
                Streaming bitrate
                <select
                  value={prefs.rate}
                  onChange={(e) =>
                    update({ ...prefs, rate: Number(e.target.value) })
                  }
                >
                  {[0, 2, 4, 8, 12, 20, 40, 80].map((n) => (
                    <option key={n} value={n}>
                      {n ? n + " Mbps" : "Original preferred"}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <button onClick={() => go("history")}>
                <History />
                Watch history
              </button>
              <button onClick={() => go("settings")}>
                <Settings />
                Settings
              </button>
            </>
          )}
          <button onClick={logout}>
            <LogOut />
            Sign out to switch profiles
          </button>
        </div>
      )}
    </div>
  );
}
function Shell({ user, logout }) {
  const key = localStorage.server + ":" + user.Id;
  const [path, routeTo] = useState(location.hash.slice(1) || "home"),
    [playing, setPlaying] = useState(null),
    [refresh, bump] = useState(0),
    [changes, merge] = useState({}),
    [notice, tell] = useState(""),
    [prefs, save] = useState(() =>
      load(key, { rotate: true, autoplay: true, subs: true, rate: 0 }),
    ),
    [downloads, remember] = useState(() => load(key + "-downloads", []));
  const pending = useRef(new Set());
  const [route, rawId] = path.split("/");
  const id = /^[a-zA-Z0-9_-]+$/.test(rawId || "") ? rawId : undefined;
  useEffect(() => {
    function change() {
      history.replaceState({ aether: true }, "");
      routeTo(location.hash.slice(1) || "home");
      setPlaying(null);
      scrollTo(0, 0);
    }
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => tell(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  const patch = (i) => ({
    ...i,
    UserData: { ...i.UserData, ...changes[i.Id] },
  });
  async function change(i, kind) {
    if (pending.current.has(i.Id)) return;
    pending.current.add(i.Id);
    const prop = kind === "Favorite" ? "IsFavorite" : "Played",
      value = !i.UserData?.[prop];
    try {
      await api(
        "/User" + kind + "Items/" + i.Id,
        { userId: user.Id },
        value ? "POST" : "DELETE",
      );
      merge((prev) => ({
        ...prev,
        [i.Id]: {
          ...prev[i.Id],
          [prop]: value,
          ...(kind === "Played" ? { PlaybackPositionTicks: 0 } : {}),
        },
      }));
      tell(
        kind === "Favorite"
          ? value
            ? "Added to watchlist"
            : "Removed from watchlist"
          : value
            ? "Marked watched"
            : "Marked unwatched",
      );
    } catch (e) {
      tell(e.message);
    } finally {
      pending.current.delete(i.Id);
    }
  }
  function download(i) {
    const a = document.createElement("a");
    a.href = "/jf/Items/" + i.Id + "/Download";
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
    const records = [
      { Name: title(i), Id: i.Id },
      ...downloads.filter((x) => x.Id !== i.Id),
    ].slice(0, 100);
    remember(records);
    localStorage[key + "-downloads"] = JSON.stringify(records);
    tell("Download requested");
  }
  const play = (item, restart = false) => setPlaying({ item, restart });
  function close() {
    setPlaying(null);
    merge({});
    bump((n) => n + 1);
  }
  return (
    <C.Provider
      value={{
        user,
        play,
        change,
        patch,
        prefs,
        update: (v) => {
          save(v);
          localStorage[key] = JSON.stringify(v);
        },
        download,
        downloads,
      }}
    >
      <div inert={!!playing}>
        <Sidebar route={route} logout={logout} />
        <MobileNavigation routes={nav} route={route} user={user} logout={logout} avatar={<Avatar />} />
        <main key={path + refresh}>
          {route === "item" && id ? (
            <Details id={id} />
          ) : [
              "search",
              "movies",
              "tv",
              "watchlist",
              "collections",
              "library",
              "history",
            ].includes(route) ? (
            <Browse route={route} id={id} />
          ) : ["settings", "profile", "downloads", "sources"].includes(
              route,
            ) ? (
            <Preferences route={route} logout={logout} />
          ) : (
            <Home />
          )}
        </main>
      </div>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {playing && (
        <Player
          key={playing.item.Id}
          {...playing}
          user={user}
          prefs={prefs}
          close={close}
          next={play}
        />
      )}
    </C.Provider>
  );
}
function App() {
  const [user, set] = useState(undefined),
    [message, say] = useState("");
  useEffect(() => {
    api("/Users/Me")
      .then(set)
      .catch(() => set(null));
    const expired = () => {
      set(null);
    };
    addEventListener("expired", expired);
    return () => removeEventListener("expired", expired);
  }, []);
  async function logout() {
    set(undefined);
    const done = await api("/logout", {}, "POST").catch(() => null);
    say(
      done?.revoked
        ? ""
        : "Local session ended. Could not confirm server logout.",
    );
    location.hash = "home";
    set(null);
  }
  return user === undefined ? (
    <div className="busy">
      <LoaderCircle className="spin" />
    </div>
  ) : user ? (
    <Shell user={user} logout={logout} />
  ) : (
    <Login message={message} onLogin={set} />
  );
}
export default App;
