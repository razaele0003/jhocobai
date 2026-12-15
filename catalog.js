export const primary = "https://api.audius.co/v1/tracks/";
export const mirror = "https://discoveryprovider.audius.co/v1/tracks/";

async function json(url, signal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7500)]),
  });
  if (!response.ok) throw Error("Catalog unavailable");
  return response.json();
}

export async function catalog(query, genre, signal) {
  const params = new URLSearchParams({ limit: 30, app_name: "Jhocobai" });
  if (query) params.set("query", query);
  else {
    params.set("time", "week");
    if (genre !== "All") params.set("genre", genre);
  }
  const path = (query ? "search?" : "trending?") + params;
  let empty = false;
  for (const base of [primary, mirror]) {
    try {
      const { data } = await json(base + path, signal);
      const songs = data
        .filter((t) => t.is_streamable && !t.is_stream_gated)
        .map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.user.name,
          image: t.artwork?.["480x480"],
          duration: t.duration,
          downloadable:
            t.is_downloadable === true && t.is_download_gated === false,
          path: t.permalink,
          viaMirror: base === mirror,
        }));
      if (songs.length) return songs;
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
    page_size: 20,
  });
  try {
    const { results } = await json(
      "https://api.openverse.org/v1/audio/?" + search,
      signal,
    );
    return results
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
        image: "/dusk.webp",
      }));
  } catch (error) {
    if (empty) return [];
    throw error;
  }
}
