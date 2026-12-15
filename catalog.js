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

let jamendoDisabled = false;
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
export async function catalog(
  query,
  genre,
  signal,
  limit = 30,
  downloadsOnly = false,
) {
  if (!downloadsOnly && !jamendoDisabled) {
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
      if (
        response.status === 503 ||
        response.headers.get("content-type")?.includes("text/html")
      )
        jamendoDisabled = true;
      else if (response.ok) {
        const songs = await response.json();
        if (Array.isArray(songs) && songs.length) return songs;
      }
    } catch {
      signal.throwIfAborted();
    }
  }
  const params = new URLSearchParams({
    limit: downloadsOnly ? 100 : limit,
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
  const search = new URLSearchParams({
    q: query || (genre === "All" ? "music" : genre + " music"),
    license: "cc0",
    length: "medium",
    page_size: Math.min(20, limit),
  });
  try {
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
    if (matches.length || limit < 10) return matches;
    empty = true;
  } catch (error) {
    signal.throwIfAborted();
    if (limit < 10) return [];
  }
  try {
    return await archiveTracks(query || (genre === "All" ? "" : genre), signal);
  } catch (error) {
    signal.throwIfAborted();
    if (empty) return [];
    throw error;
  }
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
  if (t?.id?.startsWith("jamendo:")) return "Jamendo";
  if (t?.id?.startsWith("archive:")) return "Internet Archive";
  return t?.stream ? "Openverse" : "Audius";
}
