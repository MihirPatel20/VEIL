# VEIL Feature Roadmap

Accurate end-to-end audit of **VEIL** on branch `antigravity`, checked against the live source code and Jellyfin's official API capabilities.

Status legend:
- **Implemented** — wired end-to-end (server proxy + UI + edge cases verified in source & build)
- **Partial** — working core exists; specific gaps noted
- **Pending** — not yet implemented

---

## Phase 1 — Playback Perfection (P0) — COMPLETE

1. **Skip Intro / Skip Outro / Recap / Preview / Ad** *(Implemented)*
   - `GET /MediaSegments/{id}` allowlisted in `server/server.mjs`; timed skip pill in `Player.jsx` plus optional **Auto-skip intros** toggle in Settings.
   - *Requires Jellyfin 10.10+ (or compatible MediaSegments provider).*

2. **Trickplay Timeline Thumbnails** *(Implemented)*
   - Reads `item.Trickplay` sprites (requested in `Details.jsx`) and displays floating hover thumbnail + timestamp + chapter name above the seek bar via `/jf/Videos/{id}/Trickplay/{width}/{tile}.jpg`. Falls back cleanly to timestamp + chapter name when Trickplay is unavailable.

3. **Chapter Navigation, Timeline Markers & Thumbnails** *(Implemented)*
   - Chapters menu with thumbnail previews (`/Items/{id}/Images/Chapter/{idx}`, allowlisted in `server/server.mjs`) and visual chapter markers on the seek bar.

4. **Multiple Movie/Video Versions & Editions** *(Implemented)*
   - Version picker both on `Details.jsx` and inside `Player.jsx` when `MediaSources.length > 1`; resets audio/sub selections when switching versions and passes `MediaSourceId` to `PlaybackInfo`.

5. **Playback Statistics Overlay ("Stats for Nerds")** *(Implemented)*
   - Live 1s-refreshed overlay in `Player.jsx` showing play method, container, video codec + resolution + HDR range + FPS, display HDR capability, audio codec, bitrate, buffer ahead, and dropped frames.

6. **Adaptive Codec Detection & HDR/Dolby Vision Probing** *(Implemented)*
   - Probes `probably` support for H.264, HEVC (8/10-bit), AV1, Opus, FLAC, AC3, EAC3, HDR (`dynamic-range: high`), and Dolby Vision (`dvh1`/`dvhe`) in `deviceProfile.js` with `VideoRangeType` codec profiles.
   - Honors `AudioLanguagePreference` and locks non-first audio tracks via HLS (`force: true`) so HTML5 DirectPlay never falls back to track 0.

7. **Official Audio/Subtitle Language Defaults (`UserConfiguration`)** *(Implemented)*
   - `POST /Users/Configuration` allowlisted; `Preferences.jsx` syncs `AudioLanguagePreference`, `SubtitleLanguagePreference`, `SubtitleMode`, `PlayDefaultAudioTrack`, `RememberAudioSelections`, and `RememberSubtitleSelections` against live `/Users/Me` with rollback on error.

8. **Picture-in-Picture & Subtitle Appearance / Timing / Audio Sync** *(Implemented)*
   - PiP button (with clean exit on unmount).
   - Persistent subtitle appearance (**Size S/M/L/XL**, **Color White/Yellow/Cyan**, **Background None/Dim/Solid**) via CSS `::cue`.
   - Live `WeakMap`-backed **Subtitle timing offset** (`-5.0s` to `+5.0s`, `0.25s` steps) with zero drift.
   - Lazy Web Audio `DelayNode` **Audio delay offset** (`0ms` to `+2000ms`, `50ms` steps) attached only when `> 0ms`.

---

## Phase 2 — Content Discovery & Details (P1)

9. **Cast & Crew + Clickable People Pages** *(Implemented)*
   - `Details.jsx` requests `People` explicitly and renders Cast & Crew linking to `#person/{id}` in `Browse.jsx`.

10. **Advanced Library Filters** *(Partial — Studio & Search filters pending)*
    - Genre, Year (scoped to `parentId` and `CollectionType` on library routes), Official Rating (`G`–`TV-MA`), and Watched/Unwatched filters implemented in `Browse.jsx`.
    - *Remaining:* Studio filter and exposing these filters on Search.

11. **Trailers & Extras** *(Implemented)*
    - `GET /Items/{id}/LocalTrailers` and `/SpecialFeatures` allowlisted and rendered as playable chips on `Details.jsx` (handles array or `{ Items }` responses).

12. **Similar Titles & Personalized Recommendations** *(Implemented)*
    - "More Like This" on Details and toggleable "Because You Watched" rail on Home.

13. **Genre & Studio / Franchise Exploration Pages** *(Pending)*
    - Dedicated browse views for genres, studios/networks (e.g. A24, Studio Ghibli, HBO), and franchises.

14. **Alphabet / A–Z Jump Bar** *(Implemented)*
    - Quick letter jump on Movies, TV Shows, and Library routes (`nameStartsWith`).

15. **Shuffle Play / "Surprise Me" Picker** *(Partial — Play All pending)*
    - "Surprise Me" random launcher on Browse pages with toast feedback when no titles match.
    - *Remaining:* sequential Play All queue for collections and seasons.

16. **Upcoming & Missing Episodes** *(Pending)*
    - Surface upcoming air dates and missing episodes for TV series.

---

## Phase 3 — Personal Experience & Accounts (P2)

17. **Custom Playlists** *(Pending)*
    - Create, rename, reorder, delete, and play user playlists (`/Playlists`).

18. **Dedicated Watchlist vs Favorites** *(Partial)*
    - Currently Watchlist maps to Jellyfin Favorites.

19. **Persistent Sessions Across Server Restarts** *(Pending)*
    - Sessions currently live in Node process memory (`sessions = new Map()`).

20. **Quick Profile Switching & Quick Connect Login** *(Partial)*
    - Quick Connect *device approval* is implemented; Quick Connect *sign-in* and fast profile switching without sign-out are pending.

21. **Create & Edit Collections (BoxSets)** *(Pending)*
    - Create collections and add/remove items (`/Collections`).

22. **Customizable Home Sections** *(Partial — drag/reorder pending)*
    - Show/hide toggles for Continue Watching, Recently Added, Next Up, Because You Watched, and Libraries implemented (skipping network fetches for hidden rails) and synced via `DisplayPreferences` with race-safe `dirtyKeysRef`.
    - *Remaining:* reordering Home rails.

23. **Subtitle Search & Download** *(Pending)*
    - Search and download missing subtitles from Details/Player (`/Items/{id}/RemoteSearch/Subtitles/*`).

24. **Profile Editing & Password Change** *(Pending)*
    - Change password (`/Users/Password`) and upload profile avatar (`/Users/{id}/Images/Primary`).

25. **Personal Viewing Stats & Annual Recap** *(Pending)*
    - Watch time, top genres, most watched shows, and streaks.

---

## Phase 4 — Administration (P3)

*(All admin endpoints enforce `IsAdministrator` policy and `account === me.Id` in `server/veil-admin.mjs`.)*

26. **Library Scans & Item Refresh** *(Partial — Add/Edit libraries pending)*
    - **Scan Libraries** (`POST /jf/veil/scan`) in Dashboard and **Refresh metadata** (`POST /jf/veil/refresh-item`) in Metadata Editor are wired end-to-end with pending guards.
    - *Remaining:* add, edit, and configure media libraries.

27. **Metadata Identification & Artwork Picker** *(Pending)*
    - Identify mismatched movies/shows and browse/apply alternate posters, backdrops, and logos (`/Items/{id}/RemoteImages`).

28. **Subtitle Management & Missing Subtitles** *(Pending)*
    - Admin bulk/item subtitle management and downloading missing subtitles.

29. **User Management & Permissions** *(Pending)*
    - Create/delete users, edit permissions, parental controls, and library access restrictions.

30. **Real-Time Dashboard, Session Control & Logs** *(Partial — live updates, stop/message, logs pending)*
    - Dashboard snapshot and scheduled task **Run** buttons (accepting 32-hex and dashed UUID task IDs) with busy guard and timer cleanup are implemented.
    - *Remaining:* stop/message active sessions, server & FFmpeg logs, and live WebSocket updates.

31. **Device Management, Activity Logs & Transcoding Config** *(Pending)*
    - View devices, activity logs, and transcoding/plugin settings.

32. **Media File Deletion** *(Pending — Low Priority)*
    - Delete media items with strict confirmation and admin checks.

---

## Phase 5 — Connected Experience (P3)

33. **Real-Time WebSocket Notifications** *(Pending)*
34. **SyncPlay (Watch Parties)** *(Pending)*
35. **Remote Control & Chromecast** *(Pending)*
36. **Multiple Saved Servers & Switching** *(Pending)*

---

## Phase 6 — Platform Expansion & Extras (P4)

37. **Installable PWA & Offline Library** *(Pending)*
38. **Plugin Integrations** *(Pending)* — OpenSubtitles, Playback Reporting, Trakt, AniList/MyAnimeList, Seerr/Jellyseerr, Themerr, Shokofin, WhisperSubs
39. **VEIL-Distinctive Features** *(Pending)* — hover trailer previews, smart collections, anime filler indicators, artwork-based themes, Tauri desktop app, Android TV optimizations
40. **Additional Media Types (Out of Core Scope)** *(Pending)* — Music & audiobooks, Live TV & DVR/EPG, e-books/comics/manga, photo galleries

> **Security note:** Never remove the proxy allowlist in `server/server.mjs` — extend it explicitly as each feature is implemented, and gate admin routes strictly in `server/veil-admin.mjs`.
