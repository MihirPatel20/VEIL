function canPlay(mime) {
  try {
    const v = document.createElement("video");
    return v.canPlayType(mime) === "probably";
  } catch {
    return false;
  }
}

function supportsHdr() {
  try {
    return Boolean(window.matchMedia?.("(dynamic-range: high)").matches);
  } catch {
    return false;
  }
}

function supportsDolbyVision() {
  return (
    supportsHdr() &&
    (canPlay('video/mp4; codecs="dvh1.05.06"') ||
      canPlay('video/mp4; codecs="dvhe.05.06"'))
  );
}

function device(rate, force) {
  const hdr = supportsHdr();
  const dovi = supportsDolbyVision();
  const mp4Video = ["h264"];
  const hevc8 =
    canPlay('video/mp4; codecs="hev1.1.6.L93.B0"') ||
    canPlay('video/mp4; codecs="hvc1.1.6.L93.B0"');
  const hevc10 =
    canPlay('video/mp4; codecs="hev1.2.4.L120.B0"') ||
    canPlay('video/mp4; codecs="hvc1.2.4.L120.B0"');
  if (hevc8 || hevc10) mp4Video.push("hevc");
  if (canPlay('video/mp4; codecs="av01.0.05M.08"')) {
    mp4Video.push("av1");
  }
  const mp4Audio = ["aac", "mp3"];
  if (canPlay('audio/mp4; codecs="opus"')) mp4Audio.push("opus");
  if (canPlay('audio/mp4; codecs="flac"')) mp4Audio.push("flac");
  if (canPlay('audio/mp4; codecs="ac-3"')) mp4Audio.push("ac3");
  if (canPlay('audio/mp4; codecs="ec-3"')) mp4Audio.push("eac3");

  const webmVideo = ["vp8", "vp9"];
  if (canPlay('video/webm; codecs="av01.0.05M.08"')) {
    webmVideo.push("av1");
  }

  const allowedRanges = dovi
    ? "SDR|HDR10|HDR10Plus|HLG|DOVI|DOVIWithHDR10|DOVIWithHLG|DOVIWithSDR"
    : hdr
      ? "SDR|HDR10|HDR10Plus|HLG|DOVIWithHDR10|DOVIWithHLG|DOVIWithSDR"
      : "SDR";

  const codecProfiles = [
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
        {
          Condition: "EqualsAny",
          Property: "VideoRangeType",
          Value: allowedRanges,
          IsRequired: false,
        },
      ],
    },
  ];
  if (hevc8 || hevc10) {
    codecProfiles.push({
      Type: "Video",
      Codec: "hevc",
      Conditions: [
        {
          Condition: "LessThanEqual",
          Property: "VideoBitDepth",
          Value: hevc10 ? "10" : "8",
          IsRequired: false,
        },
        {
          Condition: "EqualsAny",
          Property: "VideoRangeType",
          Value: allowedRanges,
          IsRequired: false,
        },
      ],
    });
  }
  if (mp4Video.includes("av1") || webmVideo.includes("av1")) {
    codecProfiles.push({
      Type: "Video",
      Codec: "av1",
      Conditions: [
        {
          Condition: "EqualsAny",
          Property: "VideoRangeType",
          Value: allowedRanges,
          IsRequired: false,
        },
      ],
    });
  }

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
            VideoCodec: mp4Video.join(","),
            AudioCodec: mp4Audio.join(","),
          },
          {
            Type: "Video",
            Container: "webm",
            VideoCodec: webmVideo.join(","),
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
    CodecProfiles: codecProfiles,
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
export { device, textTrack, supportsHdr, supportsDolbyVision };
