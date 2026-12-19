const clean = (value) =>
  (value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const topic = (video) => / - topic$/i.test(video.artist);
const channel = (video) =>
  clean(video.artist.replace(/( - topic|vevo| official)$/i, ""));
const compact = (text) => text.replaceAll(" ", "");
export const recordingKey = (song) => clean(song.artist) + "|" + clean(song.title);

function relevance(song, query) {
  const title = clean(song.title),
    artist = clean(song.artist);
  if (!title || !artist || !query) return 0;
  if (query === artist + " " + title || query === title + " " + artist)
    return 105;
  if (query === title) return 80;
  if (query === artist) return 70;
  // A missing final letter is common on mobile. Never apply this tolerance
  // when linking one provider's recording to another's playback.
  if (
    query.length >= 6 &&
    title.startsWith(query) &&
    title.length - query.length <= 2
  )
    return 76;
  const text = " " + artist + " " + title + " ";
  if (query.split(" ").every((word) => text.includes(" " + word + " ")))
    return 48;
  if (
    query.length >= 4 &&
    (artist.startsWith(query) || title.startsWith(query))
  )
    return 36;
  return 0;
}

export function matchesLibrary(song, query) {
  const phrase = clean(query);
  return (
    !!phrase &&
    (relevance(song, phrase) > 0 ||
      clean(song.title).includes(phrase) ||
      clean(song.artist).includes(phrase))
  );
}

export function sameAudio(a, b) {
  return (
    recordingKey(a) === recordingKey(b) &&
    a.duration > 0 &&
    b.duration > 0 &&
    Math.abs(a.duration - b.duration) <= 2
  );
}

function clipTitle(title, album) {
  // Only strip a trailing album name if the release metadata confirms it.
  const split = title.lastIndexOf("|");
  if (album && split > 0 && clean(title.slice(split + 1)) === clean(album))
    title = title.slice(0, split);

  return title
    .replace(
      /\s*(?:[\[(|]|[-\u2013\u2014:]\s+)\s*(?:official\s+)?(?:music video|v[i\u00ed]deo oficial|audio oficial|clipe oficial|clip officiel|v[i\u00ed]deo|audio|lyrics? video|lyrics?|letra|paroles|visuali[sz]er|mv|m\/v)(?:\s*(?:4k|hd|remastered))?\s*[\])]?\s*$/i,
      "",
    )
    .replace(
      /\s+(?:official music video|official lyric video|official audio)$/i,
      "",
    )
    .trim();
}

// Recover the recording name only when the uploader and artist agree.
export function chartRecording(clip) {
  if (!clip?.artist || !clip.title) return null;
  const artist = clip.artist.replace(/( - topic|vevo| official)$/i, "").trim();
  const name = clipTitle(clip.title);
  const parts = name.split(/\s+[-\u2013\u2014]\s+/);
  if (parts.length > 1 && compact(clean(parts[0])) !== compact(clean(artist)))
    return null;
  const title = parts.length > 1 ? parts.slice(1).join(" - ") : name;
  if (!clean(artist) || !clean(title)) return null;
  return { artist, title, duration: clip.duration };
}

// Only an artist-channel match influences release ranking. Other uploads
// are playback alternatives if the full artist, title and duration agree.
function videoScore(video, song) {
  const artist = clean(song.artist),
    title = clean(song.title);
  if (!artist || !title) return 0;
  const sameChannel = compact(artist) === compact(channel(video));
  const raw = clean(video.title);
  const name = clean(clipTitle(video.title, sameChannel ? song.album : null));
  const namesArtist =
    name === artist + " " + title || name === title + " " + artist;
  if (sameChannel && (name === title || raw === title || namesArtist))
    return topic(video)
      ? 3
      : song.duration &&
          video.duration &&
          Math.abs(song.duration - video.duration) <= 3
        ? 2.5
        : 2;
  if (
    namesArtist &&
    song.duration > 0 &&
    video.duration > 0 &&
    Math.abs(song.duration - video.duration) <= 6
  )
    return 1;
  return 0;
}

export function playbackVideos(song, videos) {
  return videos
    .map((video) => ({ video, score: videoScore(video, song) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.video);
}

export function matchReleases(term, apple, deezer, videos) {
  const query = clean(term),
    results = new Map();
  function add(song, source, index) {
    const score = relevance(song, query);
    if (!score) return;
    let k = recordingKey(song);
    const prior = results.get(k);
    if (prior?.duration && song.duration && !sameAudio(prior, song))
      k += "|" + song.duration;
    let entry = results.get(k);
    if (!entry) {
      entry = { ...song, key: k, score: 0 };
      results.set(k, entry);
    }
    if (entry[source]) return;
    entry[source] = song;
    entry.image ||= song.image;
    entry.album ||= song.album;
    entry.duration ||= song.duration;
    const penalty =
      /\b(karaoke|tribute|cover|live|acoustic|remix|instrumental|sped up|slowed|radio mix|demo)\b/.test(
        clean(song.title).replace(query, " "),
      )
        ? 16
        : 0;
    entry.score = Math.max(entry.score, score + 20 / (1 + index / 3) - penalty);
  }
  apple.forEach((song, i) => add(song, "apple", i));
  deezer.forEach((song, i) => add(song, "deezer", i));
  videos.forEach((video, i) => {
    if (!topic(video)) return;
    const song = { ...video, artist: video.artist.replace(/ - topic$/i, "") };
    if (!results.has(recordingKey(song))) add(song, "topic", i);
  });
  for (const entry of results.values()) {
    let best = 0;
    for (const video of videos) {
      const value = videoScore(video, entry);
      if (value > best) {
        entry.video = video;
        best = value;
      }
    }
    entry.video ||= entry.topic;
    if (entry.apple && entry.deezer) entry.score += 12;
    if (best > 1) entry.score += best * 5;
  }
  const releases = [...results.values()].sort((a, b) => b.score - a.score);
  const top = releases[0];
  const prioritized = top?.video
    ? [top.video, ...videos.filter((v) => v.id !== top.video.id)]
    : videos;
  return { top, releases, videos: prioritized };
}

// Provider search can return unrelated partial-word hits. Keep the provider's
// order for ties, and never substitute an uploader's name with another artist.
export function audioResults(tracks, query) {
  const term = clean(query);
  return tracks.filter(t => t.duration > 30 &&
    !/\b(teaser|preview|snipp?et|trailer)\b/i.test(t.title) &&
    (!term || matchesLibrary(t,term)))
    .sort((a,b)=>relevance(b,term)-relevance(a,term));
}
