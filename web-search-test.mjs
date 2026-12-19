import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({
  preview: { host: "127.0.0.1", port: 4188, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
  p.setDefaultTimeout(5000);
  const song = {
    id: "artTrack001",
    title: "First",
    artist: "Band",
    duration: 260,
    artTrack: true,
  };
  const next = { ...song, id: "artTrack002", title: "Second" };
  const video = {
    ...song,
    id: "musicVid001",
    artTrack: false,
    title: "Official video",
  };
  await p.route("**/*", (r) => {
    const url = new URL(r.request().url());
    if (url.host === "api.audius.co" && url.pathname.endsWith("/stream")) {
      // Ten seconds of silent PCM exercise real media decoding and transport.
      const wav = Buffer.alloc(80044, 128);
      wav.write("RIFF");
      wav.writeUInt32LE(wav.length - 8, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(8000, 28);
      wav.writeUInt16LE(1, 32);
      wav.writeUInt16LE(8, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(wav.length - 44, 40);
      return r.fulfill({ contentType: "audio/wav", body: wav });
    }
    if (url.host === "api.audius.co") {
      return r.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: {
          data: ["First", "Second", "Preview"].map((title, i) => ({
            id: "track" + i,
            user: { name: "Band" },
            title,
            duration: 200,
            is_streamable: true,
          })),
        },
      });
    }
    if (url.pathname === "/api/youtube") {
      const q = url.searchParams;
      if (q.has("suggest")) return r.fulfill({ json: [] });
      const items = q.has("kind")
        ? [{ id: "MPREabcdef", title: "Record" }]
        : q.has("collection")
          ? [next]
          : q.has("radio")
            ? [song, next]
            : [video, song, next];
      return r.fulfill({ json: { items } });
    }
    return url.host === "127.0.0.1:4188" ? r.continue() : r.abort();
  });
  await p.goto("http://127.0.0.1:4188");
  const field = p.getByRole("combobox", { name: "Search" });
  await field.fill("Band");
  await field.press("Enter");
  const results = p.locator(".web-results");
  const tracks = results.locator(".stream-start");
  await p.locator(".row .song").first().click();
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime > 0,
  );
  assert.equal(await p.locator(".row .song").count(), 2);
  assert.equal(await p.locator("iframe").count(), 0);
  await p.locator(".panel-toggle").click();
  await p.locator(".panel-track").click();
  await p.waitForFunction(() =>
    document.querySelector("audio").currentSrc.includes("track1"),
  );
  await p.getByTitle("Close now playing").click();
  await p.locator("audio").evaluate((a) => a.dispatchEvent(new Event("ended")));
  await p.waitForFunction(() =>
    document.querySelector("audio").currentSrc.includes("track0"),
  );
  assert.equal(await p.locator("iframe").count(), 0);
  await results
    .getByRole("button", { name: "YouTube Music", exact: true })
    .click();
  await tracks.first().waitFor();
  assert.equal(await tracks.count(), 2);
  assert.match(await tracks.first().innerText(), /YouTube Music/);
  await tracks.first().click();
  const frame = new URL(await p.locator("iframe").getAttribute("src"));
  assert.equal(frame.searchParams.get("playlist"), "artTrack001,artTrack002");
  const tab = (name) =>
    results.getByRole("button", { name, exact: true }).click();
  await tab("Videos");
  assert.equal(await tracks.count(), 1);
  assert.match(await tracks.first().innerText(), /Official video/);
  for (const name of ["Albums", "Playlists"]) {
    await tab(name);
    await tab("Record");
    await tracks.filter({ hasText: "Second" }).waitFor();
  }
  await tab("Related");
  await tracks.filter({ hasText: "Second" }).waitFor();
  assert.equal(await tracks.count(), 1);
  await tab("Audio");
  assert.equal(await tracks.count(), 0);
  await p.locator(".row .song").first().click();
  assert.equal(await p.locator("iframe").count(), 0);
  console.log(
    "Mobile web search, art-track queue isolation, videos, related, albums and playlists passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
