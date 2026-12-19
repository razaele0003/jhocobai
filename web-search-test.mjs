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
  await tab("Direct audio");
  assert.equal(await tracks.count(), 0);
  console.log(
    "Mobile web search, art-track queue isolation, videos, related, albums and playlists passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
