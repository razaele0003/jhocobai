import { chromium } from "playwright";
import { preview } from "vite";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4199, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  p.on("pageerror", (e) => console.log(e.message));
  p.setDefaultTimeout(10000);
  const file = "dist/fixture.mp4";
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=black:s=160x120:r=1:d=15",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=15",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    file,
  ]);
  await p.route("https://api.audius.co/**", (r) =>
    r.fulfill({
      json: {
        data: [
          {
            id: "abc",
            title: "Test song",
            duration: 90,
            user: { name: "Tester" },
            is_streamable: true,
          },
        ],
      },
    }),
  );
  await p.route("**/api/jamendo?*", (r) => r.fulfill({ json: [] }));
  await p.route("https://archive.org/**", (r) => r.abort());
  await p.route("https://api.openverse.org/**", (r) => r.abort());
  let calls = 0;
  await p.route("**/api/youtube?*", (r) =>
    ++calls === 1
      ? r.fulfill({ status: 502 })
      : r.fulfill({
          json: [
            { id: "abcdefghijk", title: "Test video", artist: "Test channel" },
          ],
        }),
  );
  await p.goto("http://127.0.0.1:4199");
  await p.locator(".row .favorite").click();
  await p.locator('input[role="combobox"]').fill("test");
  await p.locator('input[role="combobox"]').press("Enter");
  await p.getByText("Retry videos").click();
  await p.locator(".video-card .favorite").click();
  await p.reload();
  await p.locator("nav").getByText("Library").click();
  await p.locator(".library").getByText("Favorites").click();
  await p.locator(".video-card").getByText("Test video").waitFor();
  await p.locator(".song").getByText("Test song").waitFor();
  assert.equal(await p.locator(".favorite[aria-pressed=true]").count(), 2);
  await p.locator(".video-card .favorite").click();
  await p.locator(".row .favorite").click();
  assert.equal(await p.locator(".favorite").count(), 0);
  console.log("Video search retry, Favorites persistence and removal passed");
  await p.locator("nav").getByText("Library").click();
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    p.locator(".converter input").setInputFiles(file),
  ]);
  const result = await download.path();
  const details = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-show_entries",
        "stream=codec_name,duration",
        "-of",
        "json",
        result,
      ],
      { encoding: "utf8" },
    ),
  );
  assert.equal(details.streams[0].codec_name, "mp3");
  assert.ok(Math.abs(+details.streams[0].duration - 15) < 0.3);
  console.log(
    download.suggestedFilename(),
    details,
    readFileSync(result).length,
  );
  await p.addInitScript(() => {
    window.androidBridge = {};
    window.transfer = { bytes: 0, count: 0 };
    window.Capacitor = {
      PluginHeaders: [
        {
          name: "JhocoMusic",
          methods: ["control", "offline", "saveMp3"].map((name) => ({
            name,
            rtype: "promise",
          })),
        },
      ],
      nativePromise: async (plugin, method, params) => {
        if (method === "offline") return { ids: [] };
        if (method === "saveMp3") {
          const { offset, data, total, name } = params;
          if (offset !== window.transfer.bytes) throw Error("Wrong offset");
          window.transfer.bytes += atob(data).length;
          window.transfer.count++;
          if (window.transfer.bytes === total)
            return {
              song: {
                id: "local:converted",
                title: name,
                artist: "On device",
                duration: 15,
              },
            };
          return {};
        }
        return { generation: 0, index: 0, pos: 0, playing: false };
      },
    };
  });
  await p.reload();
  await p.locator("nav").getByText("Library").click();
  await p.locator(".converter input").setInputFiles(file);
  await p
    .locator(".converter [role=status]")
    .getByText(/saved in Downloads/)
    .waitFor();
  const transfer = await p.evaluate(() => window.transfer);
  assert.ok(transfer.count > 1);
  assert.equal(transfer.bytes, readFileSync(result).length);
  await p.context().setOffline(true);
  await p.locator(".library").getByText("Downloads", { exact: true }).click();
  await p.locator(".song").getByText("fixture").waitFor();
  console.log(
    "Android bridge received all MP3 chunks and showed the track offline",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
