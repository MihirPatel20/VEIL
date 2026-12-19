# VEIL | Jellyfin client software requirements specification

**Revision 1.0 · 19 December 2026 · baseline antigravity d855619 · target Windows, desktop browsers, touch and remote input**

## 1. Product boundary and release criteria

A person signs in to an existing Jellyfin server, finds something accessible to that profile, starts or resumes it on the intended device, and can verify progress after reopening it. A curator can organize media without accidentally deleting files. An administrator can see the effect of an operation and its failure reason. Preserve VEIL's React shell, deep links, gesture controls, compact phone navigation, artwork and purple theme. Jellyfin owns identity, visibility, files, watch state and shared lists. Never create a second authoritative media database.

This document is a target specification. A row describes required behavior, not proof of delivery. See the accompanying verification record for the tested subset. Baseline observations come from the real checkout, not the older pasted audit. Reference interfaces are the installed Jellyfin 12.4.0 controller XML and Web SDK. A local installation does not establish the version or enabled features of a remote server. Probe capabilities per connection. Test supported 10.11 and 12.x servers separately. Default Web includes features gated by role, hardware, enabled libraries and plugins. Keep visibly labelled links to the connected server's own Web client for workflows still unavailable in VEIL. A handoff may require another login and never counts as native parity.

### Release gates

1. Every visible action has a keyboard path, loading state, empty result, recoverable error and confirmed outcome. Never display fabricated data or successful writes based on a click.
2. Each vertical slice includes entry point, state ownership, proxy method, server response handling, invalidation and an automated acceptance case. A successful build or a route in a regular expression is insufficient.
3. Test a normal profile, an administrator and a restricted profile. Run in a disposable library before destructive tests. Never run a scan, stop a session, change security settings or edit real metadata as a side effect of testing.
4. Distinguish unavailable, forbidden, empty and offline. Preserve functioning parts of a page when a secondary panel fails. Show Retry for reads. Reconcile state before retrying a write whose response was lost.
5. Validate 360, 390, 768, 1366 and 1920 px layouts, keyboard-only use and reduced motion. Keep Home, detail backdrops and full-screen playback free of extra overlays. Avoid horizontal page scrolling. Restore focus after closing dialogs.

## 2. Architecture and data contracts

`App → Shell → route/page → session actions → services/api.js → loopback server → Jellyfin`. Keep a single owner of current playback and queue in Shell. The video element and streaming resources belong to one Player instance per queue entry. Use server+user scope for preferences, search history, favorites and downloads. Request IDs or AbortController must prevent an old response from replacing a new route. Retain server base paths. Keep the reverse proxy deny-by-default and bind to loopback. A mobile-size viewport is separate from deploying a LAN-accessible service.

| Layer | Responsibility and failure boundary |
|---|---|
| App, Login | Resolve session, render signed-out state on 401, clear profile state on logout. Validate server URL with URL parser. Never send passwords to an inferred host. |
| Shell and session | Mount providers once. Keep commands distinct from UI state. Serialize preference writes, preserve unrelated keys, report unsynced local changes and reconcile before retry. |
| Browse, Details, Home | Compose queries from one immutable scope. Include user, library, type, filters, sort, page in dependencies. Debounce text only. Obtain expensive detail fields at playback launch, not for every poster. |
| Player | Resolve version and streams, negotiate, buffer, play, report, release. Milliseconds for Trickplay, seconds for HTMLMediaElement, 10,000,000 ticks per second for Jellyfin. |
| server/server.mjs | Validate Host, Origin, X-Veil for writes, session and bounded input. Reject arbitrary proxy URLs, redirects and unsupported verbs. Use server-held Authorization and HttpOnly SameSite cookies. Strip tokens from playlists and browser-visible responses. |
| server/veil-admin.mjs | Reload Users/Me for privileged requests, require matching account on mutations, verify policy, project only needed response fields. Never trust an admin flag from React. |
| Tests | Use isolated port and temporary video. Capture upstream method/path/query and payload, redact keys. Prove request and durable readback separately. |

### Common implementation patterns

```js
// Stop stale reads when rapidly moving between profiles, filters or details.
const [page, pending] = useData(
  signal => list(user.Id, { ...scope, startIndex, limit: 42 }, signal),
  [user.Id, scope, startIndex],
);
// Create a private list. Server must derive UserId from the signed-in session.
const result = await api("/Playlists", {}, "POST", {
  Name: name.trim(), Ids: [item.Id], UserId: user.Id, IsPublic: false
});
if (!result?.Id) throw Error("Playlist creation could not be confirmed");
```

Writes to the same entity must be single-flight. Disable controls until completion, keep input on failure, then refetch affected data. For 400 show validation, 401 invalidate the local session, 403 retain session and explain missing permission, 404 refresh vanished data, 409 reopen stale editors, 429 honor Retry-After. For a network timeout after a POST check whether the change applied before asking to repeat it. Never store passwords, access tokens or Quick Connect secrets in localStorage, URLs, logs or the SRS.

## 3. Account, navigation and home

| ID and capability | Implementation flow | Acceptance case |
|---|---|---|
| A01 Password login and sign out | Normalize base URL including reverse-proxy prefix. Generate a device UUID, POST Users/AuthenticateByName on Node, rotate session cookie. On sign-out stop playback, revoke Sessions/Logout, remove local session even if upstream is down. | Failed credentials can be corrected. A stale cookie no longer reads Users/Me. |
| A02 Quick Connect sign-in | Initiate on Node. Keep Secret in a short-lived attempt bound to server and device. Return code and opaque handle. Poll Connect with Secret on Node, exchange once via Users/AuthenticateWithQuickConnect, use same cookie path as password login. Cancel and expire attempts. | Start without credentials, approve elsewhere, reach Home. Rejected, cancelled and expired attempts never log in. |
| A03 Approve another device | Signed-in user enters the code in Account. Check QuickConnect/Enabled, POST Authorize with the current account after explicit confirmation. | Invalid code leaves current session intact. Do not automatically approve a code. |
| A04 Saved servers and profile switching | Store only normalized server addresses locally. Pick server explicitly, show public users if enabled, reauthenticate for protected profiles. Keep remembered sessions in an opt-in OS-protected vault, separate by server and user. Rotate cookie, discard pending reads and reset queue. | Two servers with matching item IDs have isolated preferences. Revocation survives restart. |
| A05 Profile, password and avatar | Refresh Users/Me, submit current/new password only through the server password action. Validate image MIME, dimensions and size before UserImage upload. Refresh image tag after success. Respect managed authentication and password reset policy. | Failed change leaves user signed in. Updated image appears in sidebar and drawer. |
| A06 Language and accessibility | Populate audio, subtitle and interface languages from localization cultures. Merge known fields into latest user Configuration. Respect default audio, forced-only, smart, always and none. Provide contrast, reduced motion, subtitle style and keyboard settings. | Settings survive reload. Changing UI language does not change audio selection. |
| A07 Home | Resolve UserViews, Resume, Latest, NextUp, featured and related rows independently. Render available data, ignore missing art, allow show/hide and reorder with touch and keyboard. Save an ordered list of stable row IDs in DisplayPreferences CustomPrefs under client veil. | Hide one row, move another twice, reload. Unknown and duplicate IDs are discarded. Empty libraries still expose Sources. |
| A08 History and recap | Query played items by DatePlayed descending. Show current resume position separately. Build annual statistics only from dated events with real duration, deduplicate sessions and split at local year boundary. Never equate runtime with watched time. | Rewatch counts separately when event records exist. Without an event provider show last-played history only. |
| A09 Navigation | Preserve four primary phone links plus More and keyboard focus rings. Expose secondary tools in More and desktop navigation. Back closes settings, then player, then returns to previous hash. | Escape from a dialog does not navigate away. A deep link reload keeps the active user scope. |

## 4. Search, details and personal organization

| ID and capability | Implementation flow | Acceptance case |
|---|---|---|
| B01 Search | Debounce 300 ms. Combine term, media kind, person, genre, year, studio ID, rating, watched flag and letter. Scope /Genres, /Years, /Studios or /Items/Filters2 by user and library. Clear resets all facets. | Two fast queries show only the second. An empty query with filters still returns matches. |
| B02 Browse | Use /Items for movies, shows, folders and collections. Support alphabetical jump, sort direction, paged grid, list and poster preferences. Select random from the same filter scope. | Clearing a filter on page 3 returns to page 1. Surprise Me does not leave the active library. |
| B03 People, genres and studios | Resolve people by ID and filter titles by personIds. Use server genre/studio IDs, link to scoped grid and expose actor role/biography if provided. Franchise view uses BoxSet membership, never title similarity alone. | Two actors with identical names open separate filmographies. Back preserves library scope. |
| B04 Movie and series details | Get item with People, MediaSources, Chapters and Trickplay. Show metadata, art, versions, ratings, links, overview, cast, genres and playback options. Render local trailers and SpecialFeatures independently. Open validated HTTPS remote trailer links with user consent. | A missing trailer does not suppress extras or Play. Missing artwork falls back to title. |
| B05 Episodes | Resolve NextUp with resumable enabled, then first available episode. Fetch seasons and episodes by series ID. Separate virtual or missing rows. Use Shows/Upcoming under the user's time zone. | A future episode displays its date without Play. Special episodes retain season zero. |
| B06 Recommendations | Use /Similar on detail and a resume seed on Home, or Movies/Recommendations when supported. Filter inaccessible and duplicate items. Explain the seed in the heading. | No seed hides the row without errors. Do not call a generic similarity list personal viewing analytics. |
| B07 Favorites and Watchlist | Preserve existing Jellyfin favorites and mark-played operations. Offer an independent watch-later list for videos via a private playlist or scoped IDs. Never migrate or clear favorites without consent. | Adding to later and removing from favorites leaves the later entry playable. Mark unwatched clears resume immediately and on reload. |
| B08 Playlists | Discover Playlist items. Create private list, add IDs, GET Playlists/{id}/Items, reorder by PlaylistItemId and zero-based destination, remove with entryIds. Edit name and sharing through the versioned update DTO preserving collaborators. For deletion verify container type and explicit confirmation. | Add the same item twice, move one occurrence, remove the other and reload. Never issue a media-file delete when removing an entry. |
| B09 Collections | Read BoxSet children without flattening nested collections. Create via POST Collections with name and ids. Add or detach via Collections/{id}/Items. Re-fetch members. Check collection-management permission and server response. | Adding the same film twice does not invent duplicate cards. Removing membership leaves original media intact. |
| B10 Queues | Play All snapshots playable entries in display order, excluding virtual items. Shuffle a copy with Fisher-Yates. Give duplicates separate queue positions. An explicit queue takes precedence over automatic Next Up. Stop clears it. | End of last entry closes. Pressing Next and receiving ended together advances once. Repeated IDs restart cleanly. |
| B11 Smart lists | Persist query definition and sort per profile. Re-run against Jellyfin on open. Separate live results from an explicit export to a static playlist. | A newly added matching title appears without editing the query. |

```js
// IDs address media, entry IDs address occurrences within a playlist.
const route = "/Playlists/" + playlistId + "/Items";
await api(route + "/" + entry.PlaylistItemId + "/Move/" + newIndex, {}, "POST");
await api(route, { entryIds: entry.PlaylistItemId }, "DELETE");
const refreshed = await api(route, { userId: user.Id });
```

## 5. Playback contract

The user can start from the hero, an episode, extra, queue or detail page. Every entry point must resolve the same full item before opening the player, while preserving the latest local watched state. For a failed optional metadata read allow playback from the known ID. Recheck version and stream IDs every time. Start, progress and stopped events share PlaySessionId. A progress timeout must never cause a player restart.

| ID and capability | Implementation flow | Acceptance case |
|---|---|---|
| P01 Negotiation | Probe HTML media support and MediaCapabilities for actual container/profile/level/bit depth. Send DeviceProfile to PlaybackInfo. Prefer supported direct play, then remux or audio conversion, then bounded HLS transcode. Use server-selected URLs through validated proxy paths. | Test MP4, incompatible container, secondary audio and a transcode-denied profile. One fallback only, no pause/play loop. |
| P02 Versions | Validate current MediaSourceId against item sources. On version change remove old audio/sub indexes, keep time clamped to new duration, renegotiate with selected ID. Preserve all source choices even when PlaybackInfo returns one. | Choose version 2, return to 1 and verify the actual upstream mediaSourceId. |
| P03 Audio | Explicit choice wins over remembered choice, server default and language fallback. Honor RememberAudioSelections and PlayDefaultAudioTrack. If browser cannot select a non-first track request server audio selection, allowing video stream copy. | Verify by distinct test tones and server session. Disabled memory still permits a deliberate current selection. |
| P04 Subtitles | Off is -1. Honor None and OnlyForced before language fallback. Prefer server-selected smart defaults. Convert supported text to WebVTT. Request server burn-in for image subtitles. For ASS fidelity use a separately tested worker and fonts when supported. | Switch from timed text to off and back. No stale tracks. In forced mode ordinary language matches remain hidden. |
| P05 Timing and appearance | Apply cue color, size and contrast. Compute each offset from immutable cue times. Use a single audio graph per element and a bounded delay node. Disable controls where browser capabilities are missing. | Changing offset twice and resetting restores original cues. PiP exit does not leave an audio graph running. |
| P06 Progress and resume | Convert seconds to ticks, clamp to duration, report start on first playing, periodic progress and pause/seek, one stopped event per session. On unmount destroy HLS, cancel waits, stop active encoding with the device and session IDs. | Resume after seek then close. Closing before metadata arrives does not leave a second session. |
| P07 Transport | Support play, pause, restart, ±10s, scrub, volume, mute, speed, aspect fit, fullscreen, PiP, swipe, hold boost, lock and keyboard. Suppress repeated toggle keys. Keep menus reachable on touch. | One held K pauses once. Screen lock prevents accidental seeks. Escape closes innermost control. |
| P08 Segments | GET MediaSegments/{id}. Validate bounds and types. Show Skip Intro, Outro, Recap, Ad or Preview during the interval. Auto-skip only opted-in intros once per playback. | Seek back into an intro without triggering a loop. No segment data means no skip button. |
| P09 Chapters and Trickplay | Read Chapters and Trickplay from the exact media source. Show chapter markers and indexed Chapter images. Map scrub seconds to sprite tile and cell using interval in milliseconds. Use only known source or legacy width map, suppress wrong-edition previews. | Check first cell, tile boundary and last cell. A missing tile falls back to timestamp. |
| P10 Diagnostics | Show source and actual method separately, bitrate, video size, frame drops, buffer, HDR and device support. Prefer measured videoWidth/Height and server transcode reasons. Avoid asserting Dolby Vision output from a title tag. | Compare overlay against a known 4K-to-720p transcode. Close overlay to release timer. |
| P11 Continuation | For normal series, query episodes starting at current ID and check the first match. Respect autoplay. For explicit Play All, advance on ended even if normal autoplay is off. Offer next/previous, reorder and clear. | Cancelling the last episode returns to the originating page. No jump to a different season outside an explicit list. |
| P12 Subtitle providers | Search /Items/{id}/RemoteSearch/Subtitles/{language} with three-letter code. Present provider and release. Confirm download via POST using encoded provider ID. Refresh streams after completion. Gate edits by policy. | No plugin configured gives an honest empty state. Forbidden write does not add a phantom track. |

```js
function spriteAt(seconds, meta) {
  const { Interval, TileWidth, TileHeight, ThumbnailCount } = meta;
  if (![Interval, TileWidth, TileHeight, ThumbnailCount].every(x => x > 0)) return null;
  const n = Math.min(ThumbnailCount - 1, Math.max(0, Math.floor(seconds * 1000 / Interval)));
  return { tile: Math.floor(n / (TileWidth * TileHeight)),
    column: n % TileWidth, row: Math.floor(n / TileWidth) % TileHeight };
}
// End-of-playback guard must be set before awaiting any network I/O.
if (leaving.current) return;
leaving.current = true;
await Promise.race([finish.current(), new Promise(resolve => setTimeout(resolve, 1800))]);
```

## 6. More library types, Live TV and downloads

| ID | Flow and boundary | Acceptance case |
|---|---|---|
| M01 Music | Open music source, page artists, albums, songs and genres by ID. Resolve album tracks in disc and track order. Use Audio/{id}/stream with direct support or a server-produced audio stream. Keep mini player in Shell and send session events. Load synced lyrics on demand. | Next track changes artwork and lyrics. Navigation retains playback. Video start pauses audio. |
| M02 Audiobooks | Group by book and track, show chapters, persist position using session events and offer speed and sleep timer. Support long files with range requests. | Reopen near a chapter boundary without skipping to the next book. |
| M03 Photos and home video | Traverse accessible folders non-recursively. Render image constrained by display resolution, previous/next, zoom and opt-in slideshow. Route home video through P01. | No full-resolution gallery prefetch. Stop slideshow on route exit. |
| M04 Books, comics and manga | Use content-type checked download/reader endpoints, sandbox HTML-based formats, cap archive expansion, preserve page, right-to-left and zoom per profile. Offer permitted original download if no reader. | A malformed archive fails safely. Active content never executes in the application origin. |
| M05 Live TV | Check Live TV policy and tuner availability. Read LiveTv/Channels, Programs with UTC time range and Recordings. Join by ChannelId. Open channel via live PlaybackInfo, retain LiveStreamId and close it when leaving. | Daylight-saving changes preserve program order. A tuner conflict offers retry and releases any partial stream. |
| M06 DVR | Read Timers and SeriesTimers. Use timer defaults for selected program, verify padding and recording target, confirm create/cancel, re-read correct list. Gate by recording permission. | Cancel a single episode without cancelling its series. Recordings open ordinary playback. |
| M07 Downloads | Enforce server download permission. Browser-managed entries are requests only. For managed transfers use range + ETag/If-Range, bounded queue and progress from received bytes. Cancel via AbortController. For season selection confirm total size and available storage. | Interrupted download verifies 206 and Content-Range before append. A changed ETag requires restart. |
| M08 Offline and PWA | Cache versioned shell only. Opt in per profile to media storage in OPFS/IndexedDB, check quota and integrity, show delete controls. Store unsynced progress with timestamps, reconcile with newer server state before updating. Require explicit choice before replacing newer progress. | Airplane mode opens completed items only. Logout locks or purges private cache. Never cache authenticated API JSON globally. |

## 7. Administration

All writes require a verified account, applicable Jellyfin policy and a small explicit command set. Administrative panels are role-gated on the server as well as in the UI. Use a disposable server for actions that affect others.

| ID | Operation and implementation | Verification |
|---|---|---|
| D01 Dashboard | Read System/Info, Sessions, Users and ScheduledTasks. Distinguish paused/playing and active sessions. Refresh while visible, cancel pending requests on exit, keep last good snapshot on transient failures. | A new session appears without reopening. No polling after close. |
| D02 Tasks and scans | POST Library/Refresh or ScheduledTasks/Running/{id}. Disable duplicates. Track state/progress and last result. Confirm before cancelling a running task. | Accepted request shows pending until status changes. Failed execution is visible. |
| D03 Metadata | Read complete current item, compare revision, apply only approved edits preserving unrelated metadata and locked fields. Use item refresh separately from save. | Concurrent change returns conflict. No silent overwrite of user fields. |
| D04 Identify and artwork | Search matching provider by type, year and external IDs. Preview candidate. Confirm application, retrieve RemoteImages by kind, select validated provider result, refresh image tags. | Wrong result can be dismissed. No untrusted browser-supplied remote fetch. |
| D05 Libraries | List Library/VirtualFolders and current options. Validate server-side paths and content type, display diff before add/update. Keep removing a library distinct from removing media storage. | Scan just the selected library where supported. Shared folders and provider priorities survive edits. |
| D06 Users | List minimal account names and policy summary. Create via Users/New. Load latest policy before changing permissions, enabled libraries, age limit, blocked tags or schedule. Protect the last admin and active account. | A restricted account cannot call these operations directly. Verify changed library visibility in a separate session. |
| D07 Sessions | Select by live session ID and client. Offer only supported commands. Confirm stop and send bounded plain-text message. Refresh state after command. | Stale session or policy change fails without targeting another device. |
| D08 Devices, activity and logs | Page Devices and System/ActivityLog/Entries. For logs select server-listed names only, confine to allowlisted files, bound tail length and redact credentials and private paths. Confirm before revoking a device. | A normal user receives 403. Tokens never reach browser logs. |
| D09 Server settings | Retrieve current named configuration for transcoding, network, libraries, branding and playback. Patch known fields only, preserve unknown settings, validate hardware and restart implications. | Preview before save. Detect loss of connectivity and never report an unverified reboot as successful. |
| D10 Plugins and keys | Show installed versions, repositories, compatible updates and restart requirements. Require explicit confirmation for install/remove or API credential changes. Reveal newly generated key once. Never persist a displayed key. | Failed update preserves prior state. A revoked key no longer authenticates. |
| D11 Destructive actions | Separate media deletion from remove-from-list. Re-read ID, type, name, account, permissions and affected versions. Require explicit title confirmation for media, users, shutdown and restart. Use dedicated endpoints only. | Cancel sends zero writes. Wrong target or stale revision fails closed. Verify with disposable records only. |

## 8. Connected playback and external extensions

| ID | Implementation | Acceptance test |
|---|---|---|
| C01 WebSocket | Node owns one authorized upstream socket per active session. Send a narrow event projection through a same-origin channel. Coalesce LibraryChanged and UserDataChanged events, reconnect with bounded jitter and resync after gaps. | Two tabs observe updates without receiving another profile's details. Sign-out disconnects subscribers. |
| C02 Remote | Register capabilities, list controllable Sessions, target supported Play, Pause, Seek, volume or message commands. Subscribe for acknowledgement. | A noncontrollable target cannot be selected. A failed transfer leaves local playback available. |
| C03 SyncPlay | List/create/join with SyncPlay actions. Measure server clock offset, receive playlist and scheduled commands, buffer then signal ready. Apply each command once at adjusted time. Suppress echo, hard-seek large drift, temporarily adjust rate for small drift. Leave group on explicit exit. | Two clients pause, seek, recover from buffering and leave. Verify at most 500 ms steady-state skew on a LAN test and no ghost participants. |
| C04 Casting | Detect sender and receiver support in a secure context, select receiver, negotiate a receiver-reachable authorized stream, verify load then transfer control. Loopback-only proxy URLs cannot be used on a TV. | Receiver rejected or unreachable leaves local playback intact. No credentials in browser history. |
| C05 Plugins | Inspect installed plugin and supported routes by version. Surface server-produced metadata, subtitles and segments through normal endpoints. Treat Web-only extensions as external. For Trakt, AniList, Shokofin, Seerr and reporting, require configured service and explicit account consent. | Disabled plugin has no broken button. Never claim a request is fulfilled until the provider reports it. |
| C06 Optional VEIL features | Hover trailer uses a muted delayed preview with reduced-motion and data-saving opt-outs. Artwork colors require contrast checks. Natural-language discovery compiles into approved filters only. TV/native builds share playback contracts but require separate packaging and input acceptance. | Dismissing hover stops audio and network. No generated filter can override the active profile. |

## 9. Sequencing and proof

1. Lock baseline and run existing regression suite. Resolve login, current profile, permission checks and transport. Verify filters and playback on the same user scope.
2. Stabilize P01–P11 across launch paths, including repeated transitions. Then attach B08–B10, user preferences and library discovery. These share the queue and should not create separate players.
3. Verify M01–M06 and D01–D11 using capability-specific fixtures. Distinguish external Web handoffs in the UI and report. Implement downloadable/offline state separately from browser request history.
4. Establish event transport before group synchronization. Test two real sessions, receiver reachability and packet loss. Treat casting, provider content, plugins and packaging as environment-dependent.
5. Run `npm.cmd run build` then `npm.cmd test` with Chrome and FFmpeg available. Check that no profile secrets enter output or screenshots. Compare changed files to original HEAD. Record unsupported features and unverified cases separately.

### Reference material

- [Jellyfin API explorer](https://api.jellyfin.org/) and the connected server's version-specific OpenAPI document under `/api-docs/openapi.json`.
- [Quick Connect](https://jellyfin.org/docs/general/server/quick-connect/) and [Media segments](https://jellyfin.org/docs/general/server/metadata/media-segments/).
- [Web client](https://github.com/jellyfin/jellyfin-web), [server controllers](https://github.com/jellyfin/jellyfin/tree/master/Jellyfin.Api/Controllers), [plugin guide](https://jellyfin.org/docs/general/server/plugins/).
- Local baseline files `docs/ROADMAP.md`, `src/app/Shell.jsx`, `src/components/Player.jsx`, `src/player/usePlaybackSession.js`, `server/server.mjs`, `server/veil-admin.mjs`, `tests/run.mjs`. Verify HTTP methods against the connected version before enabling new writes.

## 10. Implementation addendum after a Jellyfin 12.4 integration run

This section refines the original acceptance criteria where the real server behaves differently from the isolated browser fixture.

### B08 — playlist occurrence safety

The disposable instance returned identical PlaylistItemId values for two copies of the same video. A DELETE using that ID removed both occurrences. Treat the entry ID as an opaque string, even if it resembles the media ID. Keep repeated entries playable, use an index plus media ID for React keys and disable changes that cannot distinguish occurrences. Re-read membership in Node immediately before move/delete. A race remains possible between validation and mutation because these are two separate HTTP requests. Do not reconstruct the entire list as a workaround since it can lose collaborator changes.

```js
const rows = (await fresh.json()).Items || [];
if (rows.filter(x => x.PlaylistItemId === entry).length !== 1) {
  return json(res, 409, {error: "Playlist entry missing or ambiguous. Refresh the list."});
}
```

On this release only Name was needed in the playlist update body. Reload the title and entries separately. The lab retained two distinct videos after rename. Include duplicate and unique-ID variants in future regression tests.

### P08 — auto-skip and version behavior

Media segments can arrive before loadedmetadata. A zero-start intro must not be marked skipped while the media element cannot seek. Re-evaluate when loading changes. Show the original dimensions and decoded dimensions separately. When the server returns one source for an edition-specific negotiation, retain the full item-level source list for switching back. When multiple Trickplay maps exist do not use an unrelated edition's map.

### A02, A07 and D06 — server state

Keep Quick Connect secrets in the proxy attempt map. The browser receives a temporary handle and a code. The service should expire the handle even when a tab is abandoned. In the lab the approved login returned the same user ID as password login. The signed-in session is currently memory-resident. Remembering a server address does not keep a user signed in.

```js
// Serialize preference writes for rapid changes. Read latest values again on login.
writes.current = writes.current.then(() =>
  api("/DisplayPreferences/usersettings", {userId: user.Id, client: "veil"}, "POST", payload)
).catch(() => tell("Preferences saved locally. Server sync failed."));
```

Treat policy update as a read-modify-write. Compute a revision from the full policy, reject stale edits and copy approved flags only. Do not expose administrator promotion through the general permission editor. Verify readback from the server on a second request before signing off.

### Other explicitly requested extensions

| Capability | Implementation contract | Required evidence |
|---|---|---|
| Personalized history and reporting plugins | Connect a configured Playback Reporting provider via a typed server adapter. Query only current-user events for date range, normalize UTC timestamps and display partial-data banner. | Tie a sample recap to actual start and stop events, including an interrupted session. |
| Cross-service tracking | Authorize Trakt or anime provider on the server. Match using stable external IDs and episode numbering. Queue idempotent completion events, record conflicts and require confirmation before backfill. | Disconnect cancels jobs. A duplicate progress event produces one completion. |
| Seerr and requests | Explicitly configure provider and credential in server storage. Search external catalog only after opt-in. Check availability and existing requests before submission. | Request ID is visible and status is refreshed. Missing service leaves ordinary search usable. |
| Theme media, artwork and hover previews | Fetch ThemeSongs, ThemeVideos and local trailers only after capability and preference checks. Debounce hover, mute by default and release on blur. Extract accent colors only from same-origin artwork. | Rapid hover produces at most one active preview. Reduced motion prevents auto previews. |
| Intro detection and anime filler | Prefer typed segments from a configured server provider. Filler labels require a reliable series and episode mapping. Do not derive either from arbitrary timestamps. | No provider yields no badge. A mislabeled season can be overridden or ignored. |
| AI discovery and comparison | Scope candidates by server/user first. Translate intent into a validated allowlist of query attributes and display editable filters. Keep private metadata local unless explicitly opted in. Compare returned year, rating, runtime, languages and availability. | Unknown titles return an empty result. Unsupported provider claims never enter metadata. |
| Desktop and TV packaging | Package a stable client build with signed update channel and per-device credentials. Keep the proxy loopback-only on desktop. A TV uses a separately deployed authenticated service or its own scoped client. | Test remote arrows, focus recovery, subtitles, hardware decode and sleep/resume on the actual target. |
| Offline conflict handling | Maintain manifest by server, profile, media ID and edition. Record partial length, ETag, target bytes, quota, state and local progress event time. Require a complete checksum and authorization before offline access. | A profile change cannot open another user's local copy. Resume across a changed ETag restarts cleanly. |

The target includes server workflows even when current implementation only supports a read-only inventory or external handoff. Check `docs/VERIFICATION.md` in the update for the actual implementation boundary.
