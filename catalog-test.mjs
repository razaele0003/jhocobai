import assert from "node:assert/strict";
import handler from "./api/jamendo.js";
import {
  catalog,
  downloadUrl,
  provider,
  mergeCatalog,
  sameRecording,
  findBackup,
} from "./catalog.js";
const req = { method: "GET", headers: {}, query: { q: "folk" } };
const res = {
  setHeader() {},
  status(n) {
    this.code = n;
    return this;
  },
  json(obj) {
    return obj;
  },
};
delete process.env.JAMENDO_CLIENT_ID;
await handler(req, res);
assert.equal(res.code, 503);
process.env.JAMENDO_CLIENT_ID = "mock";
const track = {
  id: "123",
  name: "Song",
  artist_name: "Artist",
  duration: 120,
  audio: "https://prod-1.storage.jamendo.com/?trackid=123&format=mp31",
  audiodownload_allowed: true,
  audiodownload: "https://prod-1.storage.jamendo.com/download/track/123/mp32/",
};
global.fetch = async (url) => {
  assert.equal(new URL(url).searchParams.get("search"), "folk");
  return Response.json({
    headers: { status: "success" },
    results: [
      track,
      { ...track, id: "124" },
      { ...track, audio: "https://example.org/?trackid=123" },
    ],
  });
};
const songs = await handler(req, res);
assert.equal(songs.length, 1);
assert.equal(provider(songs[0]), "Jamendo");
assert.equal(songs[0].artistDownload, true);
assert.equal(downloadUrl({ ...songs[0], downloadable: true }), null);
let calls = 0;
global.fetch = async (url) => {
  if (url.startsWith("/api/jamendo?")) {
    calls++;
    return calls === 1
      ? Response.json(songs)
      : new Response(null, { status: 502 });
  }
  return Response.json({
    data: [true, false, undefined].map((g, i) => ({
      id: "song" + i,
      title: "song",
      user: { name: "Artist" },
      is_streamable: true,
      is_downloadable: true,
      is_download_gated: g,
    })),
  });
};
const signal = new AbortController().signal;
const all = await catalog("folk", "All", signal);
assert.deepEqual(
  all.map((t) => t.id),
  ["jamendo:123", "song0", "song1", "song2"],
);
const match = { id: "xyz", title: "Song", artist: "Artist", duration: 121 };
const merged = mergeCatalog([songs, [match]]);
assert.equal(merged.length, 1);
assert.equal((await findBackup(merged[0], signal)).id, match.id);
for (const mismatch of [
  { title: "Song (Remix)" },
  { artist: "Cover band" },
  { duration: 131 },
])
  assert.ok(!sameRecording(songs[0], { ...match, ...mismatch }));
const eligible = await catalog("folk", "All", signal, 30, true);
assert.deepEqual(
  eligible.map((t) => t.id),
  ["song1"],
);
assert.match(downloadUrl(eligible[0]), /song1\/download/);
assert.equal(calls, 1);
assert.equal(provider((await catalog("folk", "All", signal))[0]), "Audius");
console.log(
  "Jamendo priority, validation, failover and download permissions passed",
);

let location;
const out = {
  setHeader(k, v) {
    if (k === "Location") location = v;
  },
  status(n) {
    this.code = n;
    return this;
  },
  end() {},
  json() {},
};
for (const [item, expected] of [
  [track, 302],
  [{ ...track, audiodownload_allowed: false }, 403],
  [{ ...track, id: "124" }, 403],
  [
    { ...track, audiodownload: "https://example.com/download/track/123/mp32/" },
    502,
  ],
]) {
  location = null;
  global.fetch = async (url) => {
    assert.equal(new URL(url).searchParams.get("id"), "123");
    return Response.json({ headers: { status: "success" }, results: [item] });
  };
  await handler({ ...req, query: { download: "123" } }, out);
  assert.equal(out.code, expected);
  assert.equal(location, expected === 302 ? track.audiodownload : null);
}
console.log(
  "Artist file redirect, revoked permissions, track ID and host checks passed",
);
