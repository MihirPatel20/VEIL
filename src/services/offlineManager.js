import { api, art, T } from "./api.js";
import { streamLanguage } from "../player/languagePrefs.mjs";
import { textTrack } from "../player/deviceProfile.js";
import { listStored, putStored, removeStored, clearSyncedProgress, recordId, supportsOffline, deleteLocalFile, localFile } from "./offlineStore.js";

function summary(item) {
  const { Id, Name, Type, SeriesId, SeriesName, ParentIndexNumber, IndexNumber, SeasonId, RunTimeTicks, ProductionYear, UserData } = item;
  return { Id, Name, Type, SeriesId, SeriesName, ParentIndexNumber, IndexNumber, SeasonId, RunTimeTicks, ProductionYear, UserData: { PlaybackPositionTicks: UserData?.PlaybackPositionTicks || 0, Played: !!UserData?.Played } };
}

export class OfflineManager {
  constructor(scope, userId) {
    this.scope = scope; this.userId = userId;
    this.records = []; this.listeners = new Set(); this.active = null;
    this.online = false; this.disposed = false; this.writes = Promise.resolve();
    this.snapshot = { records: [], loading: true, error: "" };
    this.ready = this.initialize();
  }
  subscribe = listener => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.snapshot;
  publish(error = "") {
    this.snapshot = { records: [...this.records], loading: false, error };
    this.listeners.forEach(fn => fn());
  }
  async initialize() {
    try {
      this.records = await listStored("downloads", this.scope);
      for (const r of this.records) {
        if (["downloading", "preparing", "queued"].includes(r.status)) {
          r.status = "paused";
          await putStored("downloads", r);
        } else if (r.status === "complete") {
          try { if ((await localFile(r.file)).size !== r.bytes) throw new Error(); }
          catch { r.status = "failed"; r.error = "Downloaded file is no longer available."; await putStored("downloads", r); }
        }
      }
      this.publish();
    } catch { this.publish("Device download storage is unavailable."); }
  }
  persist(record) {
    this.writes = this.writes.catch(() => {}).then(() => putStored("downloads", record));
    return this.writes;
  }
  update(id, values) {
    const old = this.records.find(r => r.id === id);
    if (!old) return Promise.resolve();
    const r = { ...old, ...values };
    this.records = this.records.map(x => x.id === id ? r : x);
    this.publish();
    return this.persist(r);
  }
  setOnline(value) { this.online = value; if (value) { this.ready.then(() => this.pump()); this.sync(); } else if (this.active) this.pause(this.active.id); }
  async enqueue(items, options) {
    await this.ready;
    if (!supportsOffline()) throw new Error("Offline downloads require a supported HTTPS browser (such as Chrome or Edge).");
    if (!this.online) throw new Error("Connect to Jellyfin to download videos.");
    navigator.storage.persist?.().catch(() => {});
    let added = 0;
    for (const item of items) {
      const id = recordId(this.scope, item.Id);
      if (this.records.some(r => r.id === id)) continue;
      const r = { id, scope: this.scope, item: summary(item), file: crypto.randomUUID() + ".video", quality: options.quality,
        selection: options, status: "queued", bytes: 0, total: null, createdAt: Date.now(),
        positionTicks: item.UserData?.PlaybackPositionTicks || 0, completed: !!item.UserData?.Played };
      await putStored("downloads", r);
      this.records = [...this.records, r]; added++;
    }
    this.publish(); this.pump(); return added;
  }
  async prepare(r, signal) {
    const item = await api("/Items/" + r.item.Id, { userId: this.userId, fields: "MediaSources,MediaStreams" }, "GET", undefined, signal);
    if (item?.Id !== r.item.Id) throw new Error("Video metadata is unavailable.");
    const selection = r.selection;
    const source = (r.quality === "original" ? null : item.MediaSources?.find(s => s.Id === selection.source)) || item.MediaSources?.[0];
    const streams = source?.MediaStreams || item.MediaStreams || [];
    const pick = (kind, index, language) => {
      const tracks = streams.filter(s => s.Type === kind && (r.quality !== "original" || kind !== "Subtitle" || textTrack(s)));
      if (kind === "Subtitle" && index === -1) return -1;
      const exact = selection.itemId === item.Id ? tracks.find(s => s.Index === index) : null;
      const match = exact || (language && tracks.find(s => streamLanguage(s) === language));
      return match?.Index ?? (kind === "Subtitle" ? -1 : tracks.find(s => s.IsDefault)?.Index ?? tracks[0]?.Index);
    };
    const audio = pick("Audio", selection.audio, selection.audioLanguage), subtitle = pick("Subtitle", selection.subtitle, selection.subtitleLanguage);
    let poster = r.poster;
    if (!poster) {
      try {
        const response = await fetch(art(item, "Primary", 320), { signal });
        if (response.ok && response.headers.get("content-type")?.startsWith("image/")) poster = await response.blob();
      } catch {}
    }
    const selectedAudio = streams.find(s => s.Type === "Audio" && s.Index === audio);
    const selectedSubtitle = streams.find(s => s.Type === "Subtitle" && s.Index === subtitle);
    let subtitleBlob = null;
    if (r.quality === "original" && selectedSubtitle && source?.Id) {
      const response = await fetch(`/jf/Videos/${encodeURIComponent(item.Id)}/${encodeURIComponent(source.Id)}/Subtitles/${subtitle}/Stream.vtt`, { signal });
      if (!response.ok) throw new Error("Could not save the selected subtitle. Choose a compatible download quality with embedded subtitles.");
      const vtt = await response.text();
      if (!vtt.trimStart().startsWith("WEBVTT")) throw new Error("Jellyfin did not return a valid text subtitle.");
      subtitleBlob = new Blob([vtt], { type: "text/vtt" });
    }
    if (r.quality === "original" && !r.bytes && source?.Size) {
      const estimate = await navigator.storage.estimate?.();
      if (estimate?.quota && source.Size > estimate.quota - (estimate.usage || 0)) throw new Error("Not enough device storage for this video.");
    }
    return { item: summary(item), poster, subtitleBlob, source: source?.Id, audio, subtitle, container: source?.Container,
      audioLabel: selectedAudio?.DisplayTitle || selectedAudio?.Language,
      subtitleLabel: selectedSubtitle?.DisplayTitle || selectedSubtitle?.Language, subtitleLanguage: selectedSubtitle && streamLanguage(selectedSubtitle) };
  }
  async pump() {
    if (this.disposed || !this.online || this.active) return;
    const r = this.records.find(x => x.status === "queued");
    if (!r) return;
    const controller = new AbortController();
    const active = { id: r.id, controller, worker: null, paused: false };
    active.finished = new Promise(resolve => { active.resolve = resolve; });
    this.active = active;
    try {
      await this.update(r.id, { status: "preparing", error: "" });
      const prepared = await this.prepare(r, controller.signal);
      if (active.paused || this.disposed) throw new Error("Paused");
      await this.update(r.id, { ...prepared, status: "downloading" });
      const worker = new Worker(new URL("./download.worker.js", import.meta.url), { type: "module" });
      active.worker = worker;
      worker.onmessage = async ({ data }) => {
        if (this.active !== active) return;
        const { type, ...values } = data;
        try {
          await this.update(r.id, { ...values, ...(type !== "progress" ? { status: type } : {}) });
        } catch {
          active.paused = true; worker.postMessage({ action: "pause" });
          this.publish("Could not save download progress. Check device storage.");
        } finally { if (type !== "progress") this.finish(active); }
      };
      worker.onerror = () => { this.update(r.id, { status: "failed", error: "Download worker stopped unexpectedly." }).catch(() => {}).finally(() => this.finish(active)); };
      worker.postMessage({ action: "start", record: this.records.find(x => x.id === r.id) });
      if (active.paused) worker.postMessage({ action: "pause" });
    } catch (error) {
      await this.update(r.id, { status: active.paused ? "paused" : "failed", error: active.paused ? "" : error.message }).catch(() => {});
      this.finish(active);
    }
  }
  finish(active) {
    active.worker?.terminate();
    active.resolve();
    if (this.active === active) { this.active = null; this.pump(); }
  }
  async pause(id) {
    if (this.active?.id === id) {
      this.active.paused = true;
      if (this.active.worker) this.active.worker.postMessage({ action: "pause" });
      else this.active.controller.abort();
    } else if (this.records.find(r => r.id === id)?.status === "queued") await this.update(id, { status: "paused" });
  }
  async resume(id) {
    if (!this.online) throw new Error("Connect to Jellyfin before resuming downloads.");
    const r = this.records.find(x => x.id === id);
    if (!r || !["paused", "failed"].includes(r.status) || this.active?.id === id) return;
    await this.update(id, { status: "queued", error: "" }); this.pump();
  }
  async remove(id) {
    if (this.active?.id === id) {
      const active = this.active;
      await this.pause(id);
      await active.finished;
    }
    const r = this.records.find(x => x.id === id);
    if (!r) return;
    // Remove from the in-memory queue before awaiting disk operations.
    this.records = this.records.filter(x => x.id !== id); this.publish();
    try { await this.writes.catch(() => {}); await deleteLocalFile(r.file); await removeStored("downloads", id); }
    catch (e) { this.records = [...this.records, r]; this.publish(); throw e; }
  }
  async saveProgress(record, seconds, completed) {
    const positionTicks = completed ? 0 : Math.max(0, Math.round(seconds * T));
    const progress = { id: record.id, scope: this.scope, itemId: record.item.Id, positionTicks, completed, updatedAt: new Date().toISOString(), revision: crypto.randomUUID() };
    await putStored("progress", progress);
    await this.update(record.id, { positionTicks, completed });
    if (completed) this.sync();
  }
  async sync() {
    if (!this.online || this.syncing || this.disposed) return;
    this.syncing = true;
    try {
      const pending = await listStored("progress", this.scope);
      if (!pending.length) return;
      // Verify the live session before sending another profile's progress.
      const me = await api("/Users/Me", {}, "GET", undefined, AbortSignal.timeout(5000));
      if (me?.Id !== this.userId || this.disposed) return;
      for (const record of pending) {
        try {
          await api("/veil/offline-progress", {}, "POST", { account: this.userId, id: record.itemId, positionTicks: record.positionTicks, completed: record.completed, updatedAt: record.updatedAt }, AbortSignal.timeout(10000));
          await clearSyncedProgress(record);
        } catch { /* Keep unsynced progress until Jellyfin is reachable again. */ }
      }
    } catch {} finally { this.syncing = false; }
  }
  dispose() {
    this.disposed = true;
    if (this.active) this.pause(this.active.id);
    this.listeners.clear();
  }
}
