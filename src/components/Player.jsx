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
  SkipForward,
  LoaderCircle,
  Activity,
  PictureInPicture2,
  ListOrdered,
  Layers,
} from "lucide-react";
import { useRef, useState, useEffect } from "react";
import { usePlaybackSession } from "../player/usePlaybackSession.js";
import { saveStreamPrefs } from "../player/streamPrefs.js";
import { supportsHdr, supportsDolbyVision } from "../player/deviceProfile.js";

import { api, clock, position, title, T } from "../services/api.js";

function pickTrickplay(item, mediaSourceId) {
  const map = item?.Trickplay;
  if (!map || typeof map !== "object") return null;
  const bySource =
    (mediaSourceId && map[mediaSourceId]) || Object.values(map)[0];
  if (!bySource || typeof bySource !== "object") return null;
  const entries = Object.entries(bySource)
    .map(([w, meta]) => ({ width: Number(w), ...meta }))
    .filter((e) => e.width > 0 && e.Interval > 0 && e.TileWidth > 0 && e.TileHeight > 0);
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
  restart,
  close,
  next,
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
    [upcoming, queue] = useState(null),
    [speed, pace] = useState(1),
    [segments, setSegments] = useState([]),
    [showStats, setShowStats] = useState(false),
    [, setStatsTick] = useState(0),
    [subOffset, setSubOffset] = useState(0),
    [audioDelay, setAudioDelay] = useState(0),
    [hoverSeek, setHoverSeek] = useState(null);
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
    if (!orientation?.lock || !player.requestFullscreen) {
      feedback("Use phone auto-rotate", 3000);
      return;
    }
    const landscape =
      orientation.type?.startsWith("landscape") ??
      window.innerWidth > window.innerHeight;
    rotating.current = true;
    try {
      if (document.fullscreenElement !== player)
        await player.requestFullscreen();
      if (!player.isConnected || document.fullscreenElement !== player) return;
      await orientation.lock(target ?? (landscape ? "portrait" : "landscape"));
      orientationOwned.current = true;
      if (document.fullscreenElement !== player || !player.isConnected)
        releaseOrientation();
    } catch {
      if (player.isConnected) {
        wake();
        feedback("Rotation blocked. Use auto-rotate", 3000);
      }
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
  async function exit(toNext = false) {
    if (leaving.current) return;
    leaving.current = true;
    video.current.pause();
    await Promise.race([
      finish.current(),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
    if (toNext && upcoming) next(upcoming);
    else close();
  }
  useEffect(() => {
    document.body.style.overflow = "hidden";
    wake();
    const sync = () => {
      const active = document.fullscreenElement === root.current;
      screen(active);
      if (!active) releaseOrientation();
    };
    document.addEventListener("fullscreenchange", sync);
    const stop = () => finish.current();
    addEventListener("pagehide", stop);
    if (item.SeriesId)
      api("/Shows/" + item.SeriesId + "/Episodes", {
        userId: user.Id,
        startItemId: item.Id,
        limit: 2,
      })
        .then((d) => {
          if (d.Items[0]?.Id === item.Id) queue(d.Items[1]);
        })
        .catch(() => {});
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
      audioGraphRef.current.delay.delayTime.value = Math.min(2, audioDelay / 1000);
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
    api("/MediaSegments/" + item.Id, { userId: user.Id })
      .then((d) => {
        if (active && Array.isArray(d?.Items)) setSegments(d.Items);
      })
      .catch(() => {});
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
    const num = Number(value);
    if (k === "audio" || k === "sub") {
      saveStreamPrefs(user.Id, item.Id, { [k]: num });
    } else if (k === "rate" && updatePrefs) {
      updatePrefs({ ...prefs, rate: num });
    }
    choose({ ...choice, [k]: num, force: false });
  }
  const tracks = (list = []) =>
    list.map((t) => [
      t.Index,
      t.DisplayTitle || t.Language || "Track " + t.Index,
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
    audio: ["Audio", AudioLines, info?.audio, tracks(info?.audios)],
    sub: [
      "Subtitles",
      Captions,
      info?.sub ?? -1,
      [[-1, "Off"], ...tracks(info?.subs)],
    ],
    rate: [
      "Bitrate",
      Signal,
      Number(choice.rate || 0),
      BITRATES_MBPS.map((n) => [n, n ? n + " Mbps" : "Original preferred"]),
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
        (active, ch, idx) =>
          time >= ch.StartPositionTicks / T ? idx : active,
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
      !prefs.autoSkipIntro ||
      !activeSegment ||
      activeSegment.Type !== "Intro"
    )
      return;
    const segKey = activeSegment.Id || activeSegment.StartTicks;
    if (autoSkippedRef.current.has(segKey)) return;
    autoSkippedRef.current.add(segKey);
    jump(activeSegment.EndTicks / T);
    feedback("Skipped intro", 2000);
  }, [activeSegment, prefs.autoSkipIntro]);
  const trickplay = pickTrickplay(item, info?.mediaSourceId);
  const sources = info?.sources || [];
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
        {showStats && (
          <div className="player-stats" role="status" aria-label="Playback stats">
            <div>
              <span>Play method</span>
              <strong>{info?.method || "—"}</strong>
            </div>
            <div>
              <span>Container</span>
              <strong>{info?.container || "—"}</strong>
            </div>
            <div>
              <span>Video</span>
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
              <span>Bitrate</span>
              <strong>
                {info?.bitrate
                  ? (info.bitrate / 1000000).toFixed(1) + " Mbps"
                  : "—"}
              </strong>
            </div>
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
        {activeSegment && !locked && (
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
        )}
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
            exit(prefs.autoplay && !!upcoming);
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
          <button
            className="unlock-video"
            title="Unlock controls"
            onClick={() => setLocked(false)}
          >
            <LockOpen />
            Unlock
          </button>
        )}
        <div className="top">
          <button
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
          </button>
          <button
            className="rotate-screen"
            title="Rotate screen"
            aria-label="Rotate screen"
            onClick={() => rotateScreen()}
          >
            <RotateScreen />
          </button>
          <button title="Close player" onClick={() => exit()}>
            <ArrowLeft />
          </button>
          {title(item)}
        </div>
        {loading && !error && <LoaderCircle className="spin center" />}
        {paused && !loading && !error && (
          <button
            className="center resume-video"
            aria-label="Resume playback"
            onClick={toggle}
          >
            <Play fill="currentColor" size={36} />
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
            {hoverSeek && duration > 0 && (() => {
              const ms = hoverSeek.sec * 1000;
              const hoverCh = chapters.reduce(
                (acc, ch) =>
                  hoverSeek.sec >= (ch.StartPositionTicks || 0) / T ? ch : acc,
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
                const h = Math.round((trickplay.Height || trickplay.Width * 0.5625) * scale);
                const url =
                  "/jf/Videos/" +
                  item.Id +
                  "/Trickplay/" +
                  trickplay.width +
                  "/" +
                  tileIdx +
                  ".jpg" +
                  (info?.mediaSourceId
                    ? "?mediaSourceId=" + encodeURIComponent(info.mediaSourceId)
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
                    title={ch.Name || "Chapter " + (idx + 1)}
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
            <button title={paused ? "Play" : "Pause"} onClick={toggle}>
              {paused ? <Play fill="white" /> : <Pause fill="white" />}
            </button>
            <button title="Back 10 seconds" onClick={() => jump(time - 10)}>
              <RotateCcw />
            </button>
            <button title="Forward 10 seconds" onClick={() => jump(time + 10)}>
              <RotateCw />
            </button>
            <span>
              {clock(time)} / {clock(duration)}
            </span>
            <i />
            <button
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
            </button>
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
            {upcoming && (
              <button title="Next episode" onClick={() => exit(true)}>
                <SkipForward />
              </button>
            )}
            {Object.entries(menus).map(
              ([key, [label, Icon, current, options]]) => {
                const open = settings === key;
                return (
                  <div
                    className="track-picker"
                    key={key}
                    onBlur={(e) => {
                      if (open && !e.currentTarget.contains(e.relatedTarget))
                        menu(false);
                    }}
                  >
                    <button
                      title={label}
                      aria-label={label}
                      aria-expanded={open}
                      onClick={() => menu(open ? false : key)}
                    >
                      {boost && key === "speed" ? (
                        <strong>2x</strong>
                      ) : (
                        <Icon size={22} />
                      )}
                    </button>
                    {open && (
                      <div className="tracks" role="group" aria-label={label}>
                        <header>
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
                        {key === "audio" && (
                          <div className="sub-size-setting">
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
                        )}
                        {key === "sub" && (
                          <>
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
                                        updatePrefs({
                                          ...prefs,
                                          subColor: color,
                                        })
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
                                        (prefs.subBg ||
                                          "rgba(0, 0, 0, 0.72)") === bg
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
                                    Math.max(-5, Math.round((o - 0.25) * 100) / 100),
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
                          </>
                        )}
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
                              if (key === "fit") setZoom(1);
                              if (value === current) return;
                              if (key === "fit") setFit(value);
                              else if (key === "version") {
                                saveStreamPrefs(user.Id, item.Id, {
                                  mediaSourceId: value,
                                  audio: undefined,
                                  sub: undefined,
                                });
                                choose({
                                  ...choice,
                                  mediaSourceId: value,
                                  audio: undefined,
                                  sub: undefined,
                                  force: false,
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
                    )}
                  </div>
                );
              },
            )}
            <button
              title="Playback stats"
              aria-label="Playback stats"
              aria-pressed={showStats}
              onClick={() => setShowStats((v) => !v)}
            >
              <Activity />
            </button>
            {document.pictureInPictureEnabled && (
              <button
                title="Picture-in-Picture"
                aria-label="Picture-in-Picture"
                onClick={togglePip}
              >
                <PictureInPicture2 />
              </button>
            )}
            <button title="Fullscreen" onClick={fullscreen}>
              {full ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
