import assert from "node:assert/strict";
import {
  streamLanguage,
  subtitleKind,
  languageOrder,
  resolveTracks,
  prepareTracks,
  confirmTracks,
  changeTrackPreference,
  preferenceScope,
  trackOverride,
} from "../src/player/languagePrefs.mjs";
const audio = (Index, DisplayTitle, extra = {}) => ({
  Type: "Audio",
  Index,
  DisplayTitle,
  ...extra,
});
const sub = (Index, DisplayTitle, extra = {}) => ({
  Type: "Subtitle",
  Index,
  DisplayTitle,
  ...extra,
});
const source = (Id, MediaStreams) => ({ Id, MediaStreams });
const episode = (Id, MediaSources, SeriesId = "anime") => ({
  Id,
  SeriesId,
  Type: "Episode",
  MediaSources,
});
const first = episode("ep1", [
  source("v1", [
    audio(1, "Japanese OPUS Stereo", { IsDefault: true }),
    audio(2, "English OPUS Stereo [ADV]"),
    audio(3, "English OPUS Stereo [Bandai]"),
    sub(4, "English Signs & Songs"),
    sub(5, "English Full"),
    sub(6, "Hindi SDH"),
  ]),
]);
const second = episode("ep2", [
  source("v2", [
    audio(11, "Hindi AAC"),
    audio(12, "English AAC [ADV]"),
    audio(13, "English AAC [Bandai]"),
    audio(14, "Japanese AAC"),
    sub(21, "English Full"),
    sub(22, "English Signs & Songs"),
    sub(23, "Hindi SDH"),
  ]),
]);
const third = episode("ep3", [
  source("v3", [audio(30, "Japanese AAC"), sub(31, "English Full")]),
]);
const cfg = {
  PlayDefaultAudioTrack: true,
  AudioLanguagePreference: "eng",
  SubtitleMode: "Always",
};
let prefs = {
  subs: true,
  languageOrder: { audio: ["en", "ja", "hi"], sub: ["en", "hi", "ja"] },
};
assert.equal(
  streamLanguage(audio(1, "English OPUS [ADV]", { Language: "und" })),
  "en",
);
assert.equal(streamLanguage(audio(1, "English", { Language: "jpn" })), "ja");
assert.equal(
  streamLanguage(audio(1, "Japanese AAC", { Language: "ja-JP" })),
  "ja",
);
assert.equal(streamLanguage(audio(1, "EN AAC 2.0")), "en");
assert.equal(streamLanguage(audio(1, "Hindi AAC 2.0")), "hi");
assert.equal(streamLanguage(audio(1, "French English")), null);
assert.equal(streamLanguage(audio(1, "Englishman commentary")), null);
assert.equal(subtitleKind(sub(1, "English Signs & Songs")), "signs");
assert.equal(subtitleKind(sub(1, "English SDH")), "sdh");
assert.deepEqual(
  languageOrder({}, { AudioLanguagePreference: "hin" }, "audio"),
  ["hi", "en", "ja"],
);
assert.equal(prepareTracks(first, prefs, cfg).audio, 2);
assert.equal(prepareTracks(first, prefs, cfg).sub, 5);
prefs = changeTrackPreference(
  prefs,
  first,
  "audio",
  first.MediaSources[0].MediaStreams[2],
);
prefs = changeTrackPreference(
  prefs,
  first,
  "sub",
  first.MediaSources[0].MediaStreams[3],
);
assert.deepEqual(Object.keys(prefs.trackPreferences), ["series:anime"]);
assert.equal(prepareTracks(second, prefs, cfg).audio, 13);
assert.equal(prepareTracks(second, prefs, cfg).sub, 22);
assert.equal(prepareTracks(third, prefs, cfg).audio, 30);
assert.equal(prepareTracks(second, prefs, cfg).audio, 13); // fallback never changes the preference
assert.equal(prepareTracks(second, { ...prefs, subs: false }, cfg).sub, 22); // show override wins
const cached = prepareTracks(second, prefs, cfg);
assert.equal(
  confirmTracks(second.MediaSources[0], second, prefs, cfg, cached),
  cached,
);
const moved = source(
  "v2",
  second.MediaSources[0].MediaStreams.map((s) => ({
    ...s,
    Index: s.Index + 100,
  })),
);
assert.equal(confirmTracks(moved, second, prefs, cfg, cached).audio, 113);
prefs = changeTrackPreference(prefs, second, "sub", undefined);
assert.equal(prepareTracks(first, prefs, cfg).sub, -1);
assert.equal(prepareTracks(second, prefs, cfg).sub, -1);
assert.equal(preferenceScope({ Type: "Episode", Id: "orphan" }), null);
assert.equal(
  changeTrackPreference(
    prefs,
    { Type: "Episode", Id: "orphan" },
    "sub",
    undefined,
  ),
  prefs,
);
const movie = { Id: "movie", Type: "Movie", MediaSources: first.MediaSources };
assert.equal(prepareTracks(movie, prefs, cfg).sub, 5);
prefs = changeTrackPreference(prefs, movie, "sub", undefined);
assert.equal(prepareTracks(movie, prefs, cfg).sub, -1);
prefs = changeTrackPreference(prefs, first, "reset");
assert.deepEqual(trackOverride(prefs, second), {});
assert.equal(prepareTracks(second, prefs, cfg).audio, 12);
assert.equal(prepareTracks(second, prefs, cfg).sub, 21);
assert.equal(
  prepareTracks(
    second,
    {
      ...prefs,
      languageOrder: { audio: ["hi", "ja", "en"], sub: ["hi", "en"] },
    },
    cfg,
  ).audio,
  11,
);
assert.equal(
  prepareTracks(first, { ...prefs, subtitleMode: "None" }, cfg).sub,
  -1,
);
assert.equal(
  resolveTracks(
    source("v", [audio(1, "French", { IsDefault: true }), audio(2, "German")]),
    movie,
    prefs,
    cfg,
  ).audio,
  1,
);
console.log(
  "Language normalization, ranked fallbacks, series/movie overrides, reset and cached source reconciliation passed.",
);
