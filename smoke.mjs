import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4182, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:4182");
  await page.locator(".cards button").first().waitFor({ timeout: 15000 });
  await page.locator(".primary").click();
  await page.locator("audio").evaluate((a) => a.currentTime);
  await page.locator('[title="Add to Favorites"]').first().click();
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime > 0,
    {},
    { timeout: 20000 },
  );
  console.log("Audio playing");
  await page.locator("main").evaluate((m) => (m.scrollTop = 0));
  await page.screenshot({ path: "desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "phone.png" });
  assert.equal(await page.locator("nav").getByText("YouTube").count(), 0);
  await page.fill('input[aria-label="Search"]', "https://youtu.be/dQw4w9WgXcQ");
  await page.keyboard.press("Enter");
  await page.waitForSelector("iframe");
  assert(await page.locator("audio").evaluate((a) => a.paused));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("nav").getByText("Library").click();
  await page.locator(".library").getByText("Favorites").click();
  assert.equal(await page.locator(".row").count(), 1);
  console.log("YouTube handoff and saved likes passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
