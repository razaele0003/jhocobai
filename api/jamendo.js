export default async function handler(req, res) {
  if (req.headers.origin === "https://localhost")
    res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  if (req.method !== "GET") return res.status(405).end();
  const client_id = process.env.JAMENDO_CLIENT_ID;
  if (!client_id)
    return res.status(503).json({ error: "Jamendo is not configured" });
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  const genre = String(req.query.genre || "All").slice(0, 32);
  const params = new URLSearchParams({
    client_id,
    format: "json",
    limit: req.query.limit === "8" ? "8" : "30",
    imagesize: "500",
    audioformat: "mp31",
  });
  if (q) params.set("search", q);
  else {
    params.set("order", "popularity_week");
    if (genre !== "All")
      params.set(
        "tags",
        genre === "Hip-Hop/Rap" ? "hiphop" : genre.toLowerCase(),
      );
  }
  try {
    const response = await fetch(
      "https://api.jamendo.com/v3.0/tracks/?" + params,
      { signal: AbortSignal.timeout(2200) },
    );
    if (!response.ok) throw Error();
    const { headers, results } = await response.json();
    if (headers?.status !== "success" || !Array.isArray(results)) throw Error();
    const songs = [];
    for (const t of results) {
      if (!/^\d+$/.test(t.id) || !t.name || !t.artist_name || !t.audio)
        continue;
      const stream = new URL(t.audio);
      if (
        stream.protocol !== "https:" ||
        !stream.hostname.endsWith(".jamendo.com") ||
        stream.searchParams.get("trackid") !== String(t.id)
      )
        continue;
      songs.push({
        id: "jamendo:" + t.id,
        title: t.name,
        artist: t.artist_name,
        duration: Number(t.duration),
        image: t.image || t.album_image || null,
        stream: stream.href,
        source: "https://www.jamendo.com/track/" + t.id,
        artistDownload:
          t.audiodownload_allowed === true && Boolean(t.audiodownload),
        downloadable: false,
      });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json(songs);
  } catch {
    return res.status(502).json({ error: "Jamendo unavailable" });
  }
}
