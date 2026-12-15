import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4191, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  for (const all of [false, true]) {
    const p = await browser.newPage();
    await p.route("https://api.audius.co/**", (route) => route.abort());
    if (all)
      await p.route("https://discoveryprovider.audius.co/**", (route) =>
        route.abort(),
      );
    await p.goto("http://127.0.0.1:4191");
    await p.locator(".primary:enabled").click({ timeout: 20000 });
    await p.waitForFunction(
      () => document.querySelector("audio").currentTime > 0,
      null,
      { timeout: 18000 },
    );
    const host = await p
      .locator("audio")
      .evaluate((a) => new URL(a.src).hostname);
    assert.equal(
      host,
      all ? "cdn.freesound.org" : "discoveryprovider.audius.co",
    );
    console.log("Playback passed", host);
    await p.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
