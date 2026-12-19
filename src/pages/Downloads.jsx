import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, Download, HardDrive, LoaderCircle, Pause, Play, RefreshCw, Trash2, WifiOff, X } from "lucide-react";
import { OfflineManager } from "../services/offlineManager.js";
import { accountScope, localFile, supportsOffline } from "../services/offlineStore.js";
import { api, clock, title, T } from "../services/api.js";
import { Dropdown } from "../components/Dropdown.jsx";
import { streamLanguage, trackLanguageLabel, prepareTracks } from "../player/languagePrefs.mjs";
import { textTrack } from "../player/deviceProfile.js";
import PageHeader from "../components/PageHeader.jsx";
import { useData } from "../hooks/useData.jsx";
import "../styles/downloads.css";

const DownloadsContext = createContext(null);
export const useDownloads = () => useContext(DownloadsContext);
const qualities = [["1080", "1080p • High"], ["720", "720p • Balanced"], ["480", "480p • Smaller"], ["original", "Original file"]];
const bytes = n => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil((n || 0) / 1024)} KB`;
const qualityLabel = r => r.quality === "original" ? "Original" : r.quality + "p";

export function OfflineProvider({ user, online, children }) {
  const scope = accountScope(user);
  const manager = useMemo(() => new OfflineManager(scope, user.Id), [scope, user.Id]);
  const snapshot = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  const [request, setRequest] = useState(null), [playing, setPlaying] = useState(null), [notice, setNotice] = useState("");
  const rotation = useRef({ generation: 0, entered: false, locked: false });
  useEffect(() => { manager.setOnline(online && navigator.onLine); }, [manager, online]);
  useEffect(() => {
    const up = () => manager.setOnline(online);
    const down = () => manager.setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    const interval = setInterval(() => manager.sync(), 30000);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); clearInterval(interval); };
  }, [manager, online]);
  useEffect(() => () => manager.dispose(), [manager]);
  useEffect(() => () => {
    const state = rotation.current; state.generation++;
    if (state.locked) { try { screen.orientation.unlock(); } catch {} }
    if (state.entered && document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 4500); return () => clearTimeout(t); }, [notice]);
  const open = (item, options = {}) => {
    if (!online || user.Policy?.EnableContentDownloading === false) return setNotice("Downloads are unavailable for this account or connection.");
    if (!supportsOffline()) return setNotice("Offline downloads require an HTTPS browser with device storage support.");
    setRequest({ item, ...options });
  };
  function stopLocal() {
    const state = rotation.current; state.generation++;
    if (state.locked) { try { screen.orientation.unlock(); } catch {} state.locked = false; }
    if (state.entered && document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
    state.entered = false; setPlaying(null);
  }
  function playLocal(record) {
    setPlaying(record);
    if (!matchMedia("(pointer: coarse) and (max-width: 950px)").matches || !screen.orientation?.lock) return;
    const state = rotation.current, generation = ++state.generation;
    const enter = document.fullscreenElement ? Promise.resolve() : document.documentElement.requestFullscreen?.().then(() => { state.entered = true; });
    enter?.then(async () => {
      if (generation !== state.generation) { if (state.entered && document.fullscreenElement === document.documentElement) await document.exitFullscreen().catch(() => {}); state.entered = false; return; }
      await screen.orientation.lock("landscape");
      if (generation === state.generation) state.locked = true; else screen.orientation.unlock();
    }).catch(() => {});
  }
  return <DownloadsContext.Provider value={{ manager, ...snapshot, online, open, playLocal, notify: setNotice }}>
    {children}
    {request && <DownloadDialog key={request.item.Id} request={request} user={user} manager={manager} close={() => setRequest(null)} notify={setNotice} />}
    {playing && <OfflinePlayer key={playing.id} record={playing} manager={manager} close={stopLocal} />}
    {notice && <div className="toast" role="status">{notice}</div>}
  </DownloadsContext.Provider>;
}

function DownloadDialog({ request, user, manager, close, notify }) {
  const { item } = request;
  const series = item.Type === "Series" || item.Type === "Season";
  const ref = useRef(null);
  const [quality, setQuality] = useState("720"), [season, setSeason] = useState(null), [sourceId, setSource] = useState(""), [audio, setAudio] = useState(null), [subtitle, setSubtitle] = useState(null), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [items, pending] = useData(async signal => {
    if (!series) return [item];
    const path = `/Shows/${item.SeriesId || item.Id}/Episodes`;
    const rows = [];
    do {
      const page = await api(path, { userId: user.Id, isMissing: false, seasonId: item.Type === "Season" ? item.Id : undefined, startIndex: rows.length, limit: 200, enableTotalRecordCount: true }, "GET", undefined, signal);
      if (!Array.isArray(page?.Items)) throw new Error("Could not load episodes.");
      rows.push(...page.Items);
      if (!page.Items.length || rows.length >= (page.TotalRecordCount ?? Infinity) || page.Items.length < 200) break;
    } while (!signal.aborted);
    return rows.filter(i => !i.IsMissing && i.LocationType !== "Virtual");
  }, [item.Id, user.Id]);
  const seasons = [...new Set((items || []).map(i => String(i.ParentIndexNumber ?? 0)))];
  const selectedSeason = season ?? (seasons.includes(String(request.season)) ? String(request.season) : seasons[0] || "all");
  const selected = (items || []).filter(i => !series || selectedSeason === "all" || String(i.ParentIndexNumber ?? 0) === selectedSeason);
  const example = selected[0];
  const [detail, detailPending] = useData(signal => example ? api("/Items/" + example.Id, { userId: user.Id, fields: "MediaSources,MediaStreams" }, "GET", undefined, signal) : null, [example?.Id, user.Id]);
  const source = (quality === "original" ? null : detail?.MediaSources?.find(s => s.Id === sourceId)) || detail?.MediaSources?.[0];
  const streams = source?.MediaStreams || detail?.MediaStreams || [];
  const audios = streams.filter(s => s.Type === "Audio"), subtitles = streams.filter(s => s.Type === "Subtitle" && (quality !== "original" || textTrack(s)));
  const prefs = request.prefs || {};
  const prepared = detail && prepareTracks(detail, prefs, user.Configuration || {}, source?.Id);
  const selectedAudio = audios.find(s => s.Index === audio) || audios.find(s => s.Index === prepared?.audio) || audios.find(s => s.IsDefault) || audios[0];
  const selectedSub = subtitle === -1 ? -1 : subtitles.find(s => s.Index === subtitle)?.Index ?? subtitles.find(s => s.Index === prepared?.sub)?.Index ?? -1;
  useEffect(() => { ref.current.showModal(); return () => ref.current?.close(); }, []);
  const available = selected.filter(i => !manager.records.some(r => r.item.Id === i.Id));
  async function add() {
    setSaving(true); setError("");
    try {
      const count = await manager.enqueue(available, { quality, itemId: detail?.Id, source: source?.Id, audio: selectedAudio?.Index, subtitle: selectedSub,
        audioLanguage: selectedAudio && streamLanguage(selectedAudio), subtitleLanguage: streamLanguage(subtitles.find(s => s.Index === selectedSub)) });
      notify(count ? `${count} ${count === 1 ? "download" : "downloads"} queued` : "Already in Downloads"); close();
    } catch (e) { setError(e.message || "Could not queue downloads."); setSaving(false); }
  }
  return createPortal(<dialog ref={ref} className="ae-panel list-dialog download-dialog" onCancel={e => { e.preventDefault(); if (!saving) close(); }} onClick={e => { if (e.target === e.currentTarget && !saving) close(); }}>
    <header><h2>Download</h2><button aria-label="Close" disabled={saving} onClick={close}><X /></button></header>
    <div className="ae-body list-dialog-form">
      <strong>{title(item)}</strong>
      {!items ? pending : !selected.length ? <p>No available episodes.</p> : <>
        {series && <label className="list-dialog-field"><span>Episodes</span><Dropdown aria-label="Season" value={selectedSeason} onChange={e => { setSeason(e.target.value); setSource(""); setAudio(null); setSubtitle(null); }}><option value="all">All episodes</option>{seasons.map(s => <option key={s} value={s}>{s === "0" ? "Specials" : `Season ${s}`}</option>)}</Dropdown></label>}
        <label className="list-dialog-field"><span>Quality</span><Dropdown aria-label="Download quality" value={quality} onChange={e => setQuality(e.target.value)}>{qualities.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Dropdown></label>
        {!detail ? detailPending : quality === "original" ? <>
          <small>The original file retains its embedded tracks. Some formats may not play in your browser; choose a compatible quality for a selected audio track or image-based subtitles.</small>
          {subtitles.length > 0 && <label className="list-dialog-field"><span>Offline text subtitles</span><Dropdown aria-label="Offline text subtitles" value={selectedSub} onChange={e => setSubtitle(Number(e.target.value))}><option value={-1}>Off</option>{subtitles.map(s => <option key={s.Index} value={s.Index}>{trackLanguageLabel(s)}{s.Title ? ` · ${s.Title}` : ""}</option>)}</Dropdown></label>}
        </> : <>
          {!series && detail.MediaSources?.length > 1 && <label className="list-dialog-field"><span>Video version</span><Dropdown aria-label="Video version" value={source?.Id} onChange={e => { setSource(e.target.value); setAudio(null); setSubtitle(null); }}>{detail.MediaSources.map(s => <option key={s.Id} value={s.Id}>{s.Name || s.Container}</option>)}</Dropdown></label>}
          {audios.length > 0 && <label className="list-dialog-field"><span>Audio</span><Dropdown aria-label="Audio track" value={selectedAudio?.Index} onChange={e => setAudio(Number(e.target.value))}>{audios.map(s => <option key={s.Index} value={s.Index}>{trackLanguageLabel(s)} · {s.Codec?.toUpperCase() || "Audio"}{s.Title ? ` · ${s.Title}` : ""}</option>)}</Dropdown></label>}
          <label className="list-dialog-field"><span>Subtitles (burned into video)</span><Dropdown aria-label="Subtitles" value={selectedSub} onChange={e => setSubtitle(Number(e.target.value))}><option value={-1}>Off</option>{subtitles.map(s => <option key={s.Index} value={s.Index}>{trackLanguageLabel(s)}{s.IsForced ? " · Forced" : ""}{s.Title ? ` · ${s.Title}` : ""}</option>)}</Dropdown></label>
          {series && <small>Audio and subtitle languages are matched on each episode. If unavailable, audio uses its default and subtitles stay off.</small>}
        </>}
        {series && <small>{available.length} episodes to download{selected.length !== available.length ? ` · ${selected.length - available.length} already in Downloads` : ""}</small>}
        {error && <p className="list-dialog-error" role="alert">{error}</p>}
        <button className="download-primary" disabled={saving || !available.length || !detail} onClick={add}><Download size={18} />{saving ? "Queuing..." : available.length ? `Download${series ? ` ${available.length}` : ""}` : "Already in Downloads"}</button>
      </>}
    </div>
  </dialog>, document.body);
}

function DownloadArtwork({ record }) {
  const [url, setUrl] = useState("");
  useEffect(() => { if (!record.poster) return; const src = URL.createObjectURL(record.poster); setUrl(src); return () => URL.revokeObjectURL(src); }, [record.poster]);
  return <div className="download-artwork">{url ? <img src={url} alt="" /> : <Download aria-hidden="true" />}</div>;
}

export function DownloadsPage({ offline = false, reconnect }) {
  const { manager, records, loading, error, online, playLocal, notify } = useDownloads();
  const [filter, setFilter] = useState("all");
  const [estimate, setEstimate] = useState(null);
  useEffect(() => { navigator.storage?.estimate?.().then(setEstimate).catch(() => {}); }, [records.length]);
  const used = records.reduce((n, r) => n + (r.bytes || 0), 0);
  const shown = records.filter(r => filter === "all" || (filter === "ready" ? r.status === "complete" : r.status !== "complete"));
  const action = async fn => { try { await fn(); } catch (e) { notify(e.message || "Download action failed."); } };
  return <div className={offline ? "page offline-downloads" : "downloads-page"}>
    {offline && <><PageHeader title="Downloads" category="Offline" /><div className="offline-banner"><WifiOff size={18} /> You can watch saved videos without Jellyfin.<button onClick={reconnect}><RefreshCw size={16} /> Reconnect</button></div></>}
    <div className="download-storage"><HardDrive size={21} /><div><strong>{bytes(used)}</strong><small>Downloaded storage{estimate?.quota ? ` · ${bytes(Math.max(0, estimate.quota - (estimate.usage || 0)))} browser storage available` : ""}</small></div></div>
    {error && <p role="alert" className="list-dialog-error">{error}</p>}
    {loading ? <div className="busy"><LoaderCircle className="spin" /></div> : !records.length ? <div className="download-empty"><Download size={36} /><h2>No downloads yet</h2><p>Save movies and episodes to watch offline on this device.</p></div> : <>
      <div className="media-filters">{[["all", "All"], ["ready", "Downloaded"], ["queue", "In progress"]].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
      {shown.length ? <div className="download-list">{shown.map(r => {
        const ready = r.status === "complete", running = ["downloading", "preparing"].includes(r.status);
        const percent = r.total ? Math.min(100, r.bytes / r.total * 100) : null;
        const status = ({ complete: "Downloaded", preparing: "Preparing", downloading: "Downloading", queued: "Queued", paused: "Paused", failed: "Failed" })[r.status];
        return <div className="download-row" key={r.id}>
          <DownloadArtwork record={r} />
          <div className="download-info"><strong>{r.item.Name}</strong>{r.item.SeriesName && <small>{r.item.SeriesName} · S{r.item.ParentIndexNumber ?? "?"} E{r.item.IndexNumber ?? "?"}</small>}
            <small>{qualityLabel(r)} · {bytes(r.bytes)}{r.total && !ready ? ` / ${bytes(r.total)}` : ""} · {status}{ready && r.positionTicks > 0 ? ` · Resume ${clock(r.positionTicks / T)}` : ""}</small>
            {!ready && <progress max={100} value={percent ?? undefined} aria-label="Download progress" />}
            {r.error && <small className="download-error">{r.error}</small>}
          </div>
          <div className="download-row-actions">
            {ready ? <button aria-label={`Play ${r.item.Name}`} title="Play offline" onClick={() => playLocal(r)}><Play fill="currentColor" /></button>
              : running || r.status === "queued" ? <button aria-label="Pause download" title="Pause" onClick={() => action(() => manager.pause(r.id))}><Pause /></button>
              : <button aria-label="Resume download" title="Resume" disabled={!online} onClick={() => action(() => manager.resume(r.id))}><RefreshCw /></button>}
            <button aria-label={running ? "Cancel and delete download" : "Delete downloaded file"} title={running ? "Cancel download" : "Delete download"} onClick={() => action(() => manager.remove(r.id))}><Trash2 /></button>
          </div>
        </div>;
      })}</div> : <p className="empty">No downloads in this filter.</p>}
    </>}
  </div>;
}

function OfflinePlayer({ record, manager, close }) {
  const video = useRef(null), dialog = useRef(null), lastSave = useRef(0), ended = useRef(false), started = useRef(false), progress = useRef(record.positionTicks / T || 0);
  const [src, setSrc] = useState(""), [subSrc, setSubSrc] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    let alive = true, url, subtitleUrl;
    dialog.current.showModal();
    if (record.subtitleBlob) { subtitleUrl = URL.createObjectURL(record.subtitleBlob); setSubSrc(subtitleUrl); }
    localFile(record.file).then(file => {
      if (!alive) return;
      if (file.size !== record.bytes) throw new Error("Downloaded video is incomplete or missing.");
      url = URL.createObjectURL(file.slice(0, file.size, record.mime || "video/mp4")); setSrc(url);
    }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); if (subtitleUrl) URL.revokeObjectURL(subtitleUrl); dialog.current?.close(); };
  }, [record.id]);
  function save(force = false) {
    if (!started.current || !video.current || !Number.isFinite(video.current.currentTime)) return;
    progress.current = video.current.currentTime;
    if (!force && Date.now() - lastSave.current < 5000) return;
    lastSave.current = Date.now();
    return manager.saveProgress(record, progress.current, ended.current).catch(() => setError("Could not save offline progress."));
  }
  function finish() { Promise.resolve(video.current?.readyState > 0 ? save(true) : undefined).then(() => manager.sync()); close(); }
  return createPortal(<dialog className="offline-player" ref={dialog} onCancel={e => { e.preventDefault(); finish(); }} aria-label={title(record.item)}>
    <div className="offline-player-header"><button aria-label="Close player" onClick={finish}><ArrowLeft /></button><div><strong>{title(record.item)}</strong><small><Check size={14} /> Offline · {qualityLabel(record)}</small></div></div>
    {error ? <div className="offline-player-error" role="alert">{error}<p>If this is the original file, try downloading a compatible quality while connected.</p></div> : !src ? <LoaderCircle className="spin" /> : <video ref={video} src={src} controls autoPlay playsInline
      onLoadedMetadata={e => { if (progress.current > 0 && progress.current < e.currentTarget.duration) e.currentTarget.currentTime = progress.current; }}
      onTimeUpdate={() => save()} onPause={() => save(true)} onPlay={() => { started.current = true; ended.current = false; }}
      onEnded={() => { ended.current = true; save(true); }} onError={() => setError("This video format could not be played by your browser.")}>{subSrc && <track kind="subtitles" label={record.subtitleLabel || "Subtitles"} srcLang={record.subtitleLanguage || "und"} src={subSrc} default />}</video>}
  </dialog>, document.body);
}
