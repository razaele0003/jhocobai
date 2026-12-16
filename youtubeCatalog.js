const validVideo = (id) => /^[\w-]{11}$/.test(id || "");
const channelPattern = /^UC[\w-]{22}$/;
const format = (s) =>
  s.replace(
    /&(quot|amp|#39|lt|gt);/g,
    (_, name) => ({ quot: '"', amp: "&", "#39": "'", lt: "<", gt: ">" })[name],
  );
const normalized = (s) =>
  s
    .toLowerCase()
    .replace(/(?: - topic| official|vevo)$/i, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

async function google(resource, params, timeout = 6000) {
  const url =
    "https://www.googleapis.com/youtube/v3/" +
    resource +
    "?" +
    new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY });
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw Error("YouTube unavailable");
  const data = await r.json();
  if (!Array.isArray(data.items)) throw Error("Missing items");
  return data;
}

function seconds(duration) {
  const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (parts)
    return (+parts[1] || 0) * 3600 + (+parts[2] || 0) * 60 + (+parts[3] || 0);
}

function asClip({ id, snippet: s, contentDetails, status }) {
  if (
    !validVideo(id) ||
    !s?.title ||
    !s.channelTitle ||
    status?.embeddable === false ||
    s.liveBroadcastContent === "upcoming"
  )
    return null;
  return {
    id,
    title: format(s.title),
    artist: format(s.channelTitle),
    channelId: s.channelId,
    duration: seconds(contentDetails?.duration),
    image: (s.thumbnails?.medium || s.thumbnails?.default)?.url,
  };
}

async function hydrate(items, requireDetails = false) {
  const ids = [
    ...new Set(
      items
        .map((v) => v.id.videoId || v.contentDetails?.videoId)
        .filter(validVideo),
    ),
  ];
  if (!ids.length) return [];
  try {
    const response = await google(
      "videos",
      { part: "snippet,contentDetails,status", id: ids.join(",") },
      3200,
    );
    const byId = new Map(response.items.map((v) => [v.id, v]));
    return ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map(asClip)
      .filter(Boolean);
  } catch (e) {
    if (requireDetails) throw e;
    return items.map((v) => asClip({ ...v, id: v.id.videoId })).filter(Boolean);
  }
}

export async function searchCatalog(q, pageToken = "", channel = "") {
  const page = pageToken ? { pageToken } : {};
  if (channel) {
    if (!channelPattern.test(channel)) throw Error("Invalid channel");
    const uploads = await google("playlistItems", {
      part: "contentDetails",
      playlistId: "UU" + channel.slice(2),
      maxResults: "50",
      ...page,
    });
    return {
      items: await hydrate(uploads.items, true),
      next: uploads.nextPageToken,
    };
  }
  const results = await google("search", {
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: "50",
    q,
    ...page,
  });
  const items = await hydrate(results.items);
  const artist = items.find(
    (t) =>
      channelPattern.test(t.channelId) &&
      normalized(t.artist) === normalized(q),
  );
  return {
    items,
    next: results.nextPageToken,
    artist: artist ? { name: artist.artist, id: artist.channelId } : undefined,
  };
}

export const markets = {
  PH: "OPM",
  US: "US pop",
  KR: "K-pop",
  JP: "J-pop",
  GB: "UK music",
  IN: "Indian music",
  BR: "Brazilian music",
  MX: "Mexican music",
};
export async function chart(market) {
  const response = await google("videos", {
    part: "snippet,contentDetails,status",
    chart: "mostPopular",
    videoCategoryId: "10",
    regionCode: market,
    maxResults: "50",
  }).catch(() => null);
  const items = response?.items.map(asClip).filter(Boolean) || [];
  if (items.length) return items;
  return (await searchCatalog(markets[market] + " official music video")).items;
}
