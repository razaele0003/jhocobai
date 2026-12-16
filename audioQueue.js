import { chartRecording, playbackVideos, sameAudio } from "./recordings.js";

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

export function audioQueue(id, source, session, audio) {
  const selected = session?.clips.find((t) => t.id === id) ||
    source.find((t) => t.id === id) || {
      id,
      title: "YouTube audio",
      artist: "YouTube",
      image: "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg",
    };
  const first = audioTrack(selected, session?.song);
  const matches = session?.clips || playbackVideos(first, source.slice(0, 100));
  const copies = new Set([id, ...matches.map((t) => t.id)]);
  const other =
    audio.find((t) => sameAudio(first, t)) ||
    playbackVideos(
      first,
      audio.filter((t) => t.id.startsWith("sc:")),
    )[0];
  const backup = matches.find((t) => t.id !== id);
  const alternatives = [
    other,
    backup && audioTrack(backup, session?.song),
  ].filter(Boolean);
  if (alternatives.length)
    first.alternates = alternatives.map(({ alternates, ...t }) => t);
  const at = source.findIndex((t) => t.id === id);
  const next =
    at < 0 ? source : source.slice(at + 1).concat(source.slice(0, at));
  const queue = [first];
  for (const clip of next) {
    if (queue.length >= 50) break;
    if (copies.has(clip.id) || (clip.duration && clip.duration <= 30)) continue;
    copies.add(clip.id);
    queue.push(audioTrack(clip));
  }
  return queue;
}
