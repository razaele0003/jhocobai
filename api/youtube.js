import { searchCatalog } from "../youtubeCatalog.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  const channel = String(req.query.channel || "");
  const page = String(req.query.page || "");
  if (
    req.method !== "GET" ||
    (!channel && !q) ||
    (channel && !/^UC[\w-]{22}$/.test(channel)) ||
    !/^[\w=-]{0,256}$/.test(page)
  )
    return res.status(400).end();
  if (!process.env.YOUTUBE_API_KEY)
    return res.status(503).json({ error: "Music search unavailable" });
  try {
    const result = await searchCatalog(q, page, channel);
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=3600",
    );
    // Previously installed Android versions still expect an array of clips.
    return res.json(req.query.catalog === "1" ? result : result.items);
  } catch {
    return res.status(502).json({ error: "Music search unavailable" });
  }
}
