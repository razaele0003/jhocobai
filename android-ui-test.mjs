// Exercises the web UI contract with a simulated Capacitor Android bridge.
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
          methods: ["control", "offline", "importAudio", "searchAudio","deviceMusic"].map(
            (name) => ({ name, rtype: "promise" }),
          ),
        },
      ],
      nativePromise: async (plugin, method, params) => {
        const a = params?.action;
        if(method === "deviceMusic"){
          window.audioAccess ??= params.request;
          return {granted:true,songs:[{id:"device:42",title:"WAV track",artist:"Local",duration:20},{id:"device:76",title:"FLAC track",artist:"Local",duration:100}]};
        }
        if (method === "searchAudio") {
          return {
            items: [
              {
                id: "localYTsong",
                artist: "More music",
                title: "Another song",
                duration: 152,
              },
            ],
          };
        }
        if (method === "importAudio") {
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
        }
        if (method === "offline") {
          if (a === "remove") localStorage.removeItem("testFile");
          return { ids: [] };
        }
        if (a === "load") {
          state.queue = params.songs;
          window.lastQueue = params.songs;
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

  await p.route("https://api.audius.co/**", (r) =>
    r.fulfill({
      json: {
        data: [
          {
            id: "audius01",
            title: "Direct Track",
            user: { name: "Audius Artist" },
            duration: 195,
            is_streamable: true,
            is_stream_gated: false,
            is_downloadable: true,
            is_download_gated: false,
          },
        ],
      },
    }),
  );
  await p.route("https://api.openverse.org/**", (r) =>
    r.fulfill({ json: { results: [] } }),
  );

  await p.route("**/api/charts?*", (r) =>
    r.fulfill({
      json: {
        regions: ["US", "PH", "JP"],
        groups: 1,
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

  await p.route("**/api/youtube?*", (r) => {
    const url = new URL(r.request().url());
    if (url.searchParams.get("suggest"))
      return r.fulfill({ json: ["shean ako ang bagyo", "shean"] });
    if (url.searchParams.get("page") === "music." + "x".repeat(750))
      return r.fulfill({
        json: { items: [
          { id: "abcdefghijk", artist: "SHEAN", title: "Ako ang bagyo", duration: 274 },
          { id: "nextTrack01", artist: "Artist", title: "Page two", duration: 196 },
        ] },
      });
    return r.fulfill({
      json: {
        next: "music." + "x".repeat(750),
        items: [
          { id: "abcdefghijk", artist: "SHEAN", title: "Ako ang bagyo", duration: 274 },
          { id: "lmnopqrstuv", artist: "Maroon 5", title: "She Will Be Loved", duration: 258 },
        ],
      },
    });
  });

  await p.goto("http://127.0.0.1:4186");

  // Home loads worldwide charts and plays directly in Android background media service
  await p.locator(".streams").getByText("Top song", { exact: true }).waitFor();
  assert.equal(await p.locator(".stream-start").count(), 2);
  assert.equal(await p.getByLabel("Music region").inputValue(), "WORLD");
  const first = p.locator(".stream-start strong").first();
  assert.equal(await first.textContent(), "Top song");
  await p.getByRole("button", { name: "Trending", exact: true }).click();
  assert.equal(await first.textContent(), "Next song");
  await p.getByRole("button", { name: "Latest", exact: true }).click();
  assert.equal(await first.textContent(), "Top song");

  // Start playback -> queues into native background Media3 service, no iframe/external link
  await p.locator(".stream-start").first().click();
  await p.locator(".now").getByText("Top song").waitFor();
  assert.deepEqual(
    await p.evaluate(() => window.lastQueue.map((t) => t.id)),
    ["yt:chartSong01", "yt:chartSong02"],
  );
  assert.equal(await p.locator("iframe, footer a").count(), 0);
  await p.locator('[title="Next"]').click();
  await p.locator(".now").getByText("Next song").waitFor();
  await p.locator('[title="Pause"]').click();

  // Search works and plays directly in native background player
  const field = p.locator('input[role="combobox"]');
  await field.fill("Ako ang bagyo");
  await field.press("Enter");
  await p
    .locator(".native-results .stream-start")
    .filter({ hasText: "Ako ang bagyo" })
    .click();
  await p.locator(".now").getByText("Ako ang bagyo").waitFor();
  assert.equal(await p.evaluate(() => window.lastQueue[0].id), "yt:abcdefghijk");
  assert.equal(await p.locator("iframe, footer a").count(), 0);
  await p.getByRole("button", { name: "Load more songs" }).click();
  await p.locator(".native-results .stream-start").filter({ hasText: "Page two" }).click();
  assert.equal(await p.locator(".native-results .stream-start").count(), 3);
  assert.equal(await p.evaluate(() => window.lastQueue[0].id), "yt:nextTrack01");
  assert.equal(await p.getByRole("button", { name: "Load more songs" }).count(), 0);

  // Local offline import & playback still works
  await p.locator("nav").getByText("Library").click();
  await p.locator(".library").getByText("Downloads").click();
  await p.getByText("Import from phone").click();
  await p.locator(".song").getByText("Next file").waitFor();
  await p.locator(".song").getByText("My file").click();
  await p.locator(".now").getByText("My file").waitFor();

  assert.equal(await p.evaluate(()=>window.audioAccess),true);
  await p.context().setOffline(true);
  await p.locator("nav").getByText("Library").click();
  await p.locator(".library").getByText("On device",{exact:true}).click();
  await p.getByLabel("Filter phone music").fill("wav");
  await p.locator(".song").getByText("WAV track").click();
  assert.equal(await p.evaluate(()=>window.lastQueue[0].id),"device:42");
  assert.equal(await p.getByTitle("Remove download").count(),0);
  console.log("Simulated Android UI passed charts, search, native background queue, and local imports");
} finally {
  await browser.close();
  server.httpServer.close();
}
