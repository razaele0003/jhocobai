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
    publishedAt: s.publishedAt,
    duration: seconds(contentDetails?.duration),
    image: (s.thumbnails?.medium || s.thumbnails?.default)?.url,
  };
}

async function hydrate(items, requireDetails = false) {
  const ids = [
    ...new Set(
      items
        .map((v) => v.id?.videoId || v.contentDetails?.videoId)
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
    // Topic channels do not always expose a public uploads playlist.
    // Keep search cursors separate from playlistItems cursors.
    if (!pageToken.startsWith("s_")) {
      const uploads = await google("playlistItems", {
        part: "contentDetails",
        playlistId: "UU" + channel.slice(2),
        maxResults: "50",
        ...page,
      }).catch(() => null);
      if (uploads?.items.length || pageToken) {
        if (!uploads) throw Error("Cannot read uploads");
        return {
          items: await hydrate(uploads.items, true),
          next: uploads.nextPageToken,
        };
      }
    }
    const results = await google("search", {
      part: "snippet",
      type: "video",
      channelId: channel,
      videoEmbeddable: "true",
      videoSyndicated: "true",
      maxResults: "50",
      ...(pageToken ? { pageToken: pageToken.slice(2) } : {}),
    });
    return {
      items: await hydrate(results.items),
      next: results.nextPageToken ? "s_" + results.nextPageToken : undefined,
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

// Start with a geographically mixed batch even if region discovery is down.
const first = "US BR KR IN PH MX JP GB NG ZA DE FR AU ID".split(" ");
let marketList;
export async function markets() {
  if (!marketList || Date.now() > marketList.expires) {
    marketList = {
      expires: Date.now() + 86400000,
      promise: google("i18nRegions", { part: "snippet", hl: "en" }, 2500)
        .then(({ items }) => {
          const codes = items
            .map((t) => t.snippet?.gl)
            .filter((code) => /^[A-Z]{2}$/.test(code))
            .sort();
          if (!codes.length) throw Error("No regions");
          return [...new Set([...first, ...codes])];
        })
        .catch(() => {
          marketList.expires = Date.now() + 300000;
          return first;
        }),
    };
  }
  return marketList.promise;
}

const charts = new Map();
export function chart(market) {
  const cached = charts.get(market);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const promise = google("videos", {
    part: "snippet,contentDetails,status",
    chart: "mostPopular",
    videoCategoryId: "10",
    regionCode: market,
    maxResults: "50",
    fields:
      "items(id,snippet(title,channelTitle,channelId,publishedAt,thumbnails/medium,liveBroadcastContent),contentDetails/duration,status/embeddable)",
  })
    .then(({ items }) => items.map(asClip).filter(Boolean))
    .catch((e) => {
      charts.delete(market);
      throw e;
    });
  charts.set(market, { promise, expires: Date.now() + 1800000 });
  return promise;
}
