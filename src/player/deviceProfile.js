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
export { device, textTrack };
