export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  if (req.method !== "GET" || !q) return res.status(400).end();
  try {
    const r = await fetch(
      "https://api.deezer.com/search?" +
        new URLSearchParams({ q, limit: "30" }),
      {
        signal: AbortSignal.timeout(4500),
      },
    );
    if (!r.ok) throw Error();
    const { data } = await r.json();
    const songs = data
      .filter((t) => Number.isSafeInteger(t.id) && t.title && t.artist?.name)
      .map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist.name,
        duration: t.duration,
        album: t.album?.title,
        image: /^https:\/\/cdn-images\.dzcdn\.net\//.test(t.album?.cover_medium)
          ? t.album.cover_medium
          : null,
        url: "https://www.deezer.com/track/" + t.id,
      }));
    res.setHeader("Cache-Control", "public, s-maxage=900");
    return res.json(songs);
  } catch {
    return res.status(502).json({ error: "Deezer unavailable" });
  }
}
