import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const outDir = process.env.BRAZIL_SHOTS_DIR || "";

const server = await preview({
  preview: { host: "127.0.0.1", port: 4189, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("http://127.0.0.1:4189", { waitUntil: "domcontentloaded" });
  const trigger = page.locator(".brazil-trigger");
  await trigger.waitFor({ state: "visible", timeout: 8000 });
  const btnLoaded = await trigger
    .locator("img")
    .evaluate((img) => img.complete && img.naturalWidth > 0);
  assert.equal(btnLoaded, true, "Side button image should load");
  if (outDir) await page.screenshot({ path: `${outDir}/brazil_desktop_idle.png` });

  // Click side button -> walks out from side -> centers -> dances
  await trigger.click();
  await page.locator(".brazil-stage.entering").waitFor({ timeout: 3000 });
  await page.waitForTimeout(450);
  if (outDir)
    await page.screenshot({ path: `${outDir}/brazil_desktop_entering.png` });

  await page.locator(".brazil-stage.dancing").waitFor({ timeout: 3000 });
  await page.waitForTimeout(550);
  const danceImg = page.locator(".brazil-figure");
  const danceRect = await danceImg.boundingBox();
  assert.ok(danceRect && danceRect.height > 200, "Dancer should be visible at hero size");
  const centerX = danceRect.x + danceRect.width / 2;
  assert.ok(
    Math.abs(centerX - 640) < 40,
    `Dancer should be horizontally centered (got centerX=${centerX})`,
  );
  const bg = await danceImg.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(bg, "rgba(0, 0, 0, 0)", "Dancer image must have transparent background");
  if (outDir)
    await page.screenshot({ path: `${outDir}/brazil_desktop_dancing.png` });

  // Click dancer to walk back to the side
  await page.locator(".brazil-gait").click();
  await page.locator(".brazil-stage.exiting").waitFor({ timeout: 2000 });
  await page.locator(".brazil-stage").waitFor({ state: "detached", timeout: 3000 });
  assert.equal(await trigger.evaluate((el) => el.classList.contains("away")), false);

  // Mobile verification (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  if (outDir) await page.screenshot({ path: `${outDir}/brazil_mobile_idle.png` });
  await trigger.click();
  await page.locator(".brazil-stage.dancing").waitFor({ timeout: 3000 });
  await page.waitForTimeout(600);
  const mRect = await danceImg.boundingBox();
  const mCenterX = mRect.x + mRect.width / 2;
  assert.ok(
    Math.abs(mCenterX - 195) < 30,
    `Mobile dancer should be centered (got ${mCenterX})`,
  );
  if (outDir)
    await page.screenshot({ path: `${outDir}/brazil_mobile_dancing.png` });

  assert.deepEqual(errors, [], "Zero runtime page errors");
  console.log("Brazil dance side button, walk-in, center dance, and exit passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
