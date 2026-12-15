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
          methods: ["control", "offline", "importAudio"].map((name) => ({
            name,
            rtype: "promise",
          })),
        },
      ],
      nativePromise: async (plugin, method, params) => {
        const a = params?.action;
        if (method === "importAudio")
          return {
            song: {
              id: "local:abc",
              title: "My file",
              artist: "My artist",
              duration: 123,
            },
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
  await p.route("**/api/jamendo?*", (r) => r.fulfill({ status: 503 }));
  await p.route("https://api.audius.co/**", (r) =>
    r.fulfill({
      json: {
        data: ["One", "Two"].map((title, i) => ({
          id: "song" + i,
          title,
          user: { name: "Artist" },
          duration: 200,
          is_downloadable: !i,
          is_download_gated: false,
          is_streamable: true,
        })),
      },
    }),
  );
  await p.route("**/api/youtube?*", (r) =>
    r.fulfill({
      json: [{ id: "abcdefghijk", artist: "Artist", title: "Music video" }],
    }),
  );
  await p.goto("http://127.0.0.1:4186");
  assert.equal(await p.locator("nav").getByText("YouTube").count(), 0);
  await p.locator('[title="Save offline"]').waitFor();
  assert.equal(
    await p
      .getByText("Downloadable", { exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.locator(".song").nth(1).waitFor({ state: "detached" });
  await p.reload();
  await p.locator('[title="Save offline"]').waitFor();
  assert.equal(await p.locator(".song").count(), 1);
  await p.getByText("All music", { exact: true }).click();
  await p.locator(".song").nth(1).waitFor();
  await p.locator(".song").first().click();
  await p.locator('.tools [title="Save offline"]').click();
  await p.locator('.tools [title="Remove download"]').waitFor();
  await p.locator('.row [title="Remove download"]').waitFor();
  await p.locator('[title="Pause"]').waitFor();
  assert.equal(await p.locator('[title="Save offline"]').count(), 0);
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
  await p.locator(".song").getByText("My file").click();
  await p.locator(".now").getByText("My file").waitFor();
  assert.equal(await p.locator('input[type="url"]').count(), 0);
  await p.getByRole("combobox").fill("My artist");
  await p.getByRole("combobox").press("Enter");
  await p.locator(".song").getByText("My file").waitFor();
  console.log(
    "Simulated Android UI passed playback, downloads, gating, persistence and removal",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
