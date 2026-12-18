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
} from "lucide-react";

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

export { nav, go, itemPath };
