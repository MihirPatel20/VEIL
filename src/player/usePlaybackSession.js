import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { api, T, params } from "../services/api.js";
import { device, textTrack } from "./deviceProfile.js";
import { loadStreamPrefs, matchLanguageStream } from "./streamPrefs.js";

const ABR_LADDER = [2, 4, 8, 10];
const ABR_COOLDOWN_MS = 20000;
const ABR_MAX_SWITCHES = 4;
const STALL_WINDOW_MS = 30000;
const STALL_MIN_MS = 1500;

function snapDown(mbps) {
  for (let i = ABR_LADDER.length - 1; i >= 0; i--) {
    if (ABR_LADDER[i] <= mbps) return ABR_LADDER[i];
  }
  return ABR_LADDER[0];
}

function initialAutoRateMbps() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn) {
    if (conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g")
      return 2;
    if (conn.effectiveType === "3g") return 4;
    if (Number.isFinite(conn.downlink) && conn.downlink > 0) {
      return snapDown(conn.downlink * 0.7);
    }
  }
  return window.matchMedia?.("(max-width: 700px)").matches ? 8 : 10;
}

// A change in stream selection starts a new session. UI updates must not restart playback.
export function usePlaybackSession({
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
}) {
  const [choice, choose] = useState(() => {
      const saved = loadStreamPrefs(user.Id, item.Id);
      const cfg = userConfig || user.Configuration || {};
      if (cfg.RememberAudioSelections === false) delete saved.audio;
      if (cfg.RememberSubtitleSelections === false) delete saved.sub;
      Object.assign(saved, item.overrides);
      return {
        audio: saved.audio !== undefined ? Number(saved.audio) : undefined,
        sub:
          saved.sub !== undefined
            ? Number(saved.sub)
            : prefs.subs
              ? undefined
              : -1,
        mediaSourceId: saved.mediaSourceId || undefined,
        rate: prefs.rate,
        abrRate: null,
        force: false,
        decodeFailed: false,
      };
    }),
    [info, setInfo] = useState(null),
    [error, fail] = useState(""),
    [warning, warn] = useState(""),
    [loading, busy] = useState(true),
    [paused, pause] = useState(true),
    [time, tick] = useState(pos.current),
    [duration, length] = useState(item.RunTimeTicks / T || 0),
    [dataStats, setDataStats] = useState({
      bytes: 0,
      speedBps: 0,
      estimated: false,
    });

  const dataBytesRef = useRef(0);
  const lastSpeedSampleRef = useRef({ bytes: 0, at: 0 });

  const abrStateRef = useRef({
    switches: 0,
    lastSwitchAt: 0,
    stalls: [],
    lowBwCount: 0,
    lastPlayingAt: 0,
  });

  useEffect(() => {
    const v = video.current,
      a = new AbortController(),
      signal = a.signal;
    let hls,
      heartbeat,
      stallTimer,
      stallStartedAt = 0,
      netRetries = 0,
      mediaRetries = 0,
      networkDown = false,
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
    gate.current = null;

    const isAuto = !Number(choice.rate || 0);
    const activeRateMbps = isAuto
      ? (choice.abrRate ?? initialAutoRateMbps())
      : Number(choice.rate);

    const on = (event, fn) => v.addEventListener(event, fn, { signal });
    function bufferedAhead() {
      const t = v.currentTime;
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= t + 0.1 && v.buffered.end(i) > t) {
          return v.buffered.end(i) - t;
        }
      }
      return 0;
    }
    window.addEventListener(
      "online",
      () => {
        if (networkDown && hls && !stopped && !failed) {
          networkDown = false;
          netRetries = 0;
          warn("");
          hls.startLoad();
        }
      },
      { signal },
    );
    busy(true);
    fail("");
    warn("");

    function report(path) {
      if (!source || !session) return Promise.resolve();
      const data = {
        ItemId: item.Id,
        MediaSourceId: source.Id,
        PlaySessionId: session,
        CanSeek: true,
        PositionTicks: Math.round(pos.current * T),
        IsPaused: v.paused,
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
      gate.current?.cancel?.();
      clearTimeout(clickTimer.current);
      clearTimeout(stallTimer);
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

    function maybeSwitchAbr(nextMbps, reason) {
      if (!isAuto || stopped || failed || signal.aborted || leaving.current)
        return false;
      const st = abrStateRef.current;
      const now = performance.now();
      if (
        st.switches >= ABR_MAX_SWITCHES ||
        now - st.lastSwitchAt < ABR_COOLDOWN_MS ||
        nextMbps === activeRateMbps
      )
        return false;
      st.switches += 1;
      st.lastSwitchAt = now;
      st.stalls = [];
      st.lowBwCount = 0;
      warn(reason + " — switched quality to " + nextMbps + " Mbps.");
      choose({ ...choice, abrRate: nextMbps, audio, sub, force: true });
      return true;
    }

    function maybeStepDown(reason) {
      const idx = ABR_LADDER.indexOf(activeRateMbps);
      if (idx <= 0) return false;
      return maybeSwitchAbr(ABR_LADDER[idx - 1], reason);
    }

    function recover(reason) {
      if (signal.aborted || failed) return;
      failed = true;
      gate.current?.cancel?.();
      if (!choice.decodeFailed) {
        choose({ ...choice, force: true, decodeFailed: true });
        return;
      }
      busy(false);
      fail(reason);
      v.pause();
    }

    async function start() {
      const rateBps = (isAuto ? activeRateMbps : activeRateMbps) * 1000000;
      const nonDefaultAudio =
        choice.audio != null &&
        info?.audios?.length > 0 &&
        choice.audio !== info.audios[0].Index;
      const force =
        choice.force ||
        nonDefaultAudio ||
        (choice.sub >= 0 &&
          info?.subs.some((t) => t.Index === choice.sub && !textTrack(t)));
      const payload = {
        UserId: user.Id,
        DeviceProfile: device(rateBps, force),
        MaxStreamingBitrate: rateBps,
        StartTimeTicks: 0,
        MediaSourceId: choice.mediaSourceId,
        AudioStreamIndex: choice.audio,
        SubtitleStreamIndex: choice.sub,
        EnableDirectPlay: !force,
        EnableDirectStream: !force,
        EnableTranscoding: true,
        // Keep video stream copy (remux) unless decoding actually failed.
        AllowVideoStreamCopy: !choice.decodeFailed,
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
      source =
        (choice.mediaSourceId &&
          data.MediaSources?.find((x) => x.Id === choice.mediaSourceId)) ||
        data.MediaSources?.find(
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
      const cfg = userConfig || user.Configuration || {};
      const prefAudio = matchLanguageStream(
        audios,
        cfg.AudioLanguagePreference,
      );
      const prefSub =
        cfg.SubtitleMode === "Always" ||
        !cfg.SubtitleMode ||
        cfg.SubtitleMode === "Default"
          ? matchLanguageStream(subs, cfg.SubtitleLanguagePreference)
          : null;
      const defaultAudio =
        (cfg.PlayDefaultAudioTrack
          ? audios.find((t) => t.IsDefault)?.Index
          : prefAudio?.Index) ??
        source.DefaultAudioStreamIndex ??
        audios[0]?.Index;
      audio =
        choice.audio != null && audios.some((t) => t.Index === choice.audio)
          ? choice.audio
          : defaultAudio;
      sub =
        choice.sub === -1
          ? -1
          : choice.sub != null && subs.some((t) => t.Index === choice.sub)
            ? choice.sub
            : cfg.SubtitleMode === "None"
              ? -1
              : cfg.SubtitleMode === "OnlyForced" && prefs.subs
                ? (subs.find((t) => t.IsForced)?.Index ?? -1)
                : prefs.subs
                  ? (prefSub?.Index ?? source.DefaultSubtitleStreamIndex ?? -1)
                  : -1;
      const selected = subs.find((t) => t.Index === sub);
      const nonFirstAudio =
        audios.length > 1 && audio != null && audio !== audios[0].Index;
      const direct =
        source.SupportsDirectPlay &&
        !force &&
        (!source.Bitrate || source.Bitrate <= rateBps) &&
        (!selected || textTrack(selected)) &&
        !nonFirstAudio;
      // HTML5 <video> always plays track 0 on DirectPlay, so re-request with
      // force=true to lock Jellyfin's HLS remux/transcode to the chosen audio track.
      if (
        ((nonFirstAudio || (selected && !textTrack(selected))) && !force) ||
        (!direct && !source.TranscodingUrl && !choice.force)
      ) {
        choose({ ...choice, audio, sub, force: true });
        return;
      }
      method = direct ? "DirectPlay" : "Transcode";
      const videoStream = streams.find((x) => x.Type === "Video");
      const audioStream = audios.find((x) => x.Index === audio);
      setInfo({
        audios,
        subs,
        audio,
        sub,
        defaultAudio,
        method,
        container: source.Container,
        bitrate: source.Bitrate,
        effectiveRateMbps: activeRateMbps,
        abrAuto: isAuto,
        videoCodec: videoStream?.Codec,
        audioCodec: audioStream?.Codec,
        width: videoStream?.Width,
        height: videoStream?.Height,
        videoRange: videoStream?.VideoRangeType || videoStream?.VideoRange,
        fps: videoStream?.RealFrameRate || videoStream?.AverageFrameRate,
        mediaSourceId: source.Id,
        sources: data.MediaSources || [],
      });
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
        v.play().catch((e) => {
          if (signal.aborted || stopped) return;
          if (e.name === "NotAllowedError" || e.name === "AbortError") {
            busy(false);
            pause(true);
          } else recover("Unable to start playback.");
        });
      });

      on("timeupdate", () => {
        if (ready && !stopped && !v.seeking) {
          pos.current = v.currentTime;
          tick(pos.current);
        }
      });

      on("canplay", () => {
        if (!stopped && !failed) busy(false);
      });

      on("playing", () => {
        busy(false);
        pause(false);
        stallStartedAt = 0;
        clearTimeout(stallTimer);
        if (!abrStateRef.current.lastPlayingAt) {
          abrStateRef.current.lastPlayingAt = performance.now();
        }
        if (!started && !stopped) {
          started = true;
          report("");
          heartbeat = setInterval(progress, 10000);
        } else progress();
      });

      on("pause", () => {
        if (!v.paused) return;
        pause(true);
        stallStartedAt = 0;
        clearTimeout(stallTimer);
        progress();
      });

      on("seeking", () => {
        if (!stopped && !failed) busy(true);
      });

      on("seeked", () => {
        pos.current = v.currentTime;
        tick(pos.current);
        stallStartedAt = 0;
        clearTimeout(stallTimer);
        progress();
        busy(false);
      });

      on("waiting", () => {
        if (v.paused || stopped || failed || !started || v.seeking || v.ended)
          return;
        if (networkDown && bufferedAhead() < 0.75) {
          recover("Connection lost. Check your network and retry.");
          return;
        }
        busy(true);
        if (!stallStartedAt) {
          stallStartedAt = performance.now();
          clearTimeout(stallTimer);
          stallTimer = setTimeout(() => {
            if (stopped || failed || v.paused || v.seeking || !stallStartedAt)
              return;
            const now = performance.now();
            const st = abrStateRef.current;
            st.stalls = st.stalls.filter((t) => now - t < STALL_WINDOW_MS);
            st.stalls.push(now);
            if (st.stalls.length >= 2) {
              maybeStepDown("Buffering detected");
            }
          }, STALL_MIN_MS);
        }
      });

      on("error", () =>
        recover("Video decoding failed. Check Jellyfin playback settings."),
      );

      if (direct) {
        const estBytesPerSec = source.Bitrate ? source.Bitrate / 8 : 0;
        let lastPos = pos.current;
        const estTimer = setInterval(() => {
          if (stopped || failed || v.paused || !estBytesPerSec) return;
          const delta = Math.max(0, v.currentTime - lastPos);
          lastPos = v.currentTime;
          if (delta > 0 && delta < 5) {
            dataBytesRef.current += delta * estBytesPerSec;
            setDataStats({
              bytes: dataBytesRef.current,
              speedBps: estBytesPerSec,
              estimated: true,
            });
          }
        }, 1000);
        signal.addEventListener("abort", () => clearInterval(estTimer));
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
          hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            startFragPrefetch: true,
            maxBufferLength: 30,
            maxMaxBufferLength: 60,
            backBufferLength: 30,
            maxBufferHole: 0.5,
            nudgeMaxRetry: 5,
            fragLoadingMaxRetry: 4,
            manifestLoadingMaxRetry: 3,
            levelLoadingMaxRetry: 3,
          });
          hls.on(Hls.Events.FRAG_LOADED, (_, data) => {
            const loadedBytes =
              data?.frag?.stats?.loaded ||
              data?.payload?.byteLength ||
              0;
            if (loadedBytes > 0) {
              dataBytesRef.current += loadedBytes;
              const now = performance.now();
              const prev = lastSpeedSampleRef.current;
              const dt = (now - prev.at) / 1000;
              if (!prev.at) {
                lastSpeedSampleRef.current = {
                  bytes: dataBytesRef.current,
                  at: now,
                };
              } else if (dt >= 0.8) {
                const speedBps = Math.max(
                  0,
                  (dataBytesRef.current - prev.bytes) / dt,
                );
                lastSpeedSampleRef.current = {
                  bytes: dataBytesRef.current,
                  at: now,
                };
                setDataStats({
                  bytes: dataBytesRef.current,
                  speedBps,
                  estimated: false,
                });
              }
            }
            if (!isAuto || !started || stopped || failed) return;
            const bw = hls.bandwidthEstimate;
            if (!Number.isFinite(bw) || bw <= 0) return;
            const st = abrStateRef.current;
            const targetBps = activeRateMbps * 1000000;
            if (bw < targetBps * 1.15) {
              st.lowBwCount += 1;
              if (st.lowBwCount >= 3) {
                maybeStepDown("Slow connection");
              }
            } else {
              st.lowBwCount = 0;
              const idx = ABR_LADDER.indexOf(activeRateMbps);
              const nextRung =
                idx >= 0 && idx < ABR_LADDER.length - 1
                  ? ABR_LADDER[idx + 1]
                  : null;
              const now = performance.now();
              if (
                nextRung &&
                st.stalls.length === 0 &&
                now - Math.max(st.lastSwitchAt, st.lastPlayingAt) > 60000 &&
                bw > nextRung * 1000000 * 2
              ) {
                maybeSwitchAbr(nextRung, "Connection improved");
              }
            }
          });
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (!data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              if (netRetries < 2) {
                netRetries += 1;
                hls.startLoad();
                return;
              }
              // Keep playing whatever is already buffered in RAM before failing.
              if (bufferedAhead() > 1.5) {
                networkDown = true;
                warn("Connection lost — playing buffered video.");
                return;
              }
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
              mediaRetries += 1;
              hls.recoverMediaError();
              return;
            }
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

  return {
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
  };
}
