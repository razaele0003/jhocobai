import {
  chartRecording,
  playbackVideos,
  sameAudio,
  recordingKey,
} from "./recordings.js";

// Persist stable track IDs only. Media3 resolves the audio as it opens each item.
export function audioTrack(clip, release) {
  const recording = release || chartRecording(clip) || clip;
  return {
    id: "yt:" + clip.id,
    title: recording.title,
    artist: recording.artist,
    duration: clip.duration || recording.duration || 0,
    image: release?.image || clip.image,
  };
}

export function audioQueue(id, source, session, audio, extra = []) {
  const selected = session?.clips.find((t) => t.id === id) ||
    source.find((t) => t.id === id) || {
      id,
      title: "YouTube audio",
      artist: "YouTube",
      image: "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg",
    };
  const first = audioTrack(selected, session?.song);
  // Index candidates once, including results outside the visible shelf.
  const candidates = new Map();
  function index(track) {
    if (
      !track.duration ||
      track.duration <= 30 ||
      !track.artist ||
      !track.title
    )
      return;
    const key = recordingKey(track);
    if (!candidates.has(key)) candidates.set(key, new Map());
    candidates.get(key).set(track.id, track);
  }
  for (const track of audio) index(track);
  const at = source.findIndex((t) => t.id === id);
  const next =
    at < 0 ? source : source.slice(at + 1).concat(source.slice(0, at));
  for (const clip of [
    ...(session?.clips || []),
    ...next.slice(0, 200),
    ...extra.slice(0, 200),
  ])
    index(audioTrack(clip));

  const copies = new Set();
  const queue = [];
  function enqueue(track) {
    if (copies.has(track.id)) return;
    copies.add(track.id);
    const matches = [
      ...(candidates.get(recordingKey(track))?.values() || []),
    ].filter((t) => t.id !== track.id && sameAudio(track, t));
    if (track === first && !matches.some((t) => !t.id.startsWith("yt:"))) {
      const cloud = playbackVideos(
        track,
        audio.filter(
          (t) =>
            t.id.startsWith("sc:") &&
            t.duration > 30 &&
            Math.abs(t.duration - track.duration) <= 2,
        ),
      )[0];
      if (cloud) matches.unshift(cloud);
    }
    for (const t of matches) copies.add(t.id);
    if (matches.length)
      track.alternates = matches.slice(0, 2).map(({ alternates, ...t }) => t);
    queue.push(track);
  }
  enqueue(first);
  for (const clip of next) {
    if (queue.length >= 50) break;
    if (clip.duration && clip.duration <= 30) continue;
    enqueue(audioTrack(clip));
  }
  return queue;
}
