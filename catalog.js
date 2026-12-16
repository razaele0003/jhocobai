export const primary = "https://api.audius.co/v1/tracks/";
export const mirror = "https://discoveryprovider.audius.co/v1/tracks/";

// Temporary CDN links are deliberately kept out of saved track objects.
const links = new Map();
function rememberLink(track) {
  const url = track.stream?.url;
  if (!/^https:\/\/[^/]+\/tracks\/cidstream\//.test(url)) return;
  links.delete(track.id);
  links.set(track.id, { url, until: Date.now() + 180000 });
  if (links.size > 256) links.delete(links.keys().next().value);
}
export function directLink(id) {
  const link = links.get(id);
  return link && link.until > Date.now() ? link.url : null;
}
export function streamRoutes(track) {
  if (track.stream) return [track.stream];
  const path = track.id + "/stream?app_name=Jhocobai";
  const hosts = track.viaMirror ? [mirror, primary] : [primary, mirror];
  return [directLink(track.id), ...hosts.map((host) => host + path)].filter(
    Boolean,
  );
}

async function json(url, signal, timeout = 5500) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  });
  if (!response.ok) throw Error("Catalog unavailable");
  return response.json();
}

export function artworkSources(art) {
  const main = art?.["480x480"] || art?.["150x150"] || art?.["1000x1000"];
  if (!main?.startsWith("https://")) return [];
  const path = main.match(
    /^https:\/\/[^/]+(\/content\/[a-zA-Z0-9_-]+\/\d+x\d+\.jpg)$/,
  )?.[1];
  const mirrors = path
    ? (art.mirrors || [])
        .filter((host) => /^https:\/\/[a-z0-9.-]+$/i.test(host))
        .slice(0, 3)
        .map((host) => host + path)
    : [];
  return [
    ...new Set(
      [main, ...mirrors, art["150x150"], art["1000x1000"]].filter(Boolean),
    ),
  ];
}

export function downloadUrl(track) {
  if (track.downloadable !== true || track.id.startsWith("jamendo:"))
    return null;
  if (/^[a-zA-Z0-9_-]+$/.test(track.id))
    return primary + track.id + "/download?app_name=Jhocobai";
  if (
    track.id.startsWith("archive:") &&
    track.stream?.startsWith("https://archive.org/download/")
  )
    return track.stream;
  if (
    track.id.startsWith("openverse:") &&
    track.stream?.startsWith("https://cdn.freesound.org/previews/")
  )
    return track.stream;
  return null;
}
export function downloadSource(t) {
  const versions = [t, ...(t.alternates || [])];
  return (
    versions.find(downloadUrl) ||
    versions.find(
      (v) => v.artistDownload === true && /^jamendo:\d{1,12}$/.test(v.id),
    )
  );
}
export function downloadableTracks(songs) {
  const unique = new Map();
  for (const song of songs) {
    const source = downloadSource(song);
    if (source && !unique.has(source.id)) unique.set(source.id, source);
  }
  return [...unique.values()];
}
export async function catalog(
  query,
  genre,
  signal,
  limit = 30,
  downloadsOnly = false,
  onPartial,
) {
  const groups = [[], [], [], []];
  let completed = 0;
  async function collect(i, job) {
    try {
      const tracks = await job;
      signal.throwIfAborted();
      groups[i] = tracks;
      completed++;
      if (tracks.length && onPartial)
        onPartial(mergeCatalog(groups, limit, query));
    } catch {}
  }
  const primaryJobs = [
    collect(1, audiusTracks(query, genre, signal, limit, downloadsOnly)),
  ];
  primaryJobs.push(
    collect(
      0,
      jamendoTracks(query, genre, signal, limit).then((items) =>
        downloadsOnly ? items.filter(downloadSource) : items,
      ),
    ),
  );
  const extra = [];
  // Expand submitted searches without sending every keystroke to all four services.
  if (query && limit >= 10) {
    extra.push(collect(2, openverseTracks(query, genre, signal, limit)));
    extra.push(collect(3, archiveTracks(query, signal)));
  }
  await Promise.all(primaryJobs);
  if (extra.length) await Promise.all(extra);
  else if (!groups[0].length && !groups[1].length) {
    await collect(2, openverseTracks(query, genre, signal, limit));
    if (!groups[2].length && limit >= 10)
      await collect(
        3,
        archiveTracks(query || (genre === "All" ? "" : genre), signal),
      );
  }
  signal.throwIfAborted();
  if (!completed) throw Error("Catalog unavailable");
  return mergeCatalog(groups, limit, query);
}
const normalized = (value) =>
  (value || "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
export function sameRecording(a, b) {
  return (
    a.id !== b.id &&
    provider(a) !== provider(b) &&
    a.duration > 0 &&
    b.duration > 0 &&
    Math.abs(a.duration - b.duration) <= 2 &&
    !!normalized(a.artist) &&
    normalized(a.artist) !== "unknown artist" &&
    normalized(a.title) &&
    normalized(a.title) === normalized(b.title) &&
    normalized(a.artist) === normalized(b.artist)
  );
}
// Prefer full song titles over provider matches for just one common word.
const words = (value) =>
  normalized(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function relevance(song, phrase, tokens) {
  const title = words(song.title),
    artist = words(song.artist);
  if (title === phrase) return 6;
  if ((" " + title + " ").includes(" " + phrase + " ")) return 5;
  if (artist === phrase) return 4;
  const text = title + " " + artist;
  if (tokens.every((word) => text.includes(word))) return 3;
  return tokens.filter((word) => text.includes(word)).length / tokens.length;
}
// Offer a separate audio result only when the title is relevant to the search.
export function audioForSearch(tracks, query) {
  const phrase = words(query);
  if (!phrase) return null;
  const tokens = phrase.split(" ");
  return tracks.find((t) => relevance(t, phrase, tokens) >= 5) || null;
}
export function mergeCatalog(groups, limit = 30, query = "") {
  const merged = [],
    ids = new Set();
  for (let i = 0; i < Math.max(...groups.map((g) => g.length)); i++) {
    for (const group of groups) {
      const song = group[i];
      if (!song || ids.has(song.id)) continue;
      ids.add(song.id);
      const existing = merged.find((t) => sameRecording(t, song));
      if (existing) {
        existing.alternates = [...(existing.alternates || []), song].slice(
          0,
          3,
        );
      } else merged.push({ ...song });
    }
  }
  const phrase = words(query);
  if (phrase) {
    const tokens = phrase.split(" ");
    const scores = new Map(
      merged.map((t) => [t.id, relevance(t, phrase, tokens)]),
    );
    merged.sort(
      (a, b) =>
        scores.get(b.id) - scores.get(a.id) ||
        Number(!!downloadSource(b)) - Number(!!downloadSource(a)),
    );
  }
  // Only the compact suggestion list and Home have a combined result cap.
  return query && limit >= 10 ? merged : merged.slice(0, limit);
}
export async function findBackup(track, signal) {
  if (track.alternates?.length) return track.alternates[0];
  if (track.id.startsWith("local:") || !track.duration || !track.artist)
    return null;
  const matches = await catalog(track.title, "All", signal, 8);
  return matches
    .flatMap((t) => [t, ...(t.alternates || [])])
    .find((t) => sameRecording(track, t));
}
async function jamendoTracks(query, genre, signal, limit) {
  const params = new URLSearchParams({ q: query, genre, limit });
  try {
    const response = await fetch(
      (import.meta.env?.VITE_API_ORIGIN || "") + "/api/jamendo?" + params,
      {
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(limit < 10 ? 1000 : 2500),
        ]),
      },
    );
    if (response.ok && response.headers.get("content-type")?.includes("json")) {
      const songs = await response.json();
      if (Array.isArray(songs) && songs.length) return songs;
    }
  } catch {
    signal.throwIfAborted();
  }
  return [];
}
async function audiusTracks(query, genre, signal, limit, downloadsOnly) {
  const params = new URLSearchParams({
    limit: downloadsOnly || (query && limit >= 10) ? 100 : limit,
    app_name: "Jhocobai",
  });
  if (query) params.set("query", query);
  else {
    params.set("time", "week");
    if (genre !== "All") params.set("genre", genre);
  }
  const path = (query ? "search?" : "trending?") + params;
  let empty = false;
  for (const base of [primary, mirror]) {
    try {
      const { data } = await json(
        base + path,
        signal,
        limit < 10 ? 2200 : 3500,
      );
      const playable = data.filter(
        (t) => t.is_streamable && !t.is_stream_gated,
      );
      playable.forEach(rememberLink);
      const songs = playable.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.user.name,
        genre: t.genre,
        image: artworkSources(t.artwork)[0],
        artworkBackups: artworkSources(t.artwork).slice(1),
        duration: t.duration,
        downloadable:
          t.is_downloadable === true && t.is_download_gated === false,
        path: t.permalink,
        viaMirror: base === mirror,
      }));
      const eligible = downloadsOnly
        ? songs.filter(downloadUrl).slice(0, limit)
        : songs;
      if (eligible.length) return eligible;
      empty = true;
      break;
    } catch {
      signal.throwIfAborted();
    }
  }
  if (empty) return [];
  throw Error("Audius unavailable");
}
async function openverseTracks(query, genre, signal, limit) {
  const search = new URLSearchParams({
    q: query || (genre === "All" ? "music" : genre + " music"),
    license: "cc0",
    length: "medium",
    page_size: Math.min(20, limit),
  });
  const { results } = await json(
    "https://api.openverse.org/v1/audio/?" + search,
    signal,
  );
  const matches = results
    .filter(
      (t) =>
        t.license === "cc0" &&
        /^https:\/\/cdn\.freesound\.org\/previews\//.test(t.url) &&
        t.foreign_landing_url?.startsWith("https://freesound.org/"),
    )
    .map((t) => ({
      id: "openverse:" + t.id,
      title: t.title,
      artist: t.creator || "Unknown artist",
      duration: Math.round(t.duration / 1000),
      stream: t.url,
      downloadable: true,
      source: t.foreign_landing_url,
      image: t.thumbnail || null,
    }));
  return matches;
}

const cc0 = /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/;
async function archiveTracks(query, signal) {
  let ids = [
    "loyalty-freak-music-chill-for-real",
    "loyalty-freak-music-lofi-ambient-songs",
    "The_Open_Goldberg_Variations-11823",
  ];
  if (query) {
    const terms = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 6);
    if (!terms?.length) return [];
    const q =
      'mediatype:audio AND licenseurl:*zero* AND (collection:netlabels OR collection:freemusicarchive OR creator:"Loyalty Freak Music") AND ' +
      terms.map((s) => '"' + s + '"').join(" AND ");
    const params = new URLSearchParams({
      q,
      "fl[]": "identifier",
      rows: 3,
      output: "json",
    });
    const { response } = await json(
      "https://archive.org/advancedsearch.php?" + params,
      signal,
    );
    ids = response.docs
      .map((d) => d.identifier)
      .filter((id) => /^[\w.-]+$/.test(id));
  }
  const albums = await Promise.allSettled(
    ids.map(async (id) => {
      const { metadata, files } = await json(
        "https://archive.org/metadata/" + id,
        signal,
      );
      if (
        !cc0.test(metadata.licenseurl) ||
        metadata["access-restricted-item"] === "true"
      )
        return [];
      return files
        .filter(
          (f) =>
            !f.private &&
            /\.mp3$/i.test(f.name) &&
            f.title &&
            f.length >= 45 &&
            f.length <= 900 &&
            /^[a-f0-9]{32}$/.test(f.md5),
        )
        .slice(0, 12)
        .map((f) => ({
          id: "archive:" + f.md5,
          title: String(f.title),
          artist: String(f.artist || metadata.creator || "Unknown artist"),
          duration: Math.round(f.length),
          source: "https://archive.org/details/" + id,
          stream:
            "https://archive.org/download/" +
            id +
            "/" +
            encodeURIComponent(f.name),
          image: "https://archive.org/services/img/" + id,
          downloadable: true,
        }));
    }),
  );
  signal.throwIfAborted();
  if (albums.length && albums.every((a) => a.status === "rejected"))
    throw Error("Archive unavailable");
  return [
    ...new Map(
      albums.flatMap((a) => a.value || []).map((t) => [t.id, t]),
    ).values(),
  ].slice(0, 30);
}

export function provider(t) {
  if (t?.id?.startsWith("local:")) return "On device";
  if (t?.id?.startsWith("jamendo:")) return "Jamendo";
  if (t?.id?.startsWith("archive:")) return "Internet Archive";
  return t?.stream ? "Openverse" : "Audius";
}
