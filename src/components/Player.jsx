import React, { useRef, useState, useEffect, useEffectEvent } from "react";
import Hls from "hls.js";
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
} from "lucide-react";
import { api, T, clock, position, title, params } from "../services/api";

function device(rate, force) {
  return {
    Name: "VEIL Desktop",
    MaxStreamingBitrate: rate,
    MaxStaticBitrate: rate,
    DirectPlayProfiles: force
      ? []
      : [
          {
            Type: "Video",
            Container: "mp4,m4v",
            VideoCodec: "h264",
            AudioCodec: "aac,mp3",
          },
          {
            Type: "Video",
            Container: "webm",
            VideoCodec: "vp8,vp9",
            AudioCodec: "opus,vorbis",
          },
        ],
    TranscodingProfiles: [
      {
        Type: "Video",
        Container: "ts",
        Protocol: "hls",
        Context: "Streaming",
        VideoCodec: "h264",
        AudioCodec: "aac",
        MaxAudioChannels: "2",
        MinSegments: 2,
        SegmentLength: 4,
        BreakOnNonKeyFrames: true,
      },
    ],
    CodecProfiles: [
      {
        Type: "Video",
        Codec: "h264",
        Conditions: [
          {
            Condition: "LessThanEqual",
            Property: "VideoBitDepth",
            Value: "8",
            IsRequired: false,
          },
        ],
      },
    ],
    SubtitleProfiles: [
      ...[
        "vtt",
        "webvtt",
        "srt",
        "subrip",
        "ass",
        "ssa",
        "ttml",
        "mov_text",
      ].map((Format) => ({ Format, Method: "External" })),
      ...["pgssub", "dvdsub", "dvbsub", "hdmv_pgs_subtitle"].map((Format) => ({
        Format,
        Method: "Encode",
      })),
    ],
  };
}
const textTrack = (t) =>
  t &&
  (t.IsTextSubtitleStream ??
    /^(webvtt|vtt|srt|subrip|ass|ssa|ttml|mov_text)$/i.test(t.Codec));
export default function Player({ item, user, prefs, restart, close, next }) {
  const video = useRef(),
    root = useRef(),
    pos = useRef(restart ? 0 : position(item)),
    finish = useRef(() => Promise.resolve()),
    timer = useRef(),
    clickTimer = useRef(),
    gate = useRef(null),
    leaving = useRef(false);
  const [choice, choose] = useState({
      audio: undefined,
      sub: prefs.subs ? undefined : -1,
      rate: prefs.rate,
      force: false,
    }),
    [info, setInfo] = useState(null),
    [error, fail] = useState(""),
    [warning, warn] = useState(""),
    [loading, busy] = useState(true),
    [paused, pause] = useState(true),
    [time, tick] = useState(pos.current),
    [duration, length] = useState(item.RunTimeTicks / T || 0),
    [volume, loud] = useState(1),
    [full, screen] = useState(false),
    [settings, menu] = useState(false),
    [visible, show] = useState(true),
    [upcoming, queue] = useState(null),
    [speed, pace] = useState(1);
  const displayKey = "aether.display." + user.Id;
  const [fit, setFit] = useState(() => {
    try {
      const saved = localStorage.getItem(displayKey);
      if (["cover", "fill"].includes(saved)) return saved;
    } catch {}
    return "contain";
  });
  useEffect(() => {
    try {
      localStorage.setItem(displayKey, fit);
    } catch {}
  }, [fit, displayKey]);
  const [zoom, setZoom] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [locked, setLocked] = useState(false);
  const [boost, setBoost] = useState(false);
  const fingers = useRef(new Map()),
    pinch = useRef(null);
  function feedback(text, delay = 700) {
    clearTimeout(hintTimer.current);
    setHint(text);
    hintTimer.current = setTimeout(() => setHint(""), delay);
  }
  function distance() {
    const [a, b] = fingers.current.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  const [meter, setMeter] = useState(null);
  const meterTimer = useRef();
  function applyLevel(a) {
    if (a.left) {
      setBrightness(a.light);
      setMeter("Brightness");
      return;
    }
    const media = a.media;
    try {
      if (media.volume !== a.volume) media.volume = a.volume;
      if (Math.abs(media.volume - a.volume) > 0.01)
        throw new Error("Device volume only");
      if (media.muted !== (a.volume === 0)) media.muted = a.volume === 0;
      loud(media.muted ? 0 : media.volume);
      setMeter("Volume");
    } catch {
      setMeter(null);
      feedback("Use device volume buttons", 2000);
    }
  }

  function beginSlider(e) {
    if (press.current || e.button !== 0) return;
    const node = e.currentTarget;
    if (!e.nativeTouch) node.setPointerCapture(e.pointerId);
    clearTimeout(meterTimer.current);
    lastTap.current = null;
    const a = (press.current = {
      id: e.pointerId,
      media: video.current,
      left: meter === "Brightness",
      light: brightness,
      volume,
      swipe: true,
      lastY: e.clientY,
      slider: true,
    });
    fingers.current.set(a.id, { x: e.clientX, y: e.clientY });
  }
  function sliderKey(e) {
    const values = {
      ArrowUp: level + 0.01,
      ArrowDown: level - 0.01,
      Home: 0,
      End: 1,
    };
    if (!Object.hasOwn(values, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const value = Math.min(1, Math.max(0, values[e.key]));
    applyLevel({
      media: video.current,
      left: meter === "Brightness",
      light: value,
      volume: value,
    });
    clearTimeout(meterTimer.current);
    meterTimer.current = setTimeout(() => setMeter(null), 1800);
  }
  function touchMove(e) {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && fingers.current.size === 2) {
      const scale = Math.min(
        2,
        Math.max(1, (pinch.current.scale * distance()) / pinch.current.start),
      );
      setZoom(scale);
      feedback("Zoom " + Math.round(scale * 100) + "%");
      return;
    }
    const a = press.current;
    if (!a || a.id !== e.pointerId) return;
    const dx = e.clientX - a.x,
      dy = e.clientY - a.y;
    if (!a.swipe) {
      if (Math.hypot(dx, dy) < 4) return;
      clearTimeout(a.timer);
      lastTap.current = null;
      if (Math.abs(dy) < 4 || Math.abs(dy) < Math.abs(dx) * 0.75) {
        a.moved = true;
        return;
      }
      if (a.boost) {
        a.media.playbackRate = a.rate;
        a.boost = false;
        setBoost(false);
      }
      clearTimeout(meterTimer.current);
      a.swipe = true;
      a.lastY = a.y;
    }
    // Integrate each movement so reversing at either limit responds immediately.
    // Both surfaces use the initial touch as the handle: 2 CSS pixels per percent.
    const delta = (a.lastY - e.clientY) / 200;
    if (delta === 0) return;
    a.lastY = e.clientY;
    const key = a.left ? "light" : "volume";
    a[key] = Math.max(0, Math.min(1, a[key] + delta));
    applyLevel(a);
  }
  function resetTouches() {
    fingers.current.clear();
    pinch.current = null;
    suppressMouse.current = performance.now() + 700;
    cancelPress();
    lastTap.current = null;
  }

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
  const [hint, setHint] = useState("");
  const press = useRef(null),
    lastTap = useRef(null),
    hintTimer = useRef(),
    suppressMouse = useRef(0);

  function cancelPress() {
    const active = press.current;
    if (!active) return;
    clearTimeout(active.timer);
    if (active.swipe || active.levelHold) {
      meterTimer.current = setTimeout(() => setMeter(null), 1500);
    }
    if (active.boost) {
      active.media.playbackRate = active.rate;
      setBoost(false);
    }
    press.current = null;
  }
  useEffect(() => {
    function reset() {
      resetTouches();
    }
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      reset();
      clearTimeout(meterTimer.current);
      clearTimeout(hintTimer.current);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  // Follow the original finger across overlays and React renders. Mobile browsers
  // may drop pointer capture on video elements while the touch is still active.
  const routeTouch = useEffectEvent((event) => {
    const start = event.type === "touchstart";
    const target = event.target.closest?.("video,.level-meter");
    if (start && (!target || !root.current?.contains(target))) return;
    for (const touch of event.changedTouches) {
      const id = "touch-" + touch.identifier;
      if (!start && !fingers.current.has(id)) continue;
      if (event.cancelable) event.preventDefault();
      const point = {
        nativeTouch: true,
        pointerType: "touch",
        pointerId: id,
        button: 0,
        clientX: touch.clientX,
        clientY: touch.clientY,
        currentTarget: video.current,
      };
      if (start) {
        wake();
        if (target.matches(".level-meter") && !fingers.current.size)
          beginSlider({ ...point, currentTarget: target });
        else touchStart(point);
      } else if (event.type === "touchmove") touchMove(point);
      else if (event.type === "touchend") touchEnd(point);
      else resetTouches();
    }
  });
  useEffect(() => {
    const listener = (event) => routeTouch(event);
    const types = ["touchstart", "touchmove", "touchend", "touchcancel"];
    for (const type of types)
      window.addEventListener(type, listener, {
        capture: true,
        passive: false,
      });
    return () => {
      for (const type of types)
        window.removeEventListener(type, listener, true);
    };
  }, []);
  function touchStart(e) {
    if (e.pointerType !== "touch") return;
    suppressMouse.current = Infinity;
    cancelPress();
    if (locked || settings) {
      menu(false);
      lastTap.current = null;
      return;
    }
    const media = e.currentTarget;
    if (!e.nativeTouch) media.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size > 1) {
      lastTap.current = null;
      setMeter(null);
      if (fingers.current.size === 2)
        pinch.current = { start: distance(), scale: zoom };
      return;
    }
    const bounds = media.parentElement.getBoundingClientRect();
    const fraction = (e.clientX - bounds.left) / bounds.width;
    const active = {
      fraction,
      left: fraction < 0.5,
      light: brightness,
      volume: media.muted ? 0 : media.volume,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      media,
      start: performance.now(),
    };
    press.current = active;
    clearTimeout(meterTimer.current);
    active.levelHold = true;
    setMeter(active.left ? "Brightness" : "Volume");
    if (fraction < 0.15 || fraction > 0.85) return;
    active.timer = setTimeout(() => {
      lastTap.current = null;
      if (media.paused) return;
      setMeter(null);
      active.rate = media.playbackRate;
      active.boost = true;
      media.playbackRate = 2;
      clearTimeout(hintTimer.current);
      setHint("");
      setBoost(true);
    }, 450);
  }
  function touchEnd(e) {
    if (e.pointerType !== "touch" && !press.current?.slider) return;
    suppressMouse.current = performance.now() + 700;
    if (press.current?.id === e.pointerId && !press.current.boost) touchMove(e);
    fingers.current.delete(e.pointerId);
    pinch.current = null;
    const active = press.current;
    if (!active || active.id !== e.pointerId) return;
    cancelPress();
    const now = performance.now();
    if (
      active.moved ||
      active.swipe ||
      active.boost ||
      now - active.start > 350
    )
      return;
    setMeter(null);
    const fraction = active.fraction;
    const side = fraction < 0.4 ? -1 : fraction > 0.6 ? 1 : 0;
    const last = lastTap.current;
    if (last?.side === side && now - last.at < 330) {
      lastTap.current = null;
      if (!side) {
        toggle();
        return;
      }
      jump(video.current.currentTime + side * 10);
      feedback(side > 0 ? "+10s" : "-10s");
    } else lastTap.current = { side, at: now };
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
      releaseOrientation();
    };
  }, []);
  useEffect(() => {
    function keys(e) {
      if (locked) {
        if (e.key === "Escape") setLocked(false);
        return;
      }
      if (e.key === " " && e.target.closest(".tracks")) return;
      if (e.target.matches("select,input") && e.key !== "Escape") return;
      const v = video.current;
      switch (e.key.toLowerCase()) {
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
          if (settings) menu(false);
          else if (!document.fullscreenElement) exit();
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
  useEffect(() => {
    const v = video.current,
      a = new AbortController(),
      signal = a.signal;
    let hls,
      heartbeat,
      started = false,
      stopped = false,
      source,
      session,
      method,
      audio,
      sub,
      ready = false,
      stopPromise,
      failed = false;
    const on = (event, fn) => v.addEventListener(event, fn, { signal });
    busy(true);
    fail("");
    warn("");
    // Keep a single pending buffer check per playback session.
    let stalls = 0;
    function bufferedAhead() {
      const t = v.currentTime;
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= t + 0.1 && v.buffered.end(i) > t)
          return v.buffered.end(i) - t;
      }
      return 0;
    }
    function waitForBuffer(seconds) {
      if (
        gate.current ||
        stopped ||
        failed ||
        signal.aborted ||
        leaving.current
      )
        return;
      const began = performance.now();
      busy(true);
      pause(false);
      const token = {
        cancel() {
          clearInterval(token.timer);
          if (gate.current === token) gate.current = null;
        },
      };
      gate.current = token;
      if (!v.paused) v.pause();
      const check = () => {
        if (stopped || failed || signal.aborted || leaving.current)
          return token.cancel();
        const needed = Math.min(
          seconds,
          Math.max(0, v.duration - v.currentTime - 0.15),
        );
        if (
          performance.now() - began < 8000 &&
          (v.seeking || v.readyState < 3 || bufferedAhead() < needed)
        )
          return;
        token.cancel();
        v.play().catch((e) => {
          if (signal.aborted || stopped) return;
          if (e.name === "NotAllowedError" || e.name === "AbortError") {
            busy(false);
            pause(true);
          } else recover("Unable to start playback.");
        });
      };
      token.timer = setInterval(check, 150);
      check();
    }
    function report(path) {
      const data = {
        ItemId: item.Id,
        MediaSourceId: source.Id,
        PlaySessionId: session,
        CanSeek: true,
        PositionTicks: Math.round(pos.current * T),
        IsPaused: v.paused && !gate.current,
        IsMuted: v.muted,
        VolumeLevel: Math.round(v.volume * 100),
        AudioStreamIndex: audio,
        SubtitleStreamIndex: sub,
        PlayMethod: method,
        PlaybackRate: v.playbackRate,
      };
      return api("/Sessions/Playing" + path, {}, "POST", data).catch(() => {
        if (!signal.aborted) warn("Jellyfin could not save playback progress.");
      });
    }
    function progress() {
      if (started && !stopped) report("/Progress");
    }
    function stop() {
      if (stopped) return stopPromise;
      stopped = true;
      gate.current?.cancel();
      clearTimeout(clickTimer.current);
      clearInterval(heartbeat);
      const operations = [];
      if (started) operations.push(report("/Stopped"));
      if (method === "Transcode" && session)
        operations.push(
          api(
            "/Videos/ActiveEncodings",
            { playSessionId: session },
            "DELETE",
          ).catch(() => {}),
        );
      stopPromise = Promise.all(operations);
      return stopPromise;
    }
    finish.current = stop;
    function recover(reason) {
      if (signal.aborted || failed) return;
      failed = true;
      gate.current?.cancel();
      if (!choice.force && method === "DirectPlay") {
        choose({ ...choice, force: true });
        return;
      }
      busy(false);
      fail(reason);
      v.pause();
    }
    async function start() {
      const rate = (choice.rate || 160) * 1000000,
        force =
          choice.force ||
          choice.audio != null ||
          (choice.sub >= 0 &&
            info?.subs.some((t) => t.Index === choice.sub && !textTrack(t)));
      const payload = {
        UserId: user.Id,
        DeviceProfile: device(rate, force),
        MaxStreamingBitrate: rate,
        StartTimeTicks: 0,
        AudioStreamIndex: choice.audio,
        SubtitleStreamIndex: choice.sub,
        EnableDirectPlay: !force,
        EnableDirectStream: !force,
        EnableTranscoding: true,
        AllowVideoStreamCopy: !choice.force,
        AllowAudioStreamCopy: !force,
        IsPlayback: true,
      };
      const data = await api(
        "/Items/" + item.Id + "/PlaybackInfo",
        { userId: user.Id },
        "POST",
        payload,
        signal,
      );
      if (signal.aborted) return;
      session = data.PlaySessionId;
      source = data.MediaSources?.find(
        (x) => x.SupportsDirectPlay || x.TranscodingUrl,
      );
      if (!source)
        throw Error(
          data.ErrorCode ||
            "No playable stream. Check server transcoding permissions.",
        );
      const streams = source.MediaStreams || [],
        audios = streams.filter((x) => x.Type === "Audio"),
        subs = streams.filter((x) => x.Type === "Subtitle");
      audio =
        choice.audio ?? source.DefaultAudioStreamIndex ?? audios[0]?.Index;
      sub = choice.sub ?? source.DefaultSubtitleStreamIndex ?? -1;
      const selected = subs.find((t) => t.Index === sub);
      const direct =
        source.SupportsDirectPlay &&
        !force &&
        (!source.Bitrate || source.Bitrate <= rate) &&
        (!selected || textTrack(selected)) &&
        (!audios.length || audio === audios[0].Index);
      if (!direct && !source.TranscodingUrl && !choice.force) {
        choose({ ...choice, audio, sub, force: true });
        return;
      }
      method = direct ? "DirectPlay" : "Transcode";
      setInfo({ audios, subs, audio, sub, method });
      if (textTrack(selected)) {
        const tr = document.createElement("track");
        tr.kind = "subtitles";
        tr.label = selected.DisplayTitle || "Subtitles";
        tr.default = true;
        tr.src =
          "/jf/Videos/" +
          item.Id +
          "/" +
          source.Id +
          "/Subtitles/" +
          sub +
          "/Stream.vtt";
        tr.onerror = () => {
          if (!signal.aborted)
            warn("Subtitle conversion failed. Try another track.");
        };
        v.append(tr);
        tr.track.mode = "showing";
      }
      on("loadedmetadata", () => {
        if (ready) return;
        ready = true;
        const total = Number.isFinite(v.duration)
          ? v.duration
          : item.RunTimeTicks / T;
        length(total || 0);
        if (pos.current > 0 && pos.current < total) v.currentTime = pos.current;
        v.playbackRate = speed;
        waitForBuffer(3);
      });
      on("timeupdate", () => {
        if (ready && !stopped && !v.seeking) {
          pos.current = v.currentTime;
          tick(pos.current);
        }
      });
      on("playing", () => {
        busy(false);
        pause(false);
        if (!started && !stopped) {
          started = true;
          report("");
          heartbeat = setInterval(progress, 10000);
        } else progress();
      });
      on("pause", () => {
        if (gate.current || !v.paused) return;
        pause(true);
        progress();
      });
      on("seeked", () => {
        pos.current = v.currentTime;
        tick(pos.current);
        progress();
        busy(false);
      });
      on("waiting", () => {
        if (v.paused || stopped || failed) return;
        busy(true);
        if (started && !v.seeking && bufferedAhead() < 0.25 && !v.ended)
          waitForBuffer(Math.min(12, 5 + 2 * stalls++));
      });
      on("error", () =>
        recover("Video decoding failed. Check Jellyfin playback settings."),
      );
      if (direct) {
        v.src =
          "/jf/Videos/" +
          item.Id +
          "/stream?" +
          params({
            static: true,
            mediaSourceId: source.Id,
            playSessionId: session,
          });
      } else {
        const url = source.TranscodingUrl;
        if (!url)
          throw Error(
            "Jellyfin did not provide a transcoding URL. Check playback permissions.",
          );
        if (Hls.isSupported()) {
          hls = new Hls({ maxBufferLength: 35, enableWorker: true });
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal)
              recover(
                "Stream interrupted (" +
                  data.details +
                  "). Check Jellyfin transcoding logs.",
              );
          });
          hls.loadSource(new URL(url, location.href).href);
          hls.attachMedia(v);
        } else if (v.canPlayType("application/vnd.apple.mpegurl")) v.src = url;
        else throw Error("This browser does not support HLS.");
      }
    }
    start().catch((e) => {
      if (!signal.aborted) {
        busy(false);
        fail(e.message);
      }
    });
    return () => {
      stop();
      a.abort();
      hls?.destroy();
      v.pause();
      v.replaceChildren();
      v.removeAttribute("src");
      v.load();
    };
  }, [choice]);
  function select(k, value) {
    choose({ ...choice, [k]: Number(value), force: false });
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
      [0, 2, 4, 8, 12, 20, 40, 80].map((n) => [
        n,
        n ? n + " Mbps" : "Original preferred",
      ]),
    ],
    speed: [
      "Playback speed",
      Gauge,
      speed,
      [0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => [n, n + "×"]),
    ],
  };
  const level = meter === "Brightness" ? brightness : volume;
  const percent = Math.round(level * 100);
  const controls = !!hint || boost || paused || visible || settings || error;
  return (
    <div
      className={"player " + (controls ? "" : "hide")}
      ref={root}
      onMouseMove={wake}
      onPointerDown={(e) => {
        wake();
        if (!e.target.closest(".track-picker,video")) menu(false);
      }}
    >
      <div className={"view-frame" + (locked ? " locked" : "")}>
        <video
          ref={video}
          style={{
            objectFit: fit,
            transform: "scale(" + zoom + ")",
          }}
          onContextMenu={(e) => {
            if (performance.now() < suppressMouse.current) e.preventDefault();
          }}
          onPause={() => {
            if (press.current?.boost) cancelPress();
          }}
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
            onKeyDown={sliderKey}
            onPointerDown={(e) => {
              if (e.pointerType !== "touch") beginSlider(e);
            }}
            onPointerMove={touchMove}
            onPointerUp={touchEnd}
            onPointerCancel={(e) => {
              if (press.current?.id === e.pointerId) resetTouches();
            }}
            onLostPointerCapture={(e) => {
              if (press.current?.id === e.pointerId) resetTouches();
            }}
            onContextMenu={(e) => e.preventDefault()}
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
                              else if (key === "speed") {
                                pace(value);
                                video.current.playbackRate = value;
                              } else select(key, value);
                            }}
                          >
                            {name}
                            {value === current && <Check size={17} />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              },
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
