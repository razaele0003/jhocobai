export default async function handler(req, res) {
  if (req.headers.origin === "https://localhost")
    res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  if (req.method !== "GET") return res.status(405).end();
  const client_id = process.env.JAMENDO_CLIENT_ID;
  if (!client_id)
    return res.status(503).json({ error: "Jamendo is not configured" });
  const download = req.query.download;
  if (
    download !== undefined &&
    (typeof download !== "string" || !/^\d{1,12}$/.test(download))
  )
    return res.status(400).end();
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
  if (download) {
    params.set("id", download);
    params.set("limit", "1");
  } else if (q) params.set("search", q);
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
    res.setHeader("Cache-Control", "no-store");
    // Recheck the artist's decision before sending the browser to Jamendo.
    if (download) {
      const track = results.find((t) => String(t.id) === download);
      if (track?.audiodownload_allowed !== true || !track.audiodownload)
        return res.status(403).end("This artist has disabled downloads.");
      const file = new URL(track.audiodownload);
      if (
        file.protocol !== "https:" ||
        !file.hostname.endsWith(".storage.jamendo.com") ||
        !file.pathname.startsWith("/download/track/" + download + "/") ||
        file.username ||
        file.password
      )
        throw Error();
      res.setHeader("Location", file.href);
      return res.status(302).end();
    }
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
    return res.json(songs);
  } catch {
    return res.status(502).json({ error: "Jamendo unavailable" });
  }
}
