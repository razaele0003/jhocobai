import { audioQueue } from "./audioQueue.js";
import { combineStreams } from "./streams.js";
import assert from "node:assert/strict";
import { musicStreams, rankStreams } from "./streams.js";
import { searchCatalog } from "./youtubeCatalog.js";
import { playbackVideos, chartRecording } from "./recordings.js";
import charts from "./api/charts.js";
import apple from "./api/apple.js";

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
  const stores = [];
  const searches = [];
  global.fetch = async (url) => {
    const { pathname, searchParams: p, hostname } = new URL(url);
    if (hostname === "itunes.apple.com") {
      const country = p.get("country");
      stores.push(country);
      if (country === "BR") throw Error("unavailable");
      return Response.json({
        results: [
          {
            trackName: "Song",
            artistName: "Band",
            trackId: 1,
            trackViewUrl:
              "https://music.apple.com/" +
              country.toLowerCase() +
              "/album/one/1",
          },
        ],
      });
    }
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
  assert.equal(data.groups, 2);
  assert(!data.available.includes("US"));
  assert.equal(data.items.length, 2);
  assert.equal(data.items[1].duration, 220);
  const extra = await request(charts, { region: "WORLD", group: "1" });
  assert.deepEqual(extra.available, ["AR"]);
  assert.equal(await request(charts, { region: "WORLD", group: "2" }), 400);
  assert.equal(await request(charts, { region: "ZZ" }), 400);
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
    [channel, null],
    [channel, "page2"],
  ]);
  assert.equal((await request(apple, { q: "안녕" })).length, 1);
  assert.equal((await request(apple, { q: "Song", region: "BR" }))[0].id, 1);
  assert.deepEqual(stores, ["KR", "US", "BR", "US"]);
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
