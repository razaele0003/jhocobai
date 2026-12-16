import { chart, markets } from "../youtubeCatalog.js";
const size = 14;
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const { region, group = "0", catalog } = req.query;
  const world = region === "WORLD";
  if (
    req.method !== "GET" ||
    (!world && !/^[A-Z]{2}$/.test(region)) ||
    !/^(0|[1-9]\d?)$/.test(group) ||
    (!world && group !== "0")
  )
    return res.status(400).end();
  if (!process.env.YOUTUBE_API_KEY) return res.status(503).end();
  const regions = await markets();
  const groups = Math.ceil(regions.length / size);
  if (Number(group) >= groups || (!world && !regions.includes(region)))
    return res.status(400).end();
  const start = Number(group) * size;
  const codes = world ? regions.slice(start, start + size) : [region];
  const results = await Promise.allSettled(codes.map(chart));
  const feeds = results.flatMap((r, i) =>
    r.status === "fulfilled" ? [{ region: codes[i], items: r.value }] : [],
  );
  if (!feeds.length)
    return res.status(502).json({ error: "Music feed unavailable" });
  res.setHeader(
    "Cache-Control",
    "public, max-age=300, s-maxage=3600, stale-while-revalidate=21600",
  );
  if (!world && catalog !== "1") return res.json(feeds[0].items);
  // Send one copy per video per group, preserving its best regional rank.
  const unique = new Map();
  for (const { region, items } of feeds)
    items.forEach((item, rank) => {
      if (!unique.has(item.id) || unique.get(item.id).rank > rank)
        unique.set(item.id, { ...item, region, rank });
    });
  return res.json({
    items: [...unique.values()],
    regions,
    groups: world ? groups : 1,
    available: feeds.filter((f) => f.items.length).map((f) => f.region),
  });
}
