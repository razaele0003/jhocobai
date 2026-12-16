export default async function handler(req, res) {
  // The CDN can serve the same public search result to both web and Android.
  res.setHeader("Access-Control-Allow-Origin", "https://localhost");
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  if (!q || req.method !== "GET") return res.status(400).end();
  const key = process.env.YOUTUBE_API_KEY;
  if (!key)
    return res.status(503).json({
      error: "Search needs a YouTube API key. Paste a video link instead.",
    });
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: "12",
    q,
    key,
  });
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/search?" + params,
    { signal: AbortSignal.timeout(8000) },
  ).catch(() => null);
  if (!response?.ok)
    return res.status(502).json({
      error: "YouTube search unavailable. Paste a video link instead.",
    });
  const { items } = await response.json();
  res.setHeader("Cache-Control", "public, s-maxage=3600");
  res.json(
    items.map(({ id, snippet: s }) => ({
      id: id.videoId,
      title: s.title.replace(
        /&(quot|amp|#39|lt|gt);/g,
        (_, name) =>
          ({ quot: '"', amp: "&", "#39": "'", lt: "<", gt: ">" })[name],
      ),
      artist: s.channelTitle,
      image: s.thumbnails.medium.url,
    })),
  );
}
