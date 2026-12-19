import assert from "node:assert/strict";
import { matchReleases, sameAudio, matchesLibrary } from "./recordings.js";

const song = { artist: "Maroon 5", title: "She Will Be Loved", duration: 258 };
const acoustic = { ...song, title: song.title + " (Acoustic)" };
const tribute = { ...song, artist: "Tribute Artist" };
const fan = {
  artist: "Uploader",
  title: "Maroon 5 - She Will Be Loved (Official Audio)",
  id: "fan",
};
const video = { artist: "Maroon 5 - Topic", title: song.title, id: "original" };
const clips = [fan, { ...video, title: acoustic.title, id: "live" }, video];
for (const query of [
  "She Will Be love",
  song.title,
  "Maroon 5 She Will Be Loved",
  "She Will Be Loved Maroon 5",
]) {
  const found = matchReleases(
    query,
    [song, tribute],
    [acoustic, { ...song, duration: 257 }],
    clips,
  );
  assert.equal(found.top.artist, song.artist);
  assert.equal(found.top.title, song.title);
  assert.equal(found.top.deezer.duration, 257);
  assert.equal(found.videos[0].id, video.id);
  assert.equal(found.videos.length, 3);
  assert.ok(matchesLibrary(song, query));
}
assert.equal(matchReleases(song.title, [], [], clips).top.video.id, video.id);
assert.equal(matchReleases(song.title, [], [song], [fan]).top.video, undefined);
assert.equal(
  matchReleases(acoustic.title, [song, acoustic], [], clips).top.video.id,
  "live",
);
assert.equal(
  matchReleases("nothing related", [song], [song], clips).top,
  undefined,
);
assert.equal(
  matchReleases("Tribute Artist She Will Be Loved", [song, tribute], [], clips)
    .top.artist,
  tribute.artist,
);
assert.equal(
  matchReleases(
    "BINI Salamin Salamin",
    [{ artist: "BINI", title: "Salamin, Salamin" }],
    [],
    [],
  ).top.artist,
  "BINI",
);
assert.equal(sameAudio(song, { ...song, duration: 256 }), true);
for (const other of [
  tribute,
  acoustic,
  { ...song, duration: 235 },
  { ...song, duration: 0 },
])
  assert.equal(sameAudio(song, other), false);

console.log(
  "Artist, version, partial title, Topic channel and library checks passed",
);

const lyrics = {
  id: "lyrics",
  title: "Maroon 5 - She Will Be Loved (Lyrics)",
  artist: "Publisher",
  duration: 257,
};
assert.equal(
  matchReleases(song.title, [song], [], [lyrics]).top.video.id,
  lyrics.id,
);
assert.equal(
  matchReleases(song.title, [song], [], [lyrics, video]).top.video.id,
  video.id,
);
for (const v of [
  { ...lyrics, duration: 240 },
  { ...lyrics, title: "Maroon 5 - She Will Be Loved (Cover)" },
  { ...lyrics, title: "She Will Be Loved" },
])
  assert.equal(matchReleases(song.title, [song], [], [v]).top.video, undefined);

import {audioResults} from "./recordings.js";
const uploads = ["Song remix","Song","Song preview","Unrelated"].map(title=>({title,artist:"Uploader",duration:195}));
assert.deepEqual(audioResults(uploads,"song"),[uploads[1],uploads[0]]);
assert.deepEqual(audioResults(uploads,"other artist"),[]);
