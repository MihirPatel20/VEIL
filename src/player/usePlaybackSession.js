import { useEffect, useState } from "react";
import Hls from "hls.js";
import { api, T, params } from "../services/api.js";
import { device, textTrack } from "./deviceProfile.js";
import { loadStreamPrefs, matchLanguageStream } from "./streamPrefs.js";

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
        force: false,
      };
    }),
    [info, setInfo] = useState(null),
    [error, fail] = useState(""),
    [warning, warn] = useState(""),
    [loading, busy] = useState(true),
    [paused, pause] = useState(true),
    [time, tick] = useState(pos.current),
    [duration, length] = useState(item.RunTimeTicks / T || 0);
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
        nonDefaultAudio =
          choice.audio != null &&
          info?.audios?.length > 0 &&
          choice.audio !== info.audios[0].Index,
        force =
          choice.force ||
          nonDefaultAudio ||
          (choice.sub >= 0 &&
            info?.subs.some((t) => t.Index === choice.sub && !textTrack(t)));
      const payload = {
        UserId: user.Id,
        DeviceProfile: device(rate, force),
        MaxStreamingBitrate: rate,
        StartTimeTicks: 0,
        MediaSourceId: choice.mediaSourceId,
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
        cfg.SubtitleMode !== "None"
          ? matchLanguageStream(subs, cfg.SubtitleLanguagePreference)
          : null;
      const defaultAudio =
        prefAudio?.Index ?? source.DefaultAudioStreamIndex ?? audios[0]?.Index;
      audio =
        choice.audio != null && audios.some((t) => t.Index === choice.audio)
          ? choice.audio
          : defaultAudio;
      sub =
        choice.sub === -1
          ? -1
          : choice.sub != null && subs.some((t) => t.Index === choice.sub)
            ? choice.sub
            : prefs.subs
              ? (prefSub?.Index ?? source.DefaultSubtitleStreamIndex ?? -1)
              : -1;
      const selected = subs.find((t) => t.Index === sub);
      const nonFirstAudio =
        audios.length > 1 && audio != null && audio !== audios[0].Index;
      const direct =
        source.SupportsDirectPlay &&
        !force &&
        (!source.Bitrate || source.Bitrate <= rate) &&
        (!selected || textTrack(selected)) &&
        !nonFirstAudio;
      // HTML5 <video> always plays track 0 on DirectPlay, so re-request with
      // force=true to lock Jellyfin's HLS transcode to the chosen non-first audio track.
      if (
        (nonFirstAudio && !force) ||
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
  };
}
