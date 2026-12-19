import { Tooltip } from "./Tooltip.jsx";
import { BITRATES_MBPS } from "../player/bitrates.js";
import {
  remoteKey,
  moveFocus,
  focusRemote,
} from "../hooks/useRemoteNavigation.js";
import { usePlayerGestures } from "../player/usePlayerGestures.js";
import {
  ArrowLeft,
  Lock,
  LockOpen,
  Smartphone as RotateScreen,
  Ratio,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Sun,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  AudioLines,
  Captions,
  Signal,
  Gauge,
  Check,
  SkipBack,
  SkipForward,
  LoaderCircle,
  Activity,
  PictureInPicture2,
  ListOrdered,
  Layers,
  SlidersHorizontal,
  ChevronRight,
  Wifi,
} from "lucide-react";
import { useRef, useState, useEffect } from "react";
import { usePlaybackSession } from "../player/usePlaybackSession.js";
import { saveStreamPrefs } from "../player/streamPrefs.js";
import { trackLanguageLabel, sortTrackOptions, changeTrackPreference, trackOverride, prepareTracks, prepareSource } from "../player/languagePrefs.mjs";
import { supportsHdr, supportsDolbyVision } from "../player/deviceProfile.js";

import { api, clock, position, title, T } from "../services/api.js";

function pickTrickplay(item, mediaSourceId) {
  const map = item?.Trickplay;
  if (!map || typeof map !== "object") return null;
  const bySource =
    map[mediaSourceId] ??
    (Object.values(map)[0]?.TileWidth
      ? map
      : !mediaSourceId
        ? Object.values(map)[0]
        : null);
  if (!bySource || typeof bySource !== "object") return null;
  const entries = Object.entries(bySource)
    .map(([w, meta]) => ({ width: Number(w), ...meta }))
    .filter(
      (e) =>
        e.width > 0 && e.Interval > 0 && e.TileWidth > 0 && e.TileHeight > 0,
    );
  if (!entries.length) return null;
  entries.sort((a, b) => Math.abs(a.width - 320) - Math.abs(b.width - 320));
  return entries[0];
}

export default function Player({
  item,
  user,
  userConfig,
  prefs,
  updatePrefs,
  preparePlayback,
  skipIntro = false,
  restart,
  close,
  next,
  remaining = null,
}) {
  const video = useRef(),
    root = useRef(),
    pos = useRef(restart ? 0 : position(item)),
    finish = useRef(() => Promise.resolve()),
    timer = useRef(),
    clickTimer = useRef(),
    gate = useRef(null),
    leaving = useRef(false);
  const [volume, loud] = useState(1),
    [full, screen] = useState(false),
    [settings, menu] = useState(false),
    [visible, show] = useState(true),
    [upcoming, queue] = useState(remaining?.[0] ?? null),
    [prevItem, setPrevItem] = useState(null),
    [speed, pace] = useState(1),
    [segments, setSegments] = useState([]),
    [showStats, setShowStats] = useState(false),
    [, setStatsTick] = useState(0),
    [subOffset, setSubOffset] = useState(0),
    [audioDelay, setAudioDelay] = useState(0),
    [hoverSeek, setHoverSeek] = useState(null);
  useEffect(() => {
    if (upcoming) preparePlayback?.(upcoming);
  }, [upcoming, prefs, userConfig]);
  const cueOriginsRef = useRef(new WeakMap());
  const autoSkippedRef = useRef(new Set());
  const audioGraphRef = useRef(null);
  const {
    choice,
    choose,
    info,
    error,
    warning,
    warn,
    loading,
    busy,
    paused,
    pause,
    time,
    tick,
    duration,
    dataStats,
  } = usePlaybackSession({
    video,
    item,
    user,
    userConfig,
    prefs,
    gate,
    leaving,
    clickTimer,
    finish,
    pos,
    speed,
  });
  const displayKey = "veil.display." + user.Id;
  const [fit, setFit] = useState(() => {
    try {
      let saved = localStorage.getItem(displayKey);
      if (saved === null) {
        // Carry forward a previous display preference for this user.
        const suffix = ".display." + user.Id;
        const previous = Object.keys(localStorage).filter((key) =>
          key.endsWith(suffix),
        );
        if (previous.length === 1) saved = localStorage.getItem(previous[0]);
      }
      if (["cover", "fill"].includes(saved)) return saved;
    } catch {}
    return "contain";
  });
  useEffect(() => {
    try {
      localStorage.setItem(displayKey, fit);
    } catch {}
  }, [fit, displayKey]);
  const {
    zoom,
    setZoom,
    brightness,
    locked,
    setLocked,
    boost,
    hint,
    feedback,
    meter,
    level,
    percent,
    resetTouches,
    suppressMouse,
    sliderHandlers,
    stopBoost,
  } = usePlayerGestures({
    video,
    root,
    volume,
    loud,
    wake,
    toggle,
    jump,
    settings,
    menu,
  });
  const orientationOwned = useRef(false);
  const rotating = useRef(false);
  function releaseOrientation() {
    if (!orientationOwned.current) return;
    orientationOwned.current = false;
    try {
      window.screen.orientation.unlock();
    } catch {}
  }
  async function rotateScreen(target) {
    if (rotating.current) return;
    const player = root.current;
    const orientation = window.screen.orientation;
    if (!orientation?.lock) return;
    const landscape =
      orientation.type?.startsWith("landscape") ??
      window.innerWidth > window.innerHeight;
    rotating.current = true;
    try {
      if (!document.fullscreenElement)
        await player.requestFullscreen();
      if (!player.isConnected || !document.fullscreenElement) return;
      await orientation.lock(target ?? (landscape ? "portrait" : "landscape"));
      orientationOwned.current = true;
      if (!document.fullscreenElement || !player.isConnected)
        releaseOrientation();
    } catch {
      if (player.isConnected) wake();
    } finally {
      rotating.current = false;
    }
  }
  function toggle() {
    const v = video.current;
    if (gate.current) {
      gate.current.cancel();
      pause(true);
      busy(false);
      return;
    }
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }
  function jump(s) {
    const v = video.current;
    if (v.readyState)
      v.currentTime = Math.max(0, Math.min(s, v.duration || duration));
  }
  function fullscreen() {
    if (
      !document.fullscreenElement &&
      window.matchMedia("(pointer: coarse) and (orientation: portrait)")
        .matches &&
      window.screen.orientation?.lock &&
      root.current.requestFullscreen
    ) {
      return rotateScreen("landscape");
    }
    if (!document.fullscreenElement && !root.current.requestFullscreen) {
      feedback("Fullscreen unavailable", 2500);
      return;
    }
    (document.fullscreenElement
      ? document.exitFullscreen()
      : root.current.requestFullscreen()
    ).catch(() => warn("Fullscreen unavailable"));
  }
  function wake() {
    show(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => show(false), 3200);
  }
  async function exit(toNext = false, targetItem = null) {
    if (leaving.current) return;
    leaving.current = true;
    video.current.pause();
    await Promise.race([
      finish.current(),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
    if (targetItem) next(targetItem);
    else if (toNext && upcoming) next(upcoming);
    else close();
  }
  useEffect(() => {
    document.body.style.overflow = "hidden";
    wake();
    const sync = () => {
      const active = !!document.fullscreenElement;
      screen(active);
      if (!active) releaseOrientation();
    };
    document.addEventListener("fullscreenchange", sync);
    const stop = () => finish.current();
    addEventListener("pagehide", stop);
    if (remaining === null && item.SeriesId) {
      api("/Shows/" + item.SeriesId + "/Episodes", {
        userId: user.Id,
        startItemId: item.Id,
        limit: 2,
        fields: "MediaSources,MediaStreams,Chapters,Trickplay,Overview",
      })
        .then((d) => {
          if (d.Items[0]?.Id === item.Id && d.Items[1]) {
            const following = { ...d.Items[1], SeriesId: d.Items[1].SeriesId || item.SeriesId };
            queue(following);
          }
        })
        .catch(() => {});
      api("/Shows/" + item.SeriesId + "/Episodes", {
        userId: user.Id,
        seasonId: item.SeasonId,
      })
        .then((d) => {
          const list = d?.Items || [];
          const idx = list.findIndex((x) => x.Id === item.Id);
          if (idx > 0) setPrevItem(list[idx - 1]);
        })
        .catch(() => {});
    }
    return () => {
      clearTimeout(timer.current);
      clearTimeout(clickTimer.current);
      document.body.style.overflow = "";
      removeEventListener("pagehide", stop);
      document.removeEventListener("fullscreenchange", sync);
      if (document.pictureInPictureElement === video.current) {
        document.exitPictureInPicture().catch(() => {});
      }
      if (audioGraphRef.current?.ctx) {
        audioGraphRef.current.ctx.close().catch(() => {});
        audioGraphRef.current = null;
      }
      releaseOrientation();
    };
  }, []);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (audioDelay <= 0) {
      if (audioGraphRef.current) {
        audioGraphRef.current.delay.delayTime.value = 0;
      }
      return;
    }
    try {
      if (!audioGraphRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const src = ctx.createMediaElementSource(v);
        const delay = ctx.createDelay(2.0);
        src.connect(delay);
        delay.connect(ctx.destination);
        audioGraphRef.current = { ctx, delay };
      }
      audioGraphRef.current.ctx.resume?.().catch(() => {});
      audioGraphRef.current.delay.delayTime.value = Math.min(
        2,
        audioDelay / 1000,
      );
    } catch {
      // Ignore if Web Audio routing is unavailable for this element/stream.
    }
  }, [audioDelay]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    function applyOffset() {
      for (let i = 0; i < v.textTracks.length; i++) {
        const cues = v.textTracks[i].cues;
        if (!cues) continue;
        for (let j = 0; j < cues.length; j++) {
          const cue = cues[j];
          let orig = cueOriginsRef.current.get(cue);
          if (!orig) {
            orig = { start: cue.startTime, end: cue.endTime };
            cueOriginsRef.current.set(cue, orig);
          }
          cue.startTime = Math.max(0, orig.start + subOffset);
          cue.endTime = Math.max(0.05, orig.end + subOffset);
        }
      }
    }
    applyOffset();
    const t = setInterval(applyOffset, 1000);
    return () => clearInterval(t);
  }, [subOffset, info?.sub]);
  useEffect(() => {
    if (!showStats) return;
    const id = setInterval(() => setStatsTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [showStats]);
  useEffect(() => {
    let active = true;
    const fromChapters = () => {
      const chs = item.Chapters || [];
      const out = [];
      for (let i = 0; i < chs.length; i++) {
        const name = String(chs[i].Name || "").trim();
        const type = /\b(intro|opening|op)\b/i.test(name)
          ? "Intro"
          : /\b(recap)\b/i.test(name)
            ? "Recap"
            : /\b(outro|ending|ed|credits)\b/i.test(name)
              ? "Outro"
              : null;
        if (!type) continue;
        const start = chs[i].StartPositionTicks || 0;
        const end = chs[i + 1]?.StartPositionTicks ?? item.RunTimeTicks ?? 0;
        if (end > start) {
          out.push({
            Id: "ch-" + i,
            Type: type,
            StartTicks: start,
            EndTicks: end,
          });
        }
      }
      return out;
    };
    api("/MediaSegments/" + item.Id, { userId: user.Id })
      .then((d) => {
        if (!active) return;
        const found = Array.isArray(d?.Items)
          ? d.Items.filter(
              (s) =>
                ["Intro", "Outro", "Recap", "Preview", "Commercial"].includes(
                  s.Type,
                ) &&
                s.StartTicks >= 0 &&
                s.EndTicks > s.StartTicks,
            )
          : [];
        setSegments(found.length ? found : fromChapters());
      })
      .catch(() => {
        if (active) setSegments(fromChapters());
      });
    return () => {
      active = false;
    };
  }, [item.Id, user.Id]);
  useEffect(() => {
    function keys(e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const key = remoteKey(e);
      if (locked) {
        if (key === "Escape") setLocked(false);
        return;
      }
      if (e.key === " " && e.target.closest(".tracks")) return;
      const player = root.current;
      const focused =
        player.contains(e.target) &&
        !player.classList.contains("hide") &&
        e.target.matches("button,input");
      const tracks = player.querySelector(".tracks");
      if (key === "Enter" || key === "MediaPlayPause") {
        wake();
        if (key === "Enter" && focused && e.target.matches("button")) {
          if (e.key === "Enter") return;
          if (!e.repeat) e.target.click();
        } else if (!e.repeat) toggle();
        e.preventDefault();
        return;
      }
      if (key.startsWith("Arrow")) {
        wake();
        if (
          focused &&
          e.target.matches("input") &&
          ["ArrowLeft", "ArrowRight"].includes(key)
        )
          return;
        const navigating =
          focused && document.documentElement.classList.contains("remote");
        if (tracks || navigating || key === "ArrowUp" || key === "ArrowDown") {
          e.preventDefault();
          document.documentElement.classList.add("remote");
          if (tracks)
            moveFocus(tracks, key, tracks.querySelector("[aria-pressed=true]"));
          else if (!navigating)
            focusRemote(player.querySelector(".failure button,.bar button"));
          else if (
            e.target.closest(".bar") &&
            ["ArrowLeft", "ArrowRight"].includes(key)
          )
            moveFocus(e.target.closest(".bar"), key);
          else moveFocus(player, key);
          return;
        }
      }
      if (e.target.matches("select,input") && key !== "Escape" && focused)
        return;
      const v = video.current;
      switch (key.toLowerCase()) {
        case " ":
        case "k":
          if (!e.repeat) toggle();
          break;
        case "arrowright":
          jump(v.currentTime + 10);
          break;
        case "arrowleft":
          jump(v.currentTime - 10);
          break;
        case "f":
          fullscreen();
          break;
        case "m":
          v.muted = !v.muted;
          break;
        case "escape":
          if (settings) {
            focusRemote(
              player.querySelector('.track-picker [aria-expanded="true"]'),
            );
            menu(false);
          } else if (!document.fullscreenElement) exit();
          break;
        default:
          return;
      }
      wake();
      e.preventDefault();
    }
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  });
  function select(k, value) {
    if (value === "global") return resetLanguages();
    if (k === "audio" || k === "sub") {
      const num = Number(value);
      const stream = (k === "audio" ? info?.audios : info?.subs)?.find(t => t.Index === num);
      if (k === "audio" && !stream) return;
      const selectionPrefs = changeTrackPreference(prefs, item, k, stream);
      updatePrefs?.(prev => changeTrackPreference(prev, item, k, stream));
      const source = info?.sources?.find(s => s.Id === info.mediaSourceId);
      const prepared = source ? prepareSource(source, item, selectionPrefs, userConfig || user.Configuration || {}) : undefined;
      if (prepared) prepared[k] = num;
      choose({ ...choice, ...prepared, [k]: num, prepared, selectionPrefs, force: false, reconcile: 0 });
      return;
    }
    const num = Number(value);
    if (k === "rate") updatePrefs?.(prev => ({ ...prev, rate: num }));
    choose({ ...choice, [k]: num, force: false, ...(k === "rate" ? { abrRate: null, decodeFailed: false } : {}) });
  }
  function resetLanguages() {
    const selectionPrefs = changeTrackPreference(prefs, item, "reset");
    updatePrefs?.(prev => changeTrackPreference(prev, item, "reset"));
    const source = info?.sources?.find(s => s.Id === info.mediaSourceId);
    const prepared = source ? prepareSource(source, item, selectionPrefs, userConfig || user.Configuration || {}) : prepareTracks(item, selectionPrefs, userConfig || user.Configuration || {}, choice.mediaSourceId);
    choose({ ...choice, ...prepared, prepared, selectionPrefs, force: false, reconcile: 0 });
  }
  const tracks = (list = [], kind) =>
    sortTrackOptions(list, prefs, userConfig || user.Configuration || {}, kind).map((t) => [
      t.Index,
      trackLanguageLabel(t),
    ]);
  const menus = {
    fit: [
      "Video size",
      Ratio,
      fit,
      [
        ["contain", "Fit - Entire video"],
        ["cover", "Fill - Crop edges"],
        ["fill", "Stretch - Match screen"],
      ],
    ],
    audio: ["Audio", AudioLines, info?.audio, [...tracks(info?.audios, "audio"), ...(trackOverride(prefs, item).audio || trackOverride(prefs, item).sub ? [["global", "Use global language preferences"]] : [])]],
    sub: [
      "Subtitles",
      Captions,
      info?.sub ?? -1,
      [[-1, "Off"], ...tracks(info?.subs, "sub"), ...(trackOverride(prefs, item).audio || trackOverride(prefs, item).sub ? [["global", "Use global language preferences"]] : [])],
    ],
    rate: [
      "Bitrate",
      Signal,
      Number(choice.rate || 0),
      BITRATES_MBPS.map((n) => [n, n ? n + " Mbps" : "Auto (adaptive)"]),
    ],
    speed: [
      "Playback speed",
      Gauge,
      speed,
      [0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => [n, n + "×"]),
    ],
  };
  const chapters = item.Chapters || [];
  if (chapters.length > 1) {
    menus.chapters = [
      "Chapters",
      ListOrdered,
      chapters.reduce(
        (active, ch, idx) => (time >= ch.StartPositionTicks / T ? idx : active),
        0,
      ),
      chapters.map((ch, idx) => [
        idx,
        (ch.Name || "Chapter " + (idx + 1)) +
          " · " +
          clock(ch.StartPositionTicks / T),
      ]),
    ];
  }
  const activeSegment = segments.find((seg) => {
    const start = (seg.StartTicks || 0) / T;
    const end = (seg.EndTicks || 0) / T;
    return end > start && time >= start && time < end - 0.5;
  });
  useEffect(() => {
    if (
      loading ||
      !video.current?.readyState ||
      !skipIntro ||
      !activeSegment ||
      activeSegment.Type !== "Intro"
    )
      return;
    const segKey = activeSegment.Id || activeSegment.StartTicks;
    if (autoSkippedRef.current.has(segKey)) return;
    autoSkippedRef.current.add(segKey);
    jump(activeSegment.EndTicks / T);
    feedback("Skipped intro", 2000);
  }, [activeSegment, skipIntro, loading]);
  const trickplay = pickTrickplay(item, info?.mediaSourceId);
  const sources =
    item.MediaSources?.length > 1 ? item.MediaSources : info?.sources || [];
  if (sources.length > 1) {
    menus.version = [
      "Version",
      Layers,
      info?.mediaSourceId,
      sources.map((s) => [s.Id, s.Name || s.Container || s.Id]),
    ];
  }
  const segmentLabel =
    activeSegment?.Type === "Outro"
      ? "Skip Outro"
      : activeSegment?.Type === "Recap"
        ? "Skip Recap"
        : activeSegment?.Type === "Preview"
          ? "Skip Preview"
          : activeSegment?.Type === "Commercial"
            ? "Skip Ad"
            : "Skip Intro";
  const quality = video.current?.getVideoPlaybackQuality?.();
  let buffered = 0;
  if (video.current?.buffered) {
    for (let i = 0; i < video.current.buffered.length; i++) {
      if (
        video.current.buffered.start(i) <= time + 0.1 &&
        video.current.buffered.end(i) > time
      ) {
        buffered = Math.max(0, video.current.buffered.end(i) - time);
        break;
      }
    }
  }
  async function togglePip() {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.current?.requestPictureInPicture) {
        await video.current.requestPictureInPicture();
      }
    } catch {}
  }
  const controls = !!hint || boost || paused || visible || settings || error;
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    function positionCues() {
      const targetLine = controls ? 78 : 92;
      for (let i = 0; i < v.textTracks.length; i++) {
        const track = v.textTracks[i];
        const cues = track.cues;
        if (!cues) continue;
        for (let j = 0; j < cues.length; j++) {
          const cue = cues[j];
          if (typeof cue.line !== "number" && cue.line !== "auto") continue;
          let orig = cueOriginsRef.current.get(cue);
          if (!orig) {
            orig = {
              start: cue.startTime,
              end: cue.endTime,
              line: cue.line,
              snapToLines: cue.snapToLines,
            };
            cueOriginsRef.current.set(cue, orig);
          } else if (orig.line === undefined) {
            orig.line = cue.line;
            orig.snapToLines = cue.snapToLines;
          }
          // Leave top-aligned captions untouched (e.g. signs/songs).
          if (
            typeof orig.line === "number" &&
            orig.snapToLines === false &&
            orig.line < 50
          )
            continue;
          cue.snapToLines = false;
          cue.line = targetLine;
        }
      }
    }
    positionCues();
    const t = setInterval(positionCues, 500);
    return () => clearInterval(t);
  }, [controls, info?.sub]);
  return (
    <div
      className={"player " + (controls ? "" : "hide")}
      ref={root}
      style={{
        "--sub-size": prefs.subSize || "1.1em",
        "--sub-color": prefs.subColor || "#ffffff",
        "--sub-bg": prefs.subBg || "rgba(0, 0, 0, 0.72)",
      }}
      onMouseMove={wake}
      onPointerDown={(e) => {
        wake();
        if (!e.target.closest(".track-picker,video")) menu(false);
      }}
    >
      <div className={"view-frame" + (locked ? " locked" : "")}>
        {prefs.showDataUsage && (
          <div
            className="player-data-badge"
            role="status"
            aria-label="Data usage"
          >
            <strong>
              {dataStats?.speedBps >= 1048576
                ? (dataStats.speedBps / 1048576).toFixed(1) + " MB/s"
                : Math.round((dataStats?.speedBps || 0) / 1024) + " KB/s"}
            </strong>
            <span>
              {dataStats?.estimated ? "~" : ""}
              {dataStats?.bytes >= 1073741824
                ? (dataStats.bytes / 1073741824).toFixed(2) + " GB"
                : ((dataStats?.bytes || 0) / 1048576).toFixed(1) + " MB"}
            </span>
          </div>
        )}
        {showStats && (
          <div
            className="player-stats"
            role="status"
            aria-label="Playback stats"
          >
            <div>
              <span>Play method</span>
              <strong>{info?.method || "—"}</strong>
            </div>
            <div>
              <span>Source container</span>
              <strong>{info?.container || "—"}</strong>
            </div>
            <div>
              <span>Source video</span>
              <strong>
                {[
                  info?.videoCodec?.toUpperCase(),
                  info?.width && info?.height
                    ? info.width + "×" + info.height
                    : null,
                  info?.videoRange || null,
                  info?.fps ? Math.round(info.fps * 10) / 10 + " fps" : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </strong>
            </div>
            <div>
              <span>Decoded size</span>
              <strong>
                {video.current?.videoWidth
                  ? video.current.videoWidth + " × " + video.current.videoHeight
                  : "-"}
              </strong>
            </div>
            <div>
              <span>Display HDR</span>
              <strong>
                {supportsDolbyVision()
                  ? "Dolby Vision"
                  : supportsHdr()
                    ? "HDR"
                    : "SDR"}
              </strong>
            </div>
            <div>
              <span>Audio</span>
              <strong>{info?.audioCodec?.toUpperCase() || "—"}</strong>
            </div>
            <div>
              <span>Source bitrate</span>
              <strong>
                {info?.bitrate
                  ? (info.bitrate / 1000000).toFixed(1) + " Mbps"
                  : "—"}
              </strong>
            </div>
            {info?.effectiveRateMbps && (
              <div>
                <span>Target bitrate</span>
                <strong>
                  {info.abrAuto ? "Auto · " : ""}
                  {info.effectiveRateMbps} Mbps
                </strong>
              </div>
            )}
            <div>
              <span>Buffer ahead</span>
              <strong>{buffered.toFixed(1)} s</strong>
            </div>
            <div>
              <span>Dropped frames</span>
              <strong>{quality ? quality.droppedVideoFrames : "—"}</strong>
            </div>
          </div>
        )}
        {!locked &&
          (upcoming &&
          (activeSegment?.Type === "Outro" ||
            (duration > 60 && time >= duration - 30)) ? (
            <button className="skip-segment" onClick={() => exit(true)}>
              <SkipForward size={16} />
              {remaining === null ? "Next Episode" : "Next in Queue"}
            </button>
          ) : activeSegment ? (
            <button
              className="skip-segment"
              onClick={() => {
                jump(activeSegment.EndTicks / T);
                wake();
              }}
            >
              <SkipForward size={16} />
              {segmentLabel}
            </button>
          ) : null)}
        <video
          ref={video}
          style={{
            objectFit: fit,
            transform: "scale(" + zoom + ")",
          }}
          onContextMenu={(e) => {
            if (performance.now() < suppressMouse.current) e.preventDefault();
          }}
          onPause={stopBoost}
          preload="auto"
          playsInline
          onClick={() => {
            if (locked || performance.now() < suppressMouse.current) return;
            if (settings) {
              menu(false);
              return;
            }
            clearTimeout(clickTimer.current);
            clickTimer.current = setTimeout(toggle, 280);
          }}
          onDoubleClick={() => {
            if (locked || performance.now() < suppressMouse.current) return;
            clearTimeout(clickTimer.current);
            fullscreen();
          }}
          onVolumeChange={(e) => loud(e.target.muted ? 0 : e.target.volume)}
          onEnded={() => {
            pos.current = video.current.duration;
            exit((remaining !== null || prefs.autoplay) && !!upcoming);
          }}
        />
        <div className="video-dimmer" style={{ opacity: 1 - brightness }} />
        {meter && !locked && (
          <div
            className={
              "level-meter " + (meter === "Brightness" ? "light" : "sound")
            }
            role="slider"
            tabIndex={0}
            aria-orientation="vertical"
            {...sliderHandlers}
            aria-label={meter}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            {meter === "Brightness" ? (
              <Sun size={20} />
            ) : volume ? (
              <Volume2 size={20} />
            ) : (
              <VolumeX size={20} />
            )}
            <div className="level-track">
              <div style={{ transform: "scaleY(" + level + ")" }} />
              <b style={{ bottom: percent + "%" }} />
            </div>
            <span>{percent}%</span>
          </div>
        )}
        {hint.endsWith("10s") && (
          <output
            className={
              "gesture-hint " + (hint.startsWith("+") ? "right" : "left")
            }
          >
            {hint}
          </output>
        )}
        {locked && visible && (
          <Tooltip
            className="unlock-video"
            title="Unlock controls"
            onClick={() => setLocked(false)}
          >
            <LockOpen />
            Unlock
          </Tooltip>
        )}
        <div className="top">
          <Tooltip
            className="lock-video"
            title="Lock controls"
            onClick={() => {
              resetTouches();
              menu(false);
              setLocked(true);
              show(false);
            }}
          >
            <Lock />
          </Tooltip>
          <Tooltip
            className="rotate-screen"
            title="Rotate screen"
            aria-label="Rotate screen"
            onClick={() => rotateScreen()}
          >
            <RotateScreen />
          </Tooltip>
          <Tooltip title="Close player" onClick={() => exit()}>
            <ArrowLeft />
          </Tooltip>
          {title(item)}
        </div>
        {loading && !error && (
          <div
            className="player-loading center"
            role="status"
            aria-label="Loading"
          >
            <span className="player-spinner" aria-hidden="true" />
          </div>
        )}
        {paused && !loading && !error && (
          <button
            className="center resume-video"
            aria-label="Resume playback"
            onClick={toggle}
          >
            <Play fill="currentColor" size={56} />
          </button>
        )}
        {error && (
          <div className="failure">
            <p role="alert">{error}</p>
            <button onClick={() => choose({ ...choice, force: true })}>
              Retry with transcoding
            </button>
            <button
              onClick={() =>
                choose({ ...choice, audio: undefined, sub: -1, force: false })
              }
            >
              Default audio, subtitles off
            </button>
          </div>
        )}
        <div className="controls">
          {hint && !hint.endsWith("10s") && (
            <output className="bar-status">{hint}</output>
          )}
          {warning && <p>{warning}</p>}
          <div
            className="seek-wrap"
            onPointerMove={(e) => {
              if (!duration) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / rect.width),
              );
              setHoverSeek({ ratio, sec: ratio * duration });
            }}
            onPointerLeave={() => setHoverSeek(null)}
          >
            {hoverSeek &&
              duration > 0 &&
              (() => {
                const ms = hoverSeek.sec * 1000;
                const hoverCh = chapters.reduce(
                  (acc, ch) =>
                    hoverSeek.sec >= (ch.StartPositionTicks || 0) / T
                      ? ch
                      : acc,
                  null,
                );
                let spriteStyle = null;
                if (trickplay) {
                  const perTile = trickplay.TileWidth * trickplay.TileHeight;
                  const thumbIdx = Math.min(
                    (trickplay.ThumbnailCount || 1) - 1,
                    Math.max(0, Math.floor(ms / trickplay.Interval)),
                  );
                  const tileIdx = Math.floor(thumbIdx / perTile);
                  const offsetInTile = thumbIdx % perTile;
                  const col = offsetInTile % trickplay.TileWidth;
                  const row = Math.floor(offsetInTile / trickplay.TileWidth);
                  const scale = 160 / trickplay.Width;
                  const h = Math.round(
                    (trickplay.Height || trickplay.Width * 0.5625) * scale,
                  );
                  const url =
                    "/jf/Videos/" +
                    item.Id +
                    "/Trickplay/" +
                    trickplay.width +
                    "/" +
                    tileIdx +
                    ".jpg" +
                    (info?.mediaSourceId
                      ? "?mediaSourceId=" +
                        encodeURIComponent(info.mediaSourceId)
                      : "");
                  spriteStyle = {
                    width: 160 + "px",
                    height: h + "px",
                    backgroundImage: `url("${url}")`,
                    backgroundSize:
                      trickplay.TileWidth * 160 +
                      "px " +
                      trickplay.TileHeight * h +
                      "px",
                    backgroundPosition:
                      "-" + col * 160 + "px -" + row * h + "px",
                  };
                }
                return (
                  <div
                    className="seek-preview"
                    style={{
                      left:
                        Math.max(8, Math.min(92, hoverSeek.ratio * 100)) + "%",
                    }}
                  >
                    {spriteStyle && (
                      <div className="seek-thumb" style={spriteStyle} />
                    )}
                    <span>{clock(hoverSeek.sec)}</span>
                    {hoverCh?.Name && <small>{hoverCh.Name}</small>}
                  </div>
                );
              })()}
            {duration > 0 &&
              chapters.map((ch, idx) => {
                const posTicks = ch.StartPositionTicks || 0;
                if (posTicks <= 0) return null;
                const pct = (posTicks / T / duration) * 100;
                if (pct <= 0 || pct >= 100) return null;
                return (
                  <span
                    key={idx}
                    className="chapter-marker"
                    style={{ left: pct + "%" }}
                    data-tooltip={ch.Name || "Chapter " + (idx + 1)}
                    aria-hidden="true"
                  />
                );
              })}
            <input
              aria-label="Seek"
              type="range"
              value={time}
              max={duration}
              step=".1"
              onChange={(e) => {
                tick(+e.target.value);
                jump(+e.target.value);
              }}
            />
          </div>
          <div className="bar">
            {prevItem && (
              <Tooltip
                title="Previous episode"
                aria-label="Previous episode"
                onClick={() => {
                  if (time > 5) jump(0);
                  else exit(false, prevItem);
                }}
              >
                <SkipBack />
              </Tooltip>
            )}
            <Tooltip title={paused ? "Play" : "Pause"} onClick={toggle}>
              {paused ? <Play fill="white" /> : <Pause fill="white" />}
            </Tooltip>
            {upcoming && (
              <Tooltip
                title={remaining === null ? "Next episode" : "Next in queue"}
                aria-label={
                  remaining === null ? "Next episode" : "Next in queue"
                }
                onClick={() => exit(true)}
              >
                <SkipForward />
              </Tooltip>
            )}
            <Tooltip title="Back 10 seconds" onClick={() => jump(time - 10)}>
              <RotateCcw />
            </Tooltip>
            <Tooltip title="Forward 10 seconds" onClick={() => jump(time + 10)}>
              <RotateCw />
            </Tooltip>
            <span>
              {clock(time)} / {clock(duration)}
            </span>
            <i />
            <Tooltip
              title="Toggle mute"
              onClick={() => {
                const media = video.current;
                if (media.volume === 0) {
                  media.volume = 0.5;
                  media.muted = false;
                } else media.muted = !media.muted;
              }}
            >
              {volume ? <Volume2 /> : <VolumeX />}
            </Tooltip>
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step=".01"
              value={volume}
              onChange={(e) => {
                video.current.muted = false;
                video.current.volume = +e.target.value;
              }}
            />
            {menus.audio &&
              (() => {
                const [label, Icon, current, options] = menus.audio;
                const open = settings === "audio";
                return (
                  <div
                    className="track-picker"
                    key="audio"
                    onBlur={(e) => {
                      if (open && !e.currentTarget.contains(e.relatedTarget))
                        menu(false);
                    }}
                  >
                    <Tooltip
                      title={label}
                      aria-label={label}
                      aria-expanded={open}
                      onClick={() => menu(open ? false : "audio")}
                    >
                      <Icon size={22} />
                    </Tooltip>
                    {open && (
                      <div className="tracks" role="group" aria-label={label}>
                        <header>
                          <Icon size={17} />
                          {label}
                        </header>
                        <small className="track-scope-note">{item.SeriesId ? "Applies to the entire show" : "Applies to this title"}</small>
                        {!options.length && <small>No tracks available</small>}
                        {options.map(([value, name]) => (
                          <button
                            key={value}
                            data-value={value}
                            aria-pressed={value === current}
                            onClick={(e) => {
                              e.currentTarget
                                .closest(".track-picker")
                                .firstElementChild.focus();
                              menu(false);
                              select("audio", value);
                            }}
                          >
                            <span>{name}</span>
                            {value === current && <Check size={17} />}
                          </button>
                        ))}
                        <div className="sub-size-setting sub-setting-footer">
                          <span>Delay</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAudioDelay((d) => Math.max(0, d - 50))
                            }
                          >
                            −
                          </button>
                          <small>{audioDelay} ms</small>
                          <button
                            type="button"
                            onClick={() =>
                              setAudioDelay((d) => Math.min(2000, d + 50))
                            }
                          >
                            +
                          </button>
                          {audioDelay > 0 && (
                            <button
                              type="button"
                              onClick={() => setAudioDelay(0)}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            {menus.sub &&
              (() => {
                const [label, Icon, current, options] = menus.sub;
                const open = settings === "sub" || settings === "sub-style";
                const customizing = settings === "sub-style";
                return (
                  <div
                    className="track-picker"
                    key="sub"
                    onBlur={(e) => {
                      if (open && !e.currentTarget.contains(e.relatedTarget))
                        menu(false);
                    }}
                  >
                    <Tooltip
                      title={label}
                      aria-label={label}
                      aria-expanded={open}
                      onClick={() => menu(open ? false : "sub")}
                    >
                      <Icon size={22} />
                    </Tooltip>
                    {open && !customizing && (
                      <div className="tracks" role="group" aria-label={label}>
                        <header>
                          <Icon size={17} />
                          <span>{label}</span>
                          <button
                            type="button"
                            className="tracks-header-action"
                            aria-label="Subtitle style and timing"
                            title="Style & timing"
                            onClick={() => menu("sub-style")}
                          >
                            <SlidersHorizontal size={16} />
                          </button>
                        </header>
                        <small className="track-scope-note">{item.SeriesId ? "Applies to the entire show" : "Applies to this title"}</small>
                        {!options.length && <small>No tracks available</small>}
                        {options.map(([value, name]) => (
                          <button
                            key={value}
                            data-value={value}
                            aria-pressed={value === current}
                            onClick={(e) => {
                              e.currentTarget
                                .closest(".track-picker")
                                .firstElementChild.focus();
                              menu(false);
                              select("sub", value);
                            }}
                          >
                            <span>{name}</span>
                            {value === current && <Check size={17} />}
                          </button>
                        ))}
                      </div>
                    )}
                    {open && customizing && (
                      <div
                        className="tracks"
                        role="group"
                        aria-label="Subtitle style and timing"
                      >
                        <header>
                          <button
                            type="button"
                            className="tracks-back"
                            aria-label="Back to subtitles"
                            onClick={() => menu("sub")}
                          >
                            <ArrowLeft size={16} />
                          </button>
                          <SlidersHorizontal size={16} />
                          Style &amp; timing
                        </header>
                        {updatePrefs && (
                          <>
                            <div className="sub-size-setting">
                              <span>Size</span>
                              {[
                                ["0.9em", "S"],
                                ["1.1em", "M"],
                                ["1.35em", "L"],
                                ["1.6em", "XL"],
                              ].map(([size, name]) => (
                                <button
                                  key={size}
                                  type="button"
                                  aria-pressed={
                                    (prefs.subSize || "1.1em") === size
                                  }
                                  onClick={() =>
                                    updatePrefs({ ...prefs, subSize: size })
                                  }
                                >
                                  {name}
                                </button>
                              ))}
                            </div>
                            <div className="sub-size-setting">
                              <span>Color</span>
                              {[
                                ["#ffffff", "White"],
                                ["#fde047", "Yellow"],
                                ["#67e8f9", "Cyan"],
                              ].map(([color, name]) => (
                                <button
                                  key={color}
                                  type="button"
                                  aria-pressed={
                                    (prefs.subColor || "#ffffff") === color
                                  }
                                  onClick={() =>
                                    updatePrefs({ ...prefs, subColor: color })
                                  }
                                >
                                  {name}
                                </button>
                              ))}
                            </div>
                            <div className="sub-size-setting">
                              <span>Bg</span>
                              {[
                                ["transparent", "None"],
                                ["rgba(0, 0, 0, 0.72)", "Dim"],
                                ["rgba(0, 0, 0, 0.96)", "Solid"],
                              ].map(([bg, name]) => (
                                <button
                                  key={bg}
                                  type="button"
                                  aria-pressed={
                                    (prefs.subBg || "rgba(0, 0, 0, 0.72)") ===
                                    bg
                                  }
                                  onClick={() =>
                                    updatePrefs({ ...prefs, subBg: bg })
                                  }
                                >
                                  {name}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                        <div className="sub-size-setting">
                          <span>Timing</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSubOffset((o) =>
                                Math.max(
                                  -5,
                                  Math.round((o - 0.25) * 100) / 100,
                                ),
                              )
                            }
                          >
                            −
                          </button>
                          <small>
                            {subOffset > 0 ? "+" : ""}
                            {subOffset.toFixed(2)}s
                          </small>
                          <button
                            type="button"
                            onClick={() =>
                              setSubOffset((o) =>
                                Math.min(5, Math.round((o + 0.25) * 100) / 100),
                              )
                            }
                          >
                            +
                          </button>
                          {subOffset !== 0 && (
                            <button
                              type="button"
                              onClick={() => setSubOffset(0)}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            {(() => {
              const extraKeys = Object.keys(menus).filter(
                (k) => k !== "sub" && k !== "audio",
              );
              const open = settings === "more" || extraKeys.includes(settings);
              const activeSub =
                settings &&
                settings !== "more" &&
                settings !== "sub" &&
                settings !== "sub-style" &&
                settings !== "audio"
                  ? menus[settings]
                  : null;
              return (
                <div
                  className="track-picker"
                  onBlur={(e) => {
                    if (open && !e.currentTarget.contains(e.relatedTarget))
                      menu(false);
                  }}
                >
                  <Tooltip
                    title="Settings"
                    aria-label="Settings"
                    aria-expanded={open}
                    onClick={() => menu(open ? false : "more")}
                  >
                    {boost ? (
                      <strong>2x</strong>
                    ) : (
                      <SlidersHorizontal size={22} />
                    )}
                  </Tooltip>
                  {open && !activeSub && (
                    <div className="tracks" role="group" aria-label="Settings">
                      <header>
                        <SlidersHorizontal size={17} />
                        Settings
                      </header>
                      {extraKeys.map((key) => {
                        const [label, Icon, current, options] = menus[key];
                        const activeLabel = options.find(
                          ([v]) => v === current,
                        )?.[1];
                        return (
                          <button
                            key={key}
                            type="button"
                            className="settings-row-btn"
                            onClick={() => menu(key)}
                          >
                            <Icon size={17} />
                            <span>{label}</span>
                            {activeLabel && <small>{activeLabel}</small>}
                            <ChevronRight size={15} />
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="settings-row-btn"
                        aria-pressed={showStats}
                        onClick={() => {
                          setShowStats((v) => !v);
                          menu(false);
                        }}
                      >
                        <Activity size={17} />
                        <span>Playback stats</span>
                        {showStats && <Check size={17} />}
                      </button>
                      {updatePrefs && (
                        <button
                          type="button"
                          className="settings-row-btn"
                          aria-pressed={!!prefs.showDataUsage}
                          onClick={() => {
                            updatePrefs({
                              ...prefs,
                              showDataUsage: !prefs.showDataUsage,
                            });
                            menu(false);
                          }}
                        >
                          <Wifi size={17} />
                          <span>Data usage</span>
                          {prefs.showDataUsage && <Check size={17} />}
                        </button>
                      )}
                      {document.pictureInPictureEnabled && (
                        <button
                          type="button"
                          className="settings-row-btn"
                          onClick={() => {
                            togglePip();
                            menu(false);
                          }}
                        >
                          <PictureInPicture2 size={17} />
                          <span>Picture-in-Picture</span>
                        </button>
                      )}
                    </div>
                  )}
                  {open &&
                    activeSub &&
                    (() => {
                      const key = settings;
                      const [label, Icon, current, options] = activeSub;
                      return (
                        <div className="tracks" role="group" aria-label={label}>
                          <header>
                            <button
                              type="button"
                              className="tracks-back"
                              aria-label="Back to settings"
                              onClick={() => menu("more")}
                            >
                              <ArrowLeft size={16} />
                            </button>
                            <Icon size={17} />
                            {label}
                          </header>
                          {key === "fit" && (
                            <div className="zoom-setting">
                              <label>
                                Custom zoom {Math.round(zoom * 100)}%
                                <input
                                  aria-label="Custom zoom"
                                  type="range"
                                  min="1"
                                  max="2"
                                  step=".01"
                                  value={zoom}
                                  onChange={(e) => setZoom(+e.target.value)}
                                />
                              </label>
                              <button onClick={() => setZoom(1)}>
                                Reset zoom
                              </button>
                            </div>
                          )}
                          {!options.length && (
                            <small>No tracks available</small>
                          )}
                          {options.map(([value, name]) => (
                            <button
                              key={value}
                              data-value={value}
                              aria-pressed={value === current}
                              onClick={(e) => {
                                e.currentTarget
                                  .closest(".track-picker")
                                  .firstElementChild.focus();
                                menu(false);
                                if (key === "fit") setZoom(1);
                                if (value === current) return;
                                if (key === "fit") setFit(value);
                                else if (key === "version") {
                                  saveStreamPrefs(user.Id, item.Id, { mediaSourceId: value });
                                  const source = info?.sources?.find(s => s.Id === value) || sources.find(s => s.Id === value);
                                  const prepared = source ? prepareSource(source, item, prefs, userConfig || user.Configuration || {}) : undefined;
                                  choose({
                                    ...choice, ...prepared,
                                    mediaSourceId: value,
                                    audio: prepared?.audio,
                                    sub: prepared?.sub,
                                    prepared,
                                    selectionPrefs: prefs,
                                    force: false,
                                    reconcile: 0,
                                  });
                                } else if (key === "chapters") {
                                  const ch = chapters[value];
                                  if (ch) jump(ch.StartPositionTicks / T);
                                } else if (key === "speed") {
                                  pace(value);
                                  video.current.playbackRate = value;
                                } else select(key, value);
                              }}
                            >
                              {key === "chapters" && (
                                <img
                                  className="chapter-thumb"
                                  src={
                                    "/jf/Items/" +
                                    item.Id +
                                    "/Images/Chapter/" +
                                    value +
                                    "?maxWidth=160"
                                  }
                                  alt=""
                                  loading="lazy"
                                  onError={(ev) => {
                                    ev.currentTarget.hidden = true;
                                  }}
                                />
                              )}
                              <span>{name}</span>
                              {value === current && <Check size={17} />}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                </div>
              );
            })()}
            <Tooltip title="Fullscreen" onClick={fullscreen}>
              {full ? <Minimize /> : <Maximize />}
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );
}
