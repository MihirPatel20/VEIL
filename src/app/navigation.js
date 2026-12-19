import {
  Compass,
  House,
  Search,
  Film,
  Tv,
  Layers,
  Bookmark,
  Download,
  Server,
  Settings,
} from "lucide-react";

const nav = [
  ["home", "Home", House],
  ["search", "Search", Search],
  ["movies", "Movies", Film],
  ["tv", "TV Shows", Tv],
  ["explore", "Explore", Compass],
  ["collections", "Collections", Layers],
  ["watchlist", "Watchlist", Bookmark],
  ["downloads", "Downloads", Download],
  ["sources", "Sources", Server],
  ["settings", "Settings", Settings],
];
const go = (path) => (location.hash = path);
const itemPath = (i) => (i.Type === "Playlist" ? "playlist/" : "item/") + i.Id;

export { nav, go, itemPath };
