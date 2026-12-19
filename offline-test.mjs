import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4194, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome", args: ["--mute-audio"] })
  .catch(() => chromium.launch());
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 820 } });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => console.log(e.message));
  let popups = 0;
  page.on("popup", () => popups++);
  page.on("download", () => popups++);
  const wav = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=4",
    "-c:a",
    "libopus",
    "-f",
    "webm",
    "pipe:1",
  ]);
  let reject = true;
  await page.route("**/api/offline", (route) => {
    assert.equal(route.request().postData(), "fixture0001");
    if (reject) return route.fulfill({ status: 502 });
    return route.fulfill({
      contentType: "audio/webm",
      headers: { "X-Audio-Length": String(wav.length) },
      body: wav,
    });
  });
  await page.route("**/api/youtube?*", (r) =>
    r.fulfill({
      json: {
        items: [
          { id: "fixture0001", title: "Demo", artist: "Test", duration: 144 },
        ],
      },
    }),
  );
  await page.route("https://**", (r) => r.abort());
  await page.goto("http://127.0.0.1:4194/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const field = page.getByRole("combobox", { name: "Search" });
  await field.fill("demo");
  await field.press("Enter");
  await page.getByRole("button", { name: "Videos", exact: true }).click();
  const button = page.getByRole("button", { name: "Download MP3 - Demo" });
  await button.click();
  await page.getByText(/Could not save this source/).click();
  assert.equal(await page.locator(".saved-mark").count(), 0);
  reject = false;
  await button.click();
  await page.locator(".saved-mark").click();
  await page.locator(".song").getByText("Demo").waitFor();
  assert.equal(popups, 0);
  await page.context().setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Saved songs" }).waitFor();
  await page.locator(".song").getByText("Demo").click();
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.2,
  );
  assert.equal(await page.locator("iframe").count(), 0);
  assert.equal(
    await page.evaluate(async () =>
      (await fetch(document.querySelector("audio").src)).headers.get(
        "content-type",
      ),
    ),
    "audio/mpeg",
  );
  await page.locator("nav").getByText("Library").click();
  await page.locator(".library").getByText("Downloads").click();
  await page.getByTitle("Remove download").click();
  await page.getByText("0 saved in this browser").waitFor();
  const files=["wav","mp3"].map(ext=>({
    name:"Local music."+ext, mimeType:ext==="mp3"?"audio/mpeg":"audio/wav",
    buffer:execFileSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","sine=frequency=330:duration=3","-f",ext,"pipe:1"])
  }));
  await page.getByLabel("Choose music files").setInputFiles(files);
  await page.getByText("2 saved in this browser").waitFor();
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator(".song").first().click();
  await page.waitForFunction(()=>document.querySelector("audio").currentTime>0.2);
  assert.equal(await page.locator(".song").count(),2);
  console.log(
    "Passed: failed download, MP3 conversion, no popup, offline reload, playback and removal",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
