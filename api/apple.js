function storeFor(term) {
  if (/\p{Script=Hangul}/u.test(term)) return "KR";
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term)) return "JP";
  if (/\p{Script=Han}/u.test(term)) return "TW";
  if (/\p{Script=Thai}/u.test(term)) return "TH";
  if (/\p{Script=Devanagari}/u.test(term)) return "IN";
  if (/\p{Script=Arabic}/u.test(term)) return "EG";
  if (/\p{Script=Cyrillic}/u.test(term)) return "UA";
  return "PH";
}
async function search(term, country) {
  const params = new URLSearchParams({
    term,
    entity: "song",
    country,
    limit: "100",
  });

  const response = await fetch("https://itunes.apple.com/search?" + params, {
    signal: AbortSignal.timeout(5500),
  });
  if (!response.ok) throw Error();
  const { results } = await response.json();
  return results
    .filter(
      (t) =>
        t.trackName &&
        t.artistName &&
        Number.isSafeInteger(t.trackId) &&
        /^https:\/\/music\.apple\.com\/[a-z]{2}\/album\//.test(t.trackViewUrl),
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
}
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const term = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  const { region = "WORLD" } = req.query;
  if (req.method !== "GET" || !term || !/^(WORLD|[A-Z]{2})$/.test(region))
    return res.status(400).end();
  const stores = new Set([region === "WORLD" ? storeFor(term) : region, "US"]);
  const results = await Promise.allSettled(
    [...stores].map((country) => search(term, country)),
  );
  const lists = results
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);
  if (!lists.length)
    return res.status(502).json({ error: "Apple Music unavailable" });
  const songs = new Map();
  for (let i = 0; i < Math.max(...lists.map((list) => list.length)); i++) {
    for (const list of lists) {
      const song = list[i];
      if (song && !songs.has(song.id)) songs.set(song.id, song);
    }
  }
  res.setHeader("Cache-Control", "public, s-maxage=900");
  return res.json([...songs.values()]);
}
