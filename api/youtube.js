import { searchCatalog } from "../youtubeCatalog.js";
import { ytmSearch, ytmSuggest } from "../ytmusicCatalog.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  if (req.method !== "GET") return res.status(405).end();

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
  if (
    (!channel && !q) ||
    (channel && !/^UC[\w-]{22}$/.test(channel)) ||
    !/^[\w=-]{0,256}$/.test(page)
  )
    return res.status(400).end();

  const cache = () =>
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=3600",
    );

  // Primary: YouTube Music catalog (official songs + videos, no quota cap).
  if (!channel && !page) {
    try {
      const primary = await ytmSearch(q);
      cache();
      return res.json(req.query.catalog === "1" ? primary : primary.items);
    } catch {
      /* Fall back to YouTube Data API v3 below. */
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
