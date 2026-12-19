// Primary music catalog powered by YouTube Music's public web browse/search endpoints,
// with YouTube Data API v3 (youtubeCatalog.js) kept as automatic fallback.

const HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Origin: "https://music.youtube.com",
  Referer: "https://music.youtube.com/",
};

const VALID_ID = /^[\w-]{11}$/;
const VIDEO_SEARCH_PARAMS = "EgWKAQIQAWoMEAMQBBAJEAoQBRAV";
const SONG_SEARCH_PARAMS = "EgWKAQIIAWoMEAMQBBAJEAoQBRAV";

function clientContext(gl = "US") {
  return {
    client: {
      clientName: "WEB_REMIX",
      clientVersion: "1.20260101.01.00",
      hl: "en",
      gl: /^[A-Z]{2}$/.test(gl) ? gl : "US",
    },
  };
}

async function ytmPost(endpoint, body, timeout = 6500, continuation) {
  const params = new URLSearchParams({ prettyPrint: "false" });
  if (continuation) params.set("continuation", continuation);
  const r = await fetch(
    `https://music.youtube.com/youtubei/v1/${endpoint}?${params}`,
    {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    },
  );
  if (!r.ok) throw Error(`YTM unavailable (${r.status})`);
  return r.json();
}

function collectRenderers(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (node.musicResponsiveListItemRenderer)
    out.push(node.musicResponsiveListItemRenderer);
  if (Array.isArray(node)) {
    for (const item of node) collectRenderers(item, out);
  } else {
    for (const value of Object.values(node)) collectRenderers(value, out);
  }
  return out;
}

function parseDuration(str) {
  if (!/^\d+:\d{2}(?::\d{2})?$/.test(str || "")) return 0;
  return str
    .split(":")
    .map(Number)
    .reduce((acc, n) => acc * 60 + n, 0);
}

function bestThumb(thumbs) {
  const url = thumbs?.[thumbs.length - 1]?.url || "";
  if (!url.startsWith("https://")) return null;
  return url.replace(/=w\d+-h\d+/, "=w400-h400");
}

function parseItem(renderer, region) {
  const id =
    renderer.playlistItemData?.videoId ||
    renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
  if (!VALID_ID.test(id || "")) return null;
  const type =
    renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
      ?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig
      ?.musicVideoType;
  const cols = renderer.flexColumns || [];
  const title =
    cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
      ?.map((x) => x.text)
      .join("")
      .trim() || "";
  if (!title) return null;
  const subRuns =
    cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const parts = subRuns
    .map((x) => x.text)
    .join("")
    .split(" • ")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts[0] === "Episode" || parts[0] === "Podcast") return null;
  const durPart =
    renderer.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text
      ?.runs?.[0]?.text ||
    parts.find((p) => /^\d+:\d{2}(?::\d{2})?$/.test(p)) ||
    "";
  const artist =
    parts.find(
      (p) =>
        p !== "Song" &&
        p !== "Video" &&
        p !== "Single" &&
        p !== "EP" &&
        p !== "Album" &&
        p !== durPart &&
        !/\b(plays|views)\b/i.test(p),
    ) || "Unknown artist";
  const channelId = subRuns.find((run) => run.text?.trim() === artist)
    ?.navigationEndpoint?.browseEndpoint?.browseId;
  const image = bestThumb(
    renderer.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
  );
  return {
    id,
    title,
    artist,
    ...(type === "MUSIC_VIDEO_TYPE_ATV" ? { artTrack: true } : {}),
    ...(/^UC[\w-]{22}$/.test(channelId) ? { channelId } : {}),
    duration: parseDuration(durPart),
    image: image || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    ...(region ? { region } : {}),
  };
}

function dedupe(items) {
  const seen = new Map();
  for (const item of items) {
    if (item && !seen.has(item.id)) seen.set(item.id, item);
  }
  return [...seen.values()];
}

// Song shelves use opaque continuations, distinct from Data API page tokens.
function nextPage(shelf) {
  const token = shelf?.continuations?.[0]?.nextContinuationData?.continuation;
  if (typeof token === "string" && token && token.length <= 3000)
    return "music." + Buffer.from(token).toString("base64url");
}

const normalize = (value) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]/gu, "");

export function rankSearch(items, query) {
  const q = normalize(query);
  if (!q) return items;
  const scored = items.map((item) => {
    const artist = normalize(
      item.artist.replace(/( - topic|vevo| official)$/i, ""),
    );
    const title = normalize(item.title);
    let score = 0;
    if (artist === q || artist + title === q || title + artist === q) score = 3;
    else if (title === q) score = 2;
    else if (q.length > 3 && (artist.includes(q) || title.includes(q)))
      score = 1;
    return { item, score };
  });
  return scored.sort((a, b) => b.score - a.score).map((x) => x.item);
}

export async function ytmMore(page, gl = "US", query = "") {
  const token = Buffer.from(page.slice(6), "base64url").toString();
  const data = await ytmPost(
    "search",
    { context: clientContext(gl) },
    6500,
    token,
  );
  const shelf = data.continuationContents?.musicShelfContinuation;
  if (!shelf) throw Error("Missing song page");
  const items = dedupe(
    collectRenderers(shelf.contents).map((r) => parseItem(r)),
  );
  const next = nextPage(shelf);
  return {
    items: rankSearch(items, query),
    next: next === page ? undefined : next,
  };
}

export async function ytmSearch(query, gl = "US") {
  const [songsData, allData, videoData] = await Promise.allSettled([
    ytmPost("search", {
      context: clientContext(gl),
      query,
      params: SONG_SEARCH_PARAMS,
    }),
    ytmPost("search", {
      context: clientContext(gl),
      query,
    }),
    ytmPost("search", {
      context: clientContext(gl),
      query,
      params: VIDEO_SEARCH_PARAMS,
    }),
  ]);
  const songs =
    songsData.status === "fulfilled"
      ? collectRenderers(songsData.value)
          .map((r) => parseItem(r))
          .filter(Boolean)
      : [];
  const more =
    allData.status === "fulfilled"
      ? collectRenderers(allData.value)
          .map((r) => parseItem(r))
          .filter(Boolean)
      : [];
  const videos = collectRenderers(videoData.value)
    .map((r) => parseItem(r))
    .filter(Boolean);
  const items = rankSearch(dedupe([...songs, ...more, ...videos]), query);
  const artist = items.find(
    (t) => t.channelId && normalize(t.artist) === normalize(query),
  );
  if (!items.length) throw Error("No YouTube Music results");
  const sections =
    songsData.value?.contents?.tabbedSearchResultsRenderer?.tabs?.flatMap(
      (tab) => tab.tabRenderer?.content?.sectionListRenderer?.contents || [],
    );
  const shelf = sections?.find(
    (section) => section.musicShelfRenderer,
  )?.musicShelfRenderer;
  return {
    items,
    next: nextPage(shelf),
    artist: artist ? { id: artist.channelId, name: artist.artist } : undefined,
  };
}

export async function ytmSuggest(input, gl = "US") {
  const data = await ytmPost(
    "music/get_search_suggestions",
    { context: clientContext(gl), input },
    3500,
  );
  const out = [];
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.searchSuggestionRenderer?.suggestion?.runs) {
      const text = node.searchSuggestionRenderer.suggestion.runs
        .map((r) => r.text)
        .join("")
        .trim();
      if (text) out.push(text);
    }
    if (Array.isArray(node)) node.forEach(walk);
    else Object.values(node).forEach(walk);
  }
  walk(data);
  return [...new Set(out)].slice(0, 6);
}

const chartCache = new Map();
export function ytmChart(market) {
  const gl = /^[A-Z]{2}$/.test(market) ? market : "US";
  const cached = chartCache.get(gl);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const promise = Promise.allSettled([
    ytmPost("browse", {
      context: clientContext(gl),
      browseId: "FEmusic_charts",
    }),
    ytmPost("browse", {
      context: clientContext(gl),
      browseId: "FEmusic_explore",
    }),
  ])
    .then(([chartsRes, exploreRes]) => {
      const chartItems =
        chartsRes.status === "fulfilled"
          ? collectRenderers(chartsRes.value)
              .map((r) => parseItem(r, gl))
              .filter(Boolean)
          : [];
      const exploreItems =
        exploreRes.status === "fulfilled"
          ? collectRenderers(exploreRes.value)
              .map((r) => parseItem(r, gl))
              .filter(Boolean)
          : [];
      const items = dedupe([...chartItems, ...exploreItems]).map(
        (item, rank) => ({ ...item, rank }),
      );
      if (!items.length) throw Error("Empty YTM chart");
      return items;
    })
    .catch((e) => {
      chartCache.delete(gl);
      throw e;
    });
  chartCache.set(gl, { promise, expires: Date.now() + 1800000 });
  return promise;
}

export async function ytmRadio(videoId, gl = "US") {
  if (!VALID_ID.test(videoId || "")) throw Error("Invalid videoId");
  const data = await ytmPost("next", {
    context: clientContext(gl),
    videoId,
    playlistId: "RDAMVM" + videoId,
    isAudioOnly: true,
  });
  const items = [];
  function walk(node) {
    if (!node || typeof node !== "object") return;
    const p = node.playlistPanelVideoRenderer;
    if (p && VALID_ID.test(p.videoId || "")) {
      const title =
        p.title?.runs
          ?.map((x) => x.text)
          .join("")
          .trim() || "";
      const artist =
        p.longBylineText?.runs?.[0]?.text ||
        p.shortBylineText?.runs?.[0]?.text ||
        "Unknown artist";
      const durText = p.lengthText?.runs?.map((x) => x.text).join("") || "";
      const thumbs = p.thumbnail?.thumbnails || [];
      const image = bestThumb(thumbs);
      if (title) {
        items.push({
          id: p.videoId,
          title,
          artist,
          duration: parseDuration(durText),
          image: image || `https://i.ytimg.com/vi/${p.videoId}/hqdefault.jpg`,
        });
      }
    }
    if (Array.isArray(node)) node.forEach(walk);
    else Object.values(node).forEach(walk);
  }
  walk(data);
  const unique = dedupe(items);
  if (!unique.length) throw Error("No radio tracks");
  return { items: unique };
}

const collectionFilters = {
  albums: "EgWKAQIYAWoMEA4QChADEAQQCRAF",
  playlists: "EgWKAQIoAWoMEA4QChADEAQQCRAF",
};

export async function findCollections(query, kind, gl) {
  const data = await ytmPost("search", {
    context: clientContext(gl),
    query,
    params: collectionFilters[kind],
  });
  const results = new Map();
  for (const r of collectRenderers(data)) {
    const id = r.navigationEndpoint?.browseEndpoint?.browseId;
    if (!validCollection(id)) continue;
    const [title, subtitle] = (r.flexColumns || []).map((col) =>
      col.musicResponsiveListItemFlexColumnRenderer?.text?.runs
        ?.map((x) => x.text)
        .join("")
        .trim(),
    );
    if (title)
      results.set(id, {
        id,
        title,
        subtitle,
        image: bestThumb(
          r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
        ),
      });
  }
  return { items: [...results.values()] };
}

export function validCollection(id) {
  return /^(MPRE|VL)[\w-]{5,160}$/.test(id || "");
}

export async function collectionTracks(browseId, gl) {
  const data = await ytmPost("browse", {
    context: clientContext(gl),
    browseId,
  });
  const items = dedupe(collectRenderers(data).map((r) => parseItem(r)));
  return { items };
}
