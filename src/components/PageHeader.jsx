import React from "react";

const CATEGORIES = {
  search: "EXPLORE",
  movies: "DISCOVER",
  tv: "DISCOVER",
  collections: "LIBRARY",
  sources: "YOUR MEDIA",
  library: "LIBRARY",
  watchlist: "YOUR SPACE",
  downloads: "YOUR SPACE",
  history: "YOUR SPACE",
  settings: "PREFERENCES",
  profile: "PREFERENCES",
  dashboard: "MANAGEMENT",
  metadata: "MANAGEMENT",
  person: "CAST & CREW",
};

export function pageCategory(route) {
  return CATEGORIES[route] || "LIBRARY";
}

export default function PageHeader({ category, title, actions }) {
  return (
    <header className="page-header">
      <span className="page-header-accent" aria-hidden="true" />
      <div className="page-header-text">
        {category && <span className="page-header-category">{category}</span>}
        <h1>{title}</h1>
      </div>
      {actions}
    </header>
  );
}
