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
  for (const mode of ["mirror", "openverse", "archive"]) {
    const p = await browser.newPage();
    await p.route("**/tracks/cidstream/**", (route) => route.abort());
    await p.route("https://api.audius.co/**", (route) => route.abort());
    if (mode !== "mirror")
      await p.route("https://discoveryprovider.audius.co/**", (route) =>
        route.abort(),
      );
    if (mode === "archive")
      await p.route("https://api.openverse.org/**", (r) => r.abort());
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
      {
        mirror: "discoveryprovider.audius.co",
        openverse: "cdn.freesound.org",
        archive: "archive.org",
      }[mode],
    );
    console.log("Playback passed", host);
    await p.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
