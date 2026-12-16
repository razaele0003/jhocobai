export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const term = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  if (req.method !== "GET" || !term) return res.status(400).end();
  const params = new URLSearchParams({
    term,
    entity: "song",
    country: "PH",
    limit: "50",
  });
  try {
    const response = await fetch("https://itunes.apple.com/search?" + params, {
      signal: AbortSignal.timeout(5500),
    });
    if (!response.ok) throw Error();
    const { results } = await response.json();
    const songs = results
      .filter(
        (t) =>
          t.trackName &&
          t.artistName &&
          Number.isSafeInteger(t.trackId) &&
          /^https:\/\/music\.apple\.com\/ph\/album\//.test(t.trackViewUrl),
      )
      .map((t) => ({
        id: t.trackId,
        title: t.trackName,
        artist: t.artistName,
        album: t.collectionName,
        duration: Math.round(t.trackTimeMillis / 1000),
        released: t.releaseDate?.slice(0, 10),
        url: t.trackViewUrl,
        image: /^https:\/\/is\d+[^/]*\.mzstatic\.com\//.test(t.artworkUrl100)
          ? t.artworkUrl100.replace("/100x100bb.", "/300x300bb.")
          : null,
      }));
    res.setHeader("Cache-Control", "public, s-maxage=900");
    return res.json(songs);
  } catch {
    return res.status(502).json({ error: "Apple Music unavailable" });
  }
}
