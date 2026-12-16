// Exercises the web UI contract with a simulated Capacitor bridge.
import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4186, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
  p.setDefaultTimeout(6000);
  await p.addInitScript(() => {
    window.androidBridge = {};
    const state = {
      index: 0,
      generation: 0,
      queue: [],
      playing: false,
      pos: 0,
      shuffle: false,
      repeat: false,
    };
    window.Capacitor = {
      PluginHeaders: [
        {
          name: "JhocoMusic",
          methods: ["control", "offline", "importAudio", "saveJamendo"].map(
            (name) => ({
              name,
              rtype: "promise",
            }),
          ),
        },
      ],
      nativePromise: async (plugin, method, params) => {
        const a = params?.action;
        if (method === "saveJamendo") {
          localStorage.setItem("phoneDownload", params.id);
          return {};
        }
        if (method === "importAudio")
          return {
            songs: [
              {
                id: "local:abc",
                title: "My file",
                artist: "My artist",
                duration: 123,
              },
              {
                id: "local:def",
                title: "Next file",
                artist: "Second artist",
                duration: 124,
              },
            ],
          };
        if (method === "offline") {
          if (a === "save") localStorage.setItem("testFile", params.id);
          if (a === "remove") localStorage.removeItem("testFile");
          return { ids: [localStorage.getItem("testFile")] };
        }
        if (a === "load") {
          state.queue = params.songs;
          state.index = params.index;
          state.generation++;
          state.playing = true;
        }
        if (a === "pause") state.playing = false;
        if (a === "next") state.index = (state.index + 1) % state.queue.length;
        if (a === "play") state.playing = true;
        return { ...state };
      },
    };
  });
  const query = "Ako ang bagyo";
  const target = "Shean - ako ang bagyo (Lyrics)";
  const sources = new Set();
  await p.route("https://api.openverse.org/**", (r) => {
    sources.add("openverse");
    return r.fulfill({ json: { results: [] } });
  });
  await p.route("https://archive.org/advancedsearch.php*", (r) => {
    sources.add("archive");
    return r.fulfill({ json: { response: { docs: [] } } });
  });
  await p.route("**/api/jamendo?*", (r) => {
    if (!new URL(r.request().url()).searchParams.get("q"))
      return r.fulfill({ json: [] });
    sources.add("jamendo");
    return r.fulfill({
      json: Array.from({ length: 30 }, (_, i) => ({
        id: "jamendo:" + i,
        title: "Ako " + i,
        artistDownload: i === 1,
        artist: "Other",
        duration: 123,
        stream: "https://prod-1.storage.jamendo.com/?trackid=" + i,
      })),
    });
  });
  await p.route("https://api.audius.co/**", (r) =>
    r.fulfill({
      json: {
        data: ["One", "Two"].map((title, i) => ({
          id: (r.request().url().includes("genre=") ? "rap" : "song") + i,
          title: r.request().url().includes("genre=") ? "Rap mix" + i : title,
          user: { name: "Artist" },
          duration: 200,
          is_downloadable: !i,
          is_download_gated: false,
          is_streamable: true,
        })),
      },
    }),
  );
  await p.route("**/tracks/search?*", (r) => {
    sources.add("audius");
    return r.fulfill({
      json: {
        data: [
          {
            id: "bagyo",
            title: target,
            genre: "Hip-Hop/Rap",
            user: { name: "YOWPAR" },
            duration: 180,
            is_streamable: true,
            is_downloadable: false,
          },
        ],
      },
    });
  });
  await p.route("**/api/deezer?*", (r) => r.fulfill({ json: [] }));
  await p.route("**/api/apple?*", (r) =>
    r.fulfill({
      json: [
        {
          id: 6814552255,
          title: "Ako ang bagyo",
          artist: "SHEAN",
          duration: 180,
          url: "https://music.apple.com/ph/album/ako-ang-bagyo/6814552253?i=6814552255",
        },
      ],
    }),
  );
  await p.route("https://embed.music.apple.com/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "Apple Music" }),
  );
  await p.route("**/api/charts?*", (r) =>
    r.fulfill({
      json: {
        regions: ["US", "PH", "JP"],
        groups: 2,
        items: [
          {
            id: "chartSong01",
            artist: "Artist",
            title: "Top song",
            publishedAt: "2026-10-03T00:00:00Z",
            rank: 1,
            region: "JP",
            duration: 200,
          },
          {
            id: "chartSong02",
            artist: "Artist",
            title: "Next song",
            publishedAt: "2026-10-01T00:00:00Z",
            rank: 0,
            region: "US",
            duration: 210,
          },
          { id: "chartAd0001", artist: "Artist", title: "Promo", duration: 23 },
        ],
      },
    }),
  );
  await p.route("**/api/youtube?*", (r) =>
    r.fulfill({
      json: [
        { id: "abcdefghijk", artist: "SHEAN - Topic", title: "Ako ang bagyo" },
        { id: "lmnopqrstuv", artist: "Artist", title: "Second video" },
      ],
    }),
  );
  await p.addInitScript(() =>
    localStorage.setItem("android-offline-catalog", "true"),
  );
  await p.goto("http://127.0.0.1:4186");
  assert.equal(await p.locator("nav").getByText("YouTube").count(), 0);
  await p.locator('.row [title="Save offline"]').waitFor();
  await p.locator(".streams").getByText("Top song", { exact: true }).waitFor();
  assert.equal(await p.locator(".stream-start").count(), 2);
  assert.equal(await p.getByLabel("Music region").inputValue(), "WORLD");
  const first = p.locator(".stream-start strong").first();
  assert.equal(await first.textContent(), "Top song");
  await p.getByRole("button", { name: "Trending", exact: true }).click();
  assert.equal(await first.textContent(), "Next song");
  await p.getByRole("button", { name: "Latest", exact: true }).click();
  assert.equal(await first.textContent(), "Top song");
  await p.route("https://www.youtube.com/embed/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "Chart video" }),
  );
  await p.evaluate(() => {
    window.YT = {
      Player: class {
        constructor(frame, { events }) {
          window.blockClip = () => events.onError({ data: 150 });
        }
        destroy() {}
      },
    };
  });
  await p.locator(".stream-start").first().click();
  const chartPlayer = p.locator('iframe[title="YouTube"]');
  await chartPlayer.waitFor();
  assert.equal(
    new URL(await chartPlayer.getAttribute("src")).searchParams.get("playlist"),
    "chartSong01,chartSong02",
  );
  await p.route("**/api/youtube?q=Artist+Top+song&catalog=1", (r) =>
    r.fulfill({
      json: {
        items: [
          { id: "chartSong01", title: "Top song", artist: "Artist" },
          { id: "alternate01", title: "Top song", artist: "Artist - Topic" },
          {
            id: "alternate02",
            title: "Top song (Live)",
            artist: "Artist - Topic",
          },
        ],
      },
    }),
  );
  await p.evaluate(() => window.blockClip());
  await p.locator('iframe[src*="embed/alternate01"]').waitFor();
  assert.equal(
    new URL(await chartPlayer.getAttribute("src")).searchParams.get("playlist"),
    "alternate01,chartSong02",
  );
  await p.getByText("Close video").click();
  await p.getByText("Downloadable", { exact: true }).click();
  await p.locator(".streams").waitFor({ state: "detached" });
  assert.equal(
    await p
      .getByText("Downloadable", { exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.locator(".song").nth(1).waitFor({ state: "detached" });
  await p.reload();
  await p.locator('.row [title="Save offline"]').waitFor();
  assert.equal(await p.locator(".song").count(), 1);
  const field = p.locator('input[role="combobox"]');
  await field.click();
  await p.locator('.pick [title="Save offline"]').waitFor();
  assert.ok(
    await p
      .locator(".pick strong")
      .first()
      .evaluate((el) => el.offsetWidth > 35),
  );
  await field.fill(query);
  await field.press("Enter");
  await p.locator(".song").getByText(target, { exact: true }).waitFor();
  await p.locator(".song").nth(30).waitFor();
  assert.equal(await p.locator(".song strong").first().textContent(), target);
  assert.equal(await field.inputValue(), query);
  assert.equal(sources.size, 4);
  await p.getByText("Downloadable", { exact: true }).click();
  await p.locator('.row [title="Save to phone"]').click();
  assert.equal(await p.locator(".song").count(), 1);
  assert.equal(
    await p.evaluate(() => localStorage.getItem("phoneDownload")),
    "1",
  );
  await p.locator(".toast").click();
  await field.press("Enter");
  await p.locator(".song").getByText(target, { exact: true }).waitFor();
  assert.equal(
    await p
      .getByText("All music", { exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  if (process.env.VITE_API_ORIGIN || process.env.GITHUB_ACTIONS) {
    await p.route("https://www.youtube.com/embed/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "Video" }),
    );
    assert.equal(
      await p.locator(".release-results a, .music-results a").count(),
      0,
    );
    await p.locator(".lead-release .release-play").click();
    await p.locator('iframe[src*="youtube.com/embed/abcdefghijk"]').waitFor();
    await p.getByText("Try a preview instead").click();
    await p.locator('iframe[src^="https://embed.music.apple.com/"]').waitFor();
    await p.locator(".play-video").first().click();
    const playlist = new URL(
      await p.locator('iframe[title="YouTube"]').getAttribute("src"),
    ).searchParams.get("playlist");
    assert.equal(playlist, "abcdefghijk,lmnopqrstuv");
    await p.locator("iframe").waitFor();
    assert.equal(await p.locator(".background-track").count(), 0);
    await p.getByText("Close video").click();
    await p
      .locator(".lead-release")
      .getByText("SHEAN", { exact: true })
      .waitFor();
    await p.locator(".song").getByText(target, { exact: true }).click();
    await p.locator(".now").getByText(target, { exact: true }).waitFor();
    await p.locator('[title="Pause"]').click();
  }
  await p.locator("nav").getByText("Home").click();
  await p.locator('.row [title="Save offline"]').waitFor();
  await p.locator(".recommendations strong").getByText("Rap mix0").waitFor();
  assert.equal(
    await p.locator('.save-card [title="Streaming only"]').count(),
    0,
  );
  if (process.env.VITE_API_ORIGIN || process.env.GITHUB_ACTIONS) {
    await p.locator(".recent").getByText(target, { exact: true }).waitFor();
    await p.reload();
    await p.locator(".recent").getByText(target, { exact: true }).waitFor();
  }
  await p.getByText("All music", { exact: true }).click();
  await p.locator(".song").nth(1).waitFor();
  await p.locator(".song").first().click();
  await p.locator('.tools [title="Save offline"]').click();
  await p.locator('.tools [title="Remove download"]').waitFor();
  await p.locator('.row [title="Remove download"]').waitFor();
  await p.locator('[title="Pause"]').waitFor();
  assert.equal(await p.locator('.row [title="Save offline"]').count(), 0);
  await p.locator('[title="Next"]').click();
  await p.locator(".now").getByText("Two", { exact: true }).waitFor();
  await p.locator('.tools [title="Streaming only"]').click();
  await p.locator(".toast").click();
  await p.locator('[title="Pause"]').click();
  await p.reload();
  await p.context().setOffline(true);
  await p.getByRole("heading", { name: "Saved songs" }).waitFor();
  assert.equal(await p.locator(".song").count(), 1);
  await p.locator(".primary").click();
  await p.locator(".now").getByText("One", { exact: true }).waitFor();
  await p.locator("nav").getByText("Library").click();
  await p.locator(".library").getByText("Downloads").click();
  await p.locator(".song").click();
  await p.locator(".now").getByText("One", { exact: true }).waitFor();
  p.once("dialog", (dialog) => dialog.accept());
  await p.locator('.tools [title="Remove download"]').click();
  await p.locator(".song").waitFor({ state: "detached" });
  await p.getByText("Import from phone").click();
  await p.locator(".song").getByText("Next file").waitFor();
  await p.locator(".song").getByText("My file").click();
  await p.locator(".now").getByText("My file").waitFor();
  assert.equal(await p.locator('input[type="url"]').count(), 0);
  await p.locator('input[role="combobox"]').fill("My artist");
  await p.locator('input[role="combobox"]').press("Enter");
  await p.locator(".song").getByText("My file").waitFor();
  console.log(
    "Simulated Android UI passed playback, downloads, gating, persistence and removal",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
