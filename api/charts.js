import { chart, markets } from "../youtubeCatalog.js";
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  if (req.method !== "GET" || !Object.hasOwn(markets, req.query.region))
    return res.status(400).end();
  if (!process.env.YOUTUBE_API_KEY) return res.status(503).end();
  try {
    const items = await chart(req.query.region);
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=3600, stale-while-revalidate=86400",
    );
    return res.json(items);
  } catch {
    return res.status(502).json({ error: "Music feed unavailable" });
  }
}
