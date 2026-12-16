import { downloadSource } from "./catalog.js";
const shelfKey = "home-catalog-v1";
const week = 7 * 24 * 60 * 60 * 1000;
export function readShelf() {
  try {
    const data = JSON.parse(localStorage.getItem(shelfKey));
    return Array.isArray(data)
      ? data.filter((e) => Array.isArray(e?.songs) && Date.now() - e.at < week)
      : [];
  } catch {
    return [];
  }
}
export function updateShelf(shelf, term, songs) {
  const key = term.toLowerCase();
  const entry = {
    key,
    at: Date.now(),
    songs: key
      ? [
          ...new Set([
            ...songs.slice(0, 6),
            ...songs.filter(downloadSource).slice(0, 16),
          ]),
        ]
      : songs.slice(0, 30),
  };
  const entries = [
    entry,
    ...shelf.filter((e) => e.key !== key && Date.now() - e.at < week),
  ].slice(0, 10);
  // A full browser storage quota should not interrupt playback or displace playlists.
  try {
    localStorage.setItem(shelfKey, JSON.stringify(entries));
  } catch {}
  return entries;
}

export function recommendations({
  shelf,
  history,
  likes,
  recent,
  lists,
  downloads,
  trending,
  related = [],
  eligible = () => true,
}) {
  const saved = lists.flatMap((l) => l.songs);
  if (
    !history.length &&
    !likes.length &&
    !recent.length &&
    !saved.length &&
    !downloads.length
  )
    return [];
  const queries = history.map((q) => q.toLowerCase());
  const artists = new Map(),
    genres = new Map(),
    familiar = new Map(),
    sources = new Map();
  const add = (map, key, n) => {
    if (key) map.set(key, (map.get(key) || 0) + n);
  };
  function learn(songs, weight) {
    songs.slice(0, 60).forEach((song, i) => {
      const score = weight / (1 + i / 8);
      add(artists, song.artist.toLowerCase(), score);
      add(genres, song.genre, score / 3);
      add(familiar, song.id, score);
    });
  }
  learn(likes, 7);
  learn(downloads, 6);
  learn(saved, 5);
  learn(recent, 4);
  const candidates = new Map();
  for (const entry of shelf) {
    const order = queries.indexOf(entry.key);
    if (order < 0) continue;
    entry.songs.forEach((t, i) => {
      if (!candidates.has(t.id)) candidates.set(t.id, t);
      const text = (t.artist + " " + t.title).toLowerCase();
      const tokens = entry.key.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const strong =
        tokens.length && tokens.every((word) => text.includes(word));
      if (strong || tokens.length === 1) {
        add(sources, t.id, (order === 0 ? 40 : 8) / (1 + order + i / 12));
        if (!order && i < 4) {
          add(artists, t.artist.toLowerCase(), 8);
          add(genres, t.genre, 3);
        }
      }
    });
  }
  related.slice(0, 6).forEach((t, i) => {
    if (!candidates.has(t.id)) candidates.set(t.id, t);
    add(sources, t.id, 28 - i);
  });
  for (const t of [...recent, ...likes, ...saved, ...downloads, ...trending])
    if (!candidates.has(t.id)) candidates.set(t.id, t);
  const ranked = [...candidates.values()]
    .filter(eligible)
    .map((t) => {
      const artist = t.artist.toLowerCase();
      const text = (
        artist +
        " " +
        t.title +
        " " +
        (t.genre || "")
      ).toLowerCase();
      const match = queries.findIndex((q) => q.length >= 2 && text.includes(q));
      const score =
        (sources.get(t.id) || 0) +
        (match < 0 ? 0 : match === 0 ? 36 : 6 / (1 + match)) +
        Math.min(12, artists.get(artist) || 0) +
        Math.min(5, genres.get(t.genre) || 0) +
        Math.min(5, (familiar.get(t.id) || 0) * 0.5);
      return { t, artist, score };
    })
    .sort((a, b) => b.score - a.score);
  // Give different artists a turn before repeating one throughout the front row.
  const seen = new Set(),
    first = [],
    rest = [];
  for (const { t, artist, score } of ranked) {
    if (score > 0 && !seen.has(artist)) {
      seen.add(artist);
      first.push(t);
    } else rest.push(t);
  }
  return first.length ? [...first, ...rest].slice(0, 30) : [];
}
