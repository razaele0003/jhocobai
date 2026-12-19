import { searchCatalog } from "../youtubeCatalog.js";
import {
  collectionTracks,
  findCollections,
  validCollection,
  ytmMore,
  ytmRadio,
  ytmSearch,
  ytmSuggest,
} from "../ytmusicCatalog.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  if (req.method !== "GET") return res.status(405).end();

  const market = String(req.query.region || "US");
  if (!/^[A-Z]{2}$/.test(market)) return res.status(400).end();
  const kind = String(req.query.kind || "");
  const collection = String(req.query.collection || "");
  if (kind || collection) {
    const query = String(req.query.q || "")
      .trim()
      .slice(0, 100);
    if (
      collection
        ? !validCollection(collection)
        : !query || !["albums", "playlists"].includes(kind)
    )
      return res.status(400).end();
    try {
      const result = collection
        ? await collectionTracks(collection, market)
        : await findCollections(query, kind, market);
      res.setHeader("Cache-Control", "public, s-maxage=900");
      return res.json(result);
    } catch {
      return res.status(502).json({ error: "Collection unavailable" });
    }
  }
  const radio = String(req.query.radio || "").trim();
  if (radio) {
    if (!/^[\w-]{11}$/.test(radio)) return res.status(400).end();
    try {
      const result = await ytmRadio(radio, market);
      res.setHeader("Cache-Control", "public, s-maxage=900");
      return res.json(result);
    } catch {
      return res.status(502).json({ error: "Radio unavailable" });
    }
  }

  const suggest = String(req.query.suggest || "")
    .trim()
    .slice(0, 100);
  if (suggest) {
    try {
      const items = await ytmSuggest(suggest);
      res.setHeader("Cache-Control", "public, s-maxage=300");
      return res.json(items);
    } catch {
      return res.json([]);
    }
  }

  const q = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  const channel = String(req.query.channel || "");
  const page = String(req.query.page || "");
  const musicPage = !channel && /^music\.[\w-]{2,4000}$/.test(page);
  if (
    (!channel && !q) ||
    (channel && !/^UC[\w-]{22}$/.test(channel)) ||
    (!musicPage && !/^[\w=-]{0,256}$/.test(page))
  )
    return res.status(400).end();

  const cache = () =>
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=3600",
    );

  if (!channel && (!page || musicPage)) {
    try {
      const primary = musicPage
        ? await ytmMore(page, market, q)
        : await ytmSearch(q, market);
      cache();
      return res.json(req.query.catalog === "1" ? primary : primary.items);
    } catch {
      // Don't send a Music continuation to a different provider or restart page one.
      if (musicPage)
        return res.status(502).json({ error: "Could not load more songs" });
    }
  }

  // Fallback: Official YouTube Data API v3 (also handles pagination & channel uploads).
  if (!process.env.YOUTUBE_API_KEY)
    return res.status(503).json({ error: "Music search unavailable" });
  try {
    const result = await searchCatalog(q, page, channel);
    cache();
    return res.json(req.query.catalog === "1" ? result : result.items);
  } catch {
    return res.status(502).json({ error: "Music search unavailable" });
  }
}
