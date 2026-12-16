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
  const durations = new Map();
  // One batch for the whole page. Missing durations never hide video results.
  if (items.length) {
    const details = new URLSearchParams({
      part: "contentDetails",
      id: items.map((v) => v.id.videoId).join(","),
      key,
    });
    try {
      const info = await fetch(
        "https://www.googleapis.com/youtube/v3/videos?" + details,
        { signal: AbortSignal.timeout(2200) },
      );
      if (info.ok)
        for (const v of (await info.json()).items) {
          const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
            v.contentDetails.duration,
          );
          if (parts)
            durations.set(
              v.id,
              (+parts[1] || 0) * 3600 +
                (+parts[2] || 0) * 60 +
                (+parts[3] || 0),
            );
        }
    } catch {
      /* Artist-channel matches still work without the duration. */
    }
  }
  res.setHeader("Cache-Control", "public, s-maxage=900");
  res.json(
    items.map(({ id, snippet: s }) => ({
      id: id.videoId,
      duration: durations.get(id.videoId),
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
