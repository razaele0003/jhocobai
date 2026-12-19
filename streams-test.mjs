import { rankSearch, ytmSearch } from "./ytmusicCatalog.js";
import { audioQueue } from "./audioQueue.js";
import { combineStreams } from "./streams.js";
import assert from "node:assert/strict";
import { musicStreams, rankStreams } from "./streams.js";
import { searchCatalog } from "./youtubeCatalog.js";
import { playbackVideos, chartRecording } from "./recordings.js";
import charts from "./api/charts.js";
import youtube from "./api/youtube.js";

const original = global.fetch;
const key = process.env.YOUTUBE_API_KEY;
const channel = "UC" + "a".repeat(22);
const one = {
  id: "abcdefghijk",
  snippet: {
    title: "Song",
    channelTitle: "Band",
    channelId: channel,
    publishedAt: "2026-01-02T00:00:00Z",
  },
  contentDetails: { duration: "PT3M40S" },
  status: { embeddable: true },
};
const two = {
  ...one,
  id: "lmnopqrstuv",
  snippet: {
    ...one.snippet,
    title: "World",
    publishedAt: "2026-01-01T00:00:00Z",
  },
};
const res = {
  setHeader() {},
  status(code) {
    this.code = code;
    return this;
  },
  end() {
    return this.code;
  },
  json(data) {
    return data;
  },
};
const request = (handler, query) => handler({ method: "GET", query }, res);
try {
  process.env.YOUTUBE_API_KEY = "testing";
  const searches = [];
  global.fetch = async (url) => {
    const { pathname, searchParams: p, hostname } = new URL(url);
    if (hostname === "music.youtube.com") throw Error("ytm simulated outage");
    if (pathname.endsWith("i18nRegions"))
      return Response.json({ items: [{ snippet: { gl: "AR" } }] });
    if (pathname.endsWith("playlistItems")) throw Error("no public uploads");
    if (pathname.endsWith("search")) {
      searches.push([p.get("channelId"), p.get("pageToken")]);
      return Response.json({
        items: [{ id: { videoId: one.id } }],
        nextPageToken: "page2",
      });
    }
    if (p.get("id")) return Response.json({ items: [one] });
    if (p.get("regionCode") === "US") throw Error("outage");
    return Response.json({
      items: [
        two,
        one,
        { ...one, id: "xxxxxxxxxxx", status: { embeddable: false } },
      ],
    });
  };
  const data = await request(charts, { region: "WORLD" });
  assert.ok(data.groups >= 2);
  assert(!data.available.includes("US"));
  assert.equal(data.items.length, 2);
  assert.equal(data.items[1].duration, 220);
  const extra = await request(charts, { region: "WORLD", group: "1" });
  assert.ok(extra.available.length > 0);
  assert.equal(await request(charts, { region: "WORLD", group: "99" }), 400);
  assert.equal(await request(charts, { region: "ZZ" }), 400);
  const fallbackSearch = await request(youtube, { q: "Band", catalog: "1" });
  assert.equal(fallbackSearch.items[0].id, one.id);
  const songs = musicStreams([
    ...data.items,
    ...extra.items,
    { ...data.items[0], title: "Teaser" },
  ]);
  assert.equal(songs.length, 4);
  assert.deepEqual(
    rankStreams(songs, true).map((t) => t.id),
    [one.id, two.id],
  );
  assert.deepEqual(
    rankStreams(songs, false).map((t) => t.id),
    [two.id, one.id],
  );
  const artist = await searchCatalog("Band");
  assert.equal(artist.artist.id, channel);
  const uploads = await searchCatalog("", "", channel);
  assert.equal(uploads.next, "s_page2");
  await searchCatalog("", uploads.next, channel);
  assert.deepEqual(searches, [
    [null, null],
    [null, null],
    [channel, null],
    [channel, "page2"],
  ]);
  // A primary search should expose the filtered song shelf, not a token
  // from the mixed results. Exercise a token longer than Data API tokens.
  delete process.env.YOUTUBE_API_KEY;
  const cursor = "x".repeat(560) + "%3D";
  const shelf = (id, token) => ({
    contents: [
      {
        musicResponsiveListItemRenderer: {
          playlistItemData: { videoId: id },
          flexColumns: [
            {
              musicResponsiveListItemFlexColumnRenderer: {
                text: { runs: [{ text: "Song" }] },
              },
            },
          ],
        },
      },
    ],
    continuations: [{ nextContinuationData: { continuation: token } }],
  });
  global.fetch = async (url, options) => {
    assert.equal(JSON.parse(options.body).context.client.gl, "JP");
    const token = new URL(url).searchParams.get("continuation");
    if (token) {
      assert.equal(token, cursor);
      return Response.json({
        continuationContents: { musicShelfContinuation: shelf(two.id, cursor) },
      });
    }
    const musicShelfRenderer = shelf(
      one.id,
      JSON.parse(options.body).params ? cursor : "other",
    );
    const sectionListRenderer = { contents: [{ musicShelfRenderer }] };
    return Response.json({
      contents: {
        tabbedSearchResultsRenderer: {
          tabs: [{ tabRenderer: { content: { sectionListRenderer } } }],
        },
      },
    });
  };
  const query = { q: "Band", catalog: "1", region: "JP" };
  const first = await request(youtube, query);
  assert.match(first.next, /^music\./);
  const second = await request(youtube, { ...query, page: first.next });
  assert.equal(second.items[0].id, two.id);
  assert.equal(second.next, undefined);
  assert.ok(Array.isArray(await request(youtube, { q: "Band", region: "JP" })));
  assert.equal(
    await request(youtube, { ...query, page: "music." + "x".repeat(4001) }),
    400,
  );
  assert.equal(
    await request(youtube, { ...query, channel, page: first.next }),
    400,
  );
  global.fetch = async (_, options) => {
    if (JSON.parse(options.body).params !== "EgWKAQIQAWoMEAMQBBAJEAoQBRAV")
      throw Error("songs unavailable");
    return Response.json(shelf(two.id));
  };
  assert.deepEqual(
    (await ytmSearch("Band")).items.map((t) => t.id),
    [two.id],
  );
  global.fetch = async () => {
    throw Error("temporary outage");
  };
  await request(youtube, { ...query, page: first.next });
  assert.equal(res.code, 502);
  for (const suffix of [
    " | Official Lyric Video",
    " [Official Music Video]",
    " — Official Audio",
  ]) {
    const recording = { artist: "Band", title: "Song" };
    assert.equal(
      playbackVideos(recording, [
        { artist: "Band", title: "Band - Song" + suffix },
        { artist: "Band", title: "Song (Acoustic)" + suffix },
      ]).length,
      1,
    );
  }
} finally {
  global.fetch = original;
  if (key === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = key;
}
console.log(
  "Worldwide groups, ordering, duplicate removal, outages, artist pages and storefronts passed",
);

const recovered = chartRecording({
  artist: "AsakeVEVO",
  title: "Asake - Wa (Official Video)",
  duration: 145,
});
assert.deepEqual(recovered, { artist: "Asake", title: "Wa", duration: 145 });
assert.equal(
  chartRecording({ artist: "Other", title: "Wrong artist - Wa" }),
  null,
);
assert.deepEqual(
  playbackVideos(recovered, [
    { title: "Wa", artist: "Asake - Topic" },
    { title: "Wa (Live in London)", artist: "Asake - Topic" },
  ]),
  [{ title: "Wa", artist: "Asake - Topic" }],
);

const latin = {
  artist: "Bad Bunny",
  album: "DeB\u00cd TiRAR M\u00e1S FOToS",
  title: "NUEVAYoL",
  duration: 184,
};
const official = (label, duration) => ({
  artist: latin.artist,
  title: "BAD BUNNY - NUEVAYoL (" + label + ") | " + latin.album,
  duration,
});
const choices = [
  { artist: "Uploader", title: "Bad Bunny - NUEVAYoL (Lyrics)", duration: 184 },
  official("Video Oficial", 224),
  official("Visualizer", 186),
  official("Remix", 184),
  official("Live", 184),
];
assert.deepEqual(playbackVideos(latin, choices), [
  choices[2],
  choices[1],
  choices[0],
]);
assert.deepEqual(playbackVideos({ ...latin, album: "Other" }, choices), [
  choices[0],
]);

const hit = {
  id: "dN-jCoXXoos",
  title: "How to Make a Love Song",
  artist: "Parokya Ni Edgar - Topic",
  duration: 130,
};
const another = {
  id: "fullSong001",
  title: "Another song",
  artist: "Artist",
  duration: 180,
};
const clip = { ...hit, id: "shortDemo01", duration: 30 };
const teaser = { ...hit, id: "teaserDemo1", title: "Preview of a new song" };
assert.deepEqual(combineStreams([clip, teaser, hit, hit]), [hit]);
const cloud = {
  id: "sc:79200179",
  title: "Parokya ni Edgar - How to Make a Love Song",
  artist: "Uploader",
  duration: 130,
};
const playback = audioQueue(hit.id, [another, hit, clip], null, [cloud]);
assert.equal(playback[0].artist, "Parokya Ni Edgar");
assert.deepEqual(
  playback.map((t) => t.id),
  ["yt:dN-jCoXXoos", "yt:fullSong001"],
);
assert.equal(playback[0].alternates[0].id, cloud.id);
assert.equal(
  audioQueue(hit.id, [hit], null, [{ ...cloud, duration: 30 }])[0].alternates,
  undefined,
);
console.log(
  "Native playback queue, preview filtering and SoundCloud fallback passed",
);

const alt = {
  ...another,
  id: "secondAlt01",
  title: "Artist - Another song (Official Video)",
};
const live = { ...another, id: "secondLive1", title: "Another song (Live)" };
const long = { ...another, id: "longSong001", duration: 280 };
const third = { ...hit, id: "thirdSong01", title: "Third" };
const batch = audioQueue(
  hit.id,
  [hit, another, alt, third],
  null,
  [],
  [live, long, { ...third, id: "thirdAlt001" }],
);
assert.deepEqual(
  batch.map((t) => t.id),
  ["yt:" + hit.id, "yt:" + another.id, "yt:" + third.id],
);
assert.deepEqual(
  batch[1].alternates.map((t) => t.id),
  ["yt:" + alt.id],
);
assert.equal(batch[2].alternates[0].id, "yt:thirdAlt001");
for (const artist of [
  "Chappell Roan",
  "\u5b87\u591a\u7530\u30d2\u30ab\u30eb",
]) {
  const actual = { artist, title: "Song" };
  assert.equal(
    rankSearch([{ artist: "Other", title: artist }, actual], artist)[0],
    actual,
  );
}
