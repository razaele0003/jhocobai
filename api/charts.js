import { chart, markets } from "../youtubeCatalog.js";
import { ytmChart } from "../ytmusicCatalog.js";

const size = 6;
const defaultMarkets = "US PH BR KR JP GB MX IN NG DE FR AU ID ES".split(" ");

async function loadMarket(code) {
  try {
    return await ytmChart(code);
  } catch {
    if (process.env.YOUTUBE_API_KEY) return await chart(code);
    throw Error("Chart unavailable");
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const { region = "WORLD", group = "0", catalog } = req.query;
  const world = region === "WORLD";
  if (
    req.method !== "GET" ||
    (!world && !/^[A-Z]{2}$/.test(region)) ||
    !/^(0|[1-9]\d?)$/.test(group) ||
    (!world && group !== "0")
  )
    return res.status(400).end();

  const regions = process.env.YOUTUBE_API_KEY
    ? await markets().catch(() => defaultMarkets)
    : defaultMarkets;
  const groups = Math.ceil(regions.length / size);
  if (Number(group) >= groups || (!world && !regions.includes(region)))
    return res.status(400).end();

  const start = Number(group) * size;
  const codes = world ? regions.slice(start, start + size) : [region];
  const results = await Promise.allSettled(codes.map(loadMarket));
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

  const unique = new Map();
  for (const { region: r, items } of feeds)
    items.forEach((item, rank) => {
      if (!unique.has(item.id) || unique.get(item.id).rank > rank)
        unique.set(item.id, { ...item, region: r, rank });
    });
  return res.json({
    items: [...unique.values()],
    regions,
    groups: world ? groups : 1,
    available: feeds.filter((f) => f.items.length).map((f) => f.region),
  });
}
