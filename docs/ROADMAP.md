# VEIL Feature Roadmap

Combined priority roadmap for **VEIL**, reconciled against the live workspace and Jellyfin's official API capabilities.

Status legend:
- **Implemented** — live in this repo
- **Partial** — basic version exists, room to expand
- **Pending** — not yet implemented

---

## Phase 1 — Playback Perfection (P0)

1. **Skip Intro / Skip Outro / Credits** *(Pending)*
   - Timed skip button inside the Player using `GET /MediaSegments/{itemId}` (Jellyfin 10.10+).
   - *Proxy:* Allowlist `GET /MediaSegments/{id}`.

2. **Trickplay Timeline Thumbnails** *(Pending)*
   - Preview thumbnails when hovering/scrubbing the seek bar.
   - *API:* `GET /Videos/{id}/Trickplay/{width}/tiles.m3u8`.
   - *Proxy:* Allowlist trickplay route under `/Videos/{id}/...`.

3. **Chapter Navigation & Thumbnails** *(Pending)*
   - Chapter markers on the timeline and chapter picker menu in the Player (`item.Chapters`).
   - *Proxy:* Already available via `/Items`.

4. **Multiple Movie/Video Versions & Editions** *(Pending)*
   - Choose between e.g. 4K HDR vs 1080p SDR or Director's Cut vs Theatrical (`item.MediaSources`).
   - *Proxy:* Already available via `/Items` and `/Items/{id}/PlaybackInfo`.

5. **Playback Statistics Overlay ("Stats for Nerds")** *(Pending)*
   - Toggleable overlay showing play method (Direct Play / Remux / Transcode), codec, bitrate, resolution, dropped frames, and buffer health.

6. **Adaptive Codec Detection & Remux Optimization** *(Partial)*
   - Expand `src/player/deviceProfile.js` beyond H.264/AAC/VP8/VP9 (e.g. HEVC/AV1/Opus/HDR/DV capability checks) to reduce unnecessary transcoding.

7. **Official Audio/Subtitle Language Defaults (`UserConfiguration`)** *(Pending)*
   - Sync `AudioLanguagePreference`, `SubtitleLanguagePreference`, `SubtitleMode`, `PlayDefaultAudioTrack`, `RememberAudioSelections`, and `RememberSubtitleSelections` via `POST /Users/Configuration`.
   - *Proxy:* Allowlist `POST /Users/Configuration`.

8. **Picture-in-Picture & Subtitle/Audio Sync Controls** *(Pending)*
   - PiP button, subtitle appearance customization, subtitle timing offset, and audio sync offset.

---

## Phase 2 — Content Discovery & Details (P1)

9. **Cast & Crew + Clickable People Pages** *(Pending)*
   - Show cast & crew cards on Details (`item.People`); clicking opens their filmography (`/Items?personIds={id}`).
   - *Proxy:* Already supported via `/Items`.

10. **Advanced Library Filters** *(Partial)*
    - Add Genre, Year/Decade, Watched/Unwatched, Official Rating, and Studio filters to Movies, TV Shows, Collections, and Search.
    - *API:* `GET /Genres`, `GET /Years`, `GET /Studios`.
    - *Proxy:* Allowlist those read routes.

11. **Trailers & Extras** *(Pending)*
    - Play local trailers and behind-the-scenes / special features on Details pages.
    - *API:* `GET /Items/{id}/LocalTrailers`, `GET /Items/{id}/SpecialFeatures`.
    - *Proxy:* Allowlist both routes.

12. **Similar Titles & Personalized Recommendations** *(Pending — Details already has More Like This)*
    - Add "Because You Watched" and genre-based recommendation rails on Home.

13. **Genre & Franchise Exploration Pages** *(Pending)*
    - Dedicated browse views for genres and studios/networks.

14. **Alphabet / A–Z Jump Bar** *(Pending)*
    - Quick letter jump on large Movies and TV Shows libraries (`nameStartsWith`).

15. **Shuffle Play, Play All & "Surprise Me" Picker** *(Pending)*
    - Quick random movie/episode launcher and Play All for collections/seasons.

16. **Upcoming & Missing Episodes** *(Pending)*
    - Surface upcoming air dates and missing episodes for TV series.

---

## Phase 3 — Personal Experience & Accounts (P2)

17. **Custom Playlists** *(Pending)*
    - Create, rename, reorder, delete, and play user playlists (`/Playlists`).
    - *Proxy:* Allowlist `/Playlists` endpoints.

18. **Dedicated Watchlist vs Favorites** *(Partial)*
    - Currently Watchlist maps to Jellyfin Favorites; optionally allow separating loved items from "watch later" (via playlist/tag/custom pref).

19. **Persistent Sessions Across Server Restarts** *(Pending)*
    - Currently sessions live only in Node process memory (`sessions = new Map()`). Persist securely (encrypted or OS-keyed store) so users don't get logged out on server restart.

20. **Quick Profile Switching & Quick Connect Login** *(Partial)*
    - Quick Connect device approval already works; add Quick Connect *sign-in* to VEIL and smoother profile switching without full sign-out.

21. **Create & Edit Collections (BoxSets)** *(Pending)*
    - Create collections and add/remove items (`/Collections`).

22. **Customizable Home Sections** *(Pending)*
    - Reorder or hide Home rails per user (stored in `DisplayPreferences`).

23. **Subtitle Search & Download** *(Pending)*
    - Search and download missing subtitles from Details/Player (`/Items/{id}/RemoteSearch/Subtitles/*`).

24. **Profile Editing & Password Change** *(Pending)*
    - Change password (`/Users/Password`) and upload profile avatar (`/Users/{id}/Images/Primary`).

25. **Personal Viewing Stats & Annual Recap** *(Pending)*
    - Watch time, top genres, most watched shows, and streaks.

---

## Phase 4 — Administration (P3)

*(Always enforce Jellyfin admin policies server-side in `server/veil-admin.mjs`.)*

26. **Library Management & Scans** *(Pending)*
    - Trigger library scans (`POST /Library/Refresh`), refresh item metadata (`POST /Items/{id}/Refresh`), and add/edit libraries.

27. **Metadata Identification & Artwork Picker** *(Pending)*
    - Identify mismatched movies/shows and browse/apply alternate posters, backdrops, and logos (`/Items/{id}/RemoteImages`).

28. **Subtitle Management & Missing Subtitles** *(Pending)*
    - Admin bulk/item subtitle management and downloading missing subtitles.

29. **User Management & Permissions** *(Pending)*
    - Create/delete users, edit permissions, parental controls, and library access restrictions.

30. **Real-Time Dashboard, Session Control & Logs** *(Partial)*
    - Stop/message active sessions, trigger scheduled tasks (`POST /ScheduledTasks/Running/{id}`), view server & FFmpeg logs, and live session updates.

31. **Device Management, Activity Logs & Transcoding Config** *(Pending)*
    - View devices, activity logs, and transcoding/plugin settings.

32. **Media File Deletion** *(Pending — Low Priority)*
    - Delete media items with strict confirmation and admin checks.

---

## Phase 5 — Connected Experience (P3)

33. **Real-Time WebSocket Notifications** *(Pending)*
    - Proxy Jellyfin WebSockets for live dashboard updates, session changes, and SyncPlay.

34. **SyncPlay (Watch Parties)** *(Pending)*
    - Create/join rooms with synchronized play, pause, seek, and participant list (`/SyncPlay/*`).

35. **Remote Control & Chromecast** *(Pending)*
    - Control or cast playback to other Jellyfin clients (`/Sessions/{id}/Playing`).

36. **Multiple Saved Servers & Switching** *(Pending)*
    - Save multiple Jellyfin server URLs and switch seamlessly.

---

## Phase 6 — Platform Expansion & Extras (P4)

37. **Installable PWA & Offline Library** *(Pending)*
    - Download queue/progress tracking, quality selection, offline playback, and watch-progress sync (currently browser-managed original file download history only).

38. **Plugin Integrations** *(Pending)*
    - OpenSubtitles, Playback Reporting, Trakt, AniList/MyAnimeList, Seerr/Jellyseerr, Themerr, Shokofin, WhisperSubs.

39. **VEIL-Distinctive Features** *(Pending)*
    - Netflix-style trailer preview on hover, smart filter-based collections, anime filler episode indicators, automatic artwork-based accent themes, desktop app (Tauri), and Android TV UI optimization.

40. **Additional Media Types (Out of Current Core Scope)** *(Pending)*
    - Music & audiobooks (albums/artists/playlists/mini-player/lyrics), Live TV & DVR/EPG, e-books/comics/manga, and photo galleries.

---

## Already Implemented in Live Workspace

- Sign-in / logout with HttpOnly cookie session proxy
- Home hero carousel, Continue Watching, Next Up, Latest rails, and Libraries (with ambient bg showing while hero backdrop loads)
- Browse pages (Movies, TV Shows, Collections, Watchlist, History, Library Sources) with sorting & pagination
- Search with media-type filter chips + icons, filterable recent-searches dropdown, and search-opened **Recently opened** card grid (no autofocus on open)
- Details pages with `<br>` overview formatting, **Read more** toggle (no underline), top-right desktop logo (hidden on mobile), Watchlist/Watched/Download actions, and pre-playback **Audio / Subtitles / Bitrate** pickers
- HTML5 + HLS.js player with gestures, audio/subtitles/bitrate/speed/fit controls, next-episode autoplay, and preference sync back to profile/storage
- User preferences synced with Jellyfin `DisplayPreferences` (`client=veil`) and `localStorage` fallback
- Account menu with Quick Connect device approval, Dashboard snapshot, and basic Metadata Manager
- Ambient charcoal/indigo background (`AmbientBackground`) with curved purple light strips for desktop and mobile, translucent sidebar, and animated blurry purple poster loading blobs

> **Security note:** Never remove the proxy allowlist in `server/server.mjs` — extend it explicitly as each feature is implemented, and gate admin routes strictly in `server/veil-admin.mjs`.
