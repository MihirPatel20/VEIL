export const LANGUAGES = [
  ["en", "English", "eng"],
  ["ja", "Japanese", "jpn", "日本語"],
  ["hi", "Hindi", "hin", "हिन्दी", "हिंदी"],
  ["ml", "Malayalam", "mal", "മലയാളം"],
  ["ta", "Tamil", "tam", "தமிழ்"],
  ["te", "Telugu", "tel", "తెలుగు"],
  ["kn", "Kannada", "kan", "ಕನ್ನಡ"],
  ["bn", "Bengali", "ben", "বাংলা"],
  ["mr", "Marathi", "mar"],
  ["gu", "Gujarati", "guj"],
  ["pa", "Punjabi", "pan"],
  ["ko", "Korean", "kor", "한국어"],
  ["zh", "Chinese", "zho", "chi", "Mandarin", "Cantonese", "中文"],
  ["es", "Spanish", "spa", "Español"],
  ["fr", "French", "fra", "fre", "Français"],
  ["de", "German", "deu", "ger", "Deutsch"],
  ["it", "Italian", "ita"],
  ["pt", "Portuguese", "por"],
  ["ru", "Russian", "rus", "Русский"],
  ["ar", "Arabic", "ara"],
  ["tr", "Turkish", "tur"],
  ["id", "Indonesian", "ind"],
  ["th", "Thai", "tha"],
  ["vi", "Vietnamese", "vie"],
  ["nl", "Dutch", "nld", "dut"],
  ["pl", "Polish", "pol"],
  ["sv", "Swedish", "swe"],
  ["uk", "Ukrainian", "ukr"],
  ["ur", "Urdu", "urd"],
  ["fa", "Persian", "fas", "per"],
  ["he", "Hebrew", "heb"],
  ["cs", "Czech", "ces", "cze"],
  ["el", "Greek", "ell", "gre"],
  ["ro", "Romanian", "ron", "rum"],
  ["hu", "Hungarian", "hun"],
  ["fi", "Finnish", "fin"],
  ["da", "Danish", "dan"],
  ["no", "Norwegian", "nor"],
  ["ms", "Malay", "msa", "may"],
  ["fil", "Filipino", "tgl", "Tagalog"],
];

const normalize = (s) =>
  String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .trim();
const words = (s) =>
  normalize(s)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
const aliases = new Map(
  LANGUAGES.flatMap(([code, ...names]) =>
    [code, ...names].map((n) => [normalize(n), code]),
  ),
);
const unknown = new Set([
  "und",
  "unknown",
  "undefined",
  "mul",
  "mis",
  "zxx",
  "",
]);
export function languageCode(value) {
  const s = normalize(value);
  if (unknown.has(s)) return null;
  if (aliases.has(s)) return aliases.get(s);
  // BCP-47 language codes (including regional variants).
  if (/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(s)) {
    const base = s.split(/[-_]/)[0];
    return aliases.get(base) || (/^[a-z]{2}$/.test(base) ? base : null);
  }
  return null;
}
export function streamLanguage(stream = {}) {
  const structured =
    languageCode(stream.Language) || languageCode(stream.DisplayLanguage);
  if (structured) return structured;
  for (const label of [
    stream.DisplayLanguage,
    stream.Language,
    stream.Title,
    stream.DisplayTitle,
  ]) {
    const exact = languageCode(label);
    if (exact) return exact;
    const tokens = words(label);
    const found = new Set(
      tokens
        .map((w, i) => (w.length >= 3 || i === 0 ? aliases.get(w) : null))
        .filter(Boolean),
    );
    for (const m of normalize(label).matchAll(/\[([a-z]{2,3})\]/g)) {
      if (aliases.has(m[1])) found.add(aliases.get(m[1]));
    }
    if (found.size === 1) return [...found][0];
    if (found.size > 1) return null;
  }
  return null;
}
export function subtitleKind(stream) {
  const label = normalize([stream.Title, stream.DisplayTitle].join(" "));
  if (stream.IsForced || /\bforced\b/.test(label)) return "forced";
  if (
    /\b(signs?|songs?|karaoke)\b/.test(label) &&
    !/\b(full|dialogue)\b/.test(label)
  )
    return "signs";
  if (
    stream.IsHearingImpaired ||
    /\b(sdh|cc|closed captions|hearing impaired)\b/.test(label)
  )
    return "sdh";
  return "full";
}
function variant(stream) {
  const label = normalize([stream.Title, stream.DisplayTitle].join(" "));
  if (/\bcommentary\b/.test(label)) return "commentary";
  if (/\b(audio description|descriptive audio)\b/.test(label))
    return "description";
  const brackets = [
    ...new Set(
      [...label.matchAll(/\[([^\]]+)\]/g)]
        .map((m) => m[1].trim())
        .filter(
          (x) =>
            x &&
            !aliases.has(x) &&
            !/^(default|forced|sdh|cc|stereo|mono|[\d.]+)$/.test(x),
        ),
    ),
  ];
  if (brackets.length) return brackets.join(" ");
  return normalize(stream.Title).replace(/\s+/g, " ");
}
export function describeTrack(stream, kind) {
  if (!stream) return kind === "sub" ? { off: true } : null;
  return {
    language: streamLanguage(stream),
    variant: variant(stream),
    ...(kind === "sub" ? { kind: subtitleKind(stream) } : {}),
    ...(!streamLanguage(stream)
      ? { label: normalize(stream.Title || stream.DisplayTitle) }
      : {}),
  };
}
export function preferenceScope(item) {
  if (item?.SeriesId) return "series:" + item.SeriesId;
  if (item?.Type === "Series" && item.Id) return "series:" + item.Id;
  // An episode without a known parent must never create an episode override.
  if (!item?.Id || item.Type === "Episode") return null;
  return "item:" + item.Id;
}
export function trackOverride(prefs, item) {
  return prefs.trackPreferences?.[preferenceScope(item)] || {};
}
export function changeTrackPreference(prefs, item, kind, stream) {
  const key = preferenceScope(item);
  if (!key) return prefs;
  const all = { ...prefs.trackPreferences };
  const entry = { ...all[key] };
  if (kind === "reset") delete all[key];
  else {
    const descriptor = describeTrack(stream, kind);
    if (!descriptor) return prefs;
    entry[kind] = descriptor;
    all[key] = entry;
  }
  return { ...prefs, trackPreferences: all };
}
export function languageOrder(prefs, cfg, kind) {
  const configured = prefs.languageOrder?.[kind];
  const seed = languageCode(
    kind === "audio"
      ? cfg?.AudioLanguagePreference
      : cfg?.SubtitleLanguagePreference,
  );
  return [
    ...new Set(
      (Array.isArray(configured) ? configured : [seed, "en", "ja", "hi"])
        .map(languageCode)
        .filter(Boolean),
    ),
  ];
}
function usable(stream) {
  return !["commentary", "description"].includes(variant(stream));
}
function ranked(streams, kind) {
  return [...streams].sort((a, b) => {
    const score = (s) =>
      (usable(s) ? 100 : 0) +
      (kind === "sub"
        ? { full: 40, sdh: 30, signs: 10, forced: 0 }[subtitleKind(s)]
        : 0) +
      (s.IsDefault ? 5 : 0);
    return score(b) - score(a);
  });
}
function matchDescriptor(streams, descriptor, kind) {
  if (!descriptor || descriptor.off) return null;
  const matches = streams.filter((s) =>
    descriptor.language
      ? streamLanguage(s) === descriptor.language
      : descriptor.label &&
        normalize(s.Title || s.DisplayTitle) === descriptor.label,
  );
  if (!matches.length) return null;
  const sameKind =
    kind === "sub"
      ? matches.filter((s) => subtitleKind(s) === descriptor.kind)
      : matches;
  // Prefer exact variants, then the same language and subtitle type.
  const pool = sameKind.length ? sameKind : matches;
  return (
    (descriptor.variant &&
      pool.find((s) => variant(s) === descriptor.variant)) ||
    ranked(pool, kind)[0]
  );
}
function fromOrder(streams, order, kind) {
  for (const lang of order) {
    const matches = streams.filter((s) => streamLanguage(s) === lang);
    if (matches.length) return ranked(matches, kind)[0];
  }
  return null;
}
export function resolveTracks(source, item, prefs, cfg = {}) {
  const streams = source?.MediaStreams || [];
  const audios = streams.filter((s) => s.Type === "Audio");
  const subs = streams.filter((s) => s.Type === "Subtitle");
  const override = trackOverride(prefs, item);
  const audio =
    matchDescriptor(audios, override.audio, "audio") ||
    fromOrder(audios, languageOrder(prefs, cfg, "audio"), "audio") ||
    audios.find((s) => s.IsDefault && usable(s)) ||
    audios.find(
      (s) => s.Index === source?.DefaultAudioStreamIndex && usable(s),
    ) ||
    ranked(audios, "audio")[0];
  const mode = prefs.subtitleMode || cfg.SubtitleMode || "Default";
  let sub = null;
  if (!override.sub?.off) {
    sub = matchDescriptor(subs, override.sub, "sub");
    if (!sub && prefs.subs !== false && mode !== "None") {
      const available =
        mode === "OnlyForced"
          ? subs.filter((s) => subtitleKind(s) === "forced")
          : subs;
      const order = languageOrder(prefs, cfg, "sub");
      const audioUnderstood = order[0] && streamLanguage(audio) === order[0];
      const pool =
        mode === "Smart" && audioUnderstood
          ? available.filter((s) => subtitleKind(s) === "forced")
          : available;
      sub =
        fromOrder(pool, order, "sub") ||
        pool.find((s) => s.IsDefault) ||
        pool.find((s) => s.Index === source?.DefaultSubtitleStreamIndex) ||
        (mode === "OnlyForced" ? pool[0] : null);
    }
  }
  return { audio: audio?.Index, sub: sub?.Index ?? -1, audios, subs };
}
function signature(source) {
  return JSON.stringify([
    source?.Id,
    (source?.MediaStreams || [])
      .filter((s) => s.Type === "Audio" || s.Type === "Subtitle")
      .map((s) => [
        s.Type,
        s.Index,
        s.Language,
        s.DisplayLanguage,
        s.Title,
        s.DisplayTitle,
        s.IsDefault,
        s.IsForced,
        s.IsHearingImpaired,
        s.Codec,
        s.IsTextSubtitleStream,
      ]),
  ]);
}
export function prepareSource(source, item, prefs, cfg) {
  const tracks = resolveTracks(source, item, prefs, cfg);
  return { ...tracks, mediaSourceId: source?.Id, signature: signature(source) };
}
export function prepareTracks(item, prefs, cfg, mediaSourceId) {
  const source = item.MediaSources?.find((s) => s.Id === mediaSourceId) ||
    item.MediaSources?.[0] || { MediaStreams: item.MediaStreams };
  return prepareSource(
    source.MediaStreams?.length
      ? source
      : { ...source, MediaStreams: item.MediaStreams },
    item,
    prefs,
    cfg,
  );
}
export function confirmTracks(source, item, prefs, cfg, prepared) {
  return prepared?.signature === signature(source)
    ? prepared
    : prepareSource(source, item, prefs, cfg);
}

// Keep tracks with the same priority in their server-provided order.
export function sortTrackOptions(streams, prefs, cfg, kind) {
  const order = languageOrder(prefs, cfg, kind);
  const rank = stream => {
    const index = order.indexOf(streamLanguage(stream));
    return index < 0 ? order.length : index;
  };
  return [...(streams || [])].sort((a, b) => rank(a) - rank(b));
}

export function trackLanguageLabel(stream) {
  const code = streamLanguage(stream);
  if (!code) return "Unknown language";
  const known = LANGUAGES.find(([id]) => id === code);
  if (known) return known[1];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || "Unknown language";
  } catch {
    return "Unknown language";
  }
}
