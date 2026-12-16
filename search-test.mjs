import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4183, strictPort: true },
});
const b = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const p = await b.newPage();
  p.setDefaultTimeout(14000);
  let ytCalls = 0;
  p.on("request", (r) => {
    if (r.url().includes("/api/youtube")) ytCalls++;
  });
  p.on("pageerror", console.error);
  await p.goto("http://127.0.0.1:4183");
  await p.locator(".cards button").first().waitFor();
  const input = p.locator('input[role="combobox"]');
  await input.click();
  await p.locator(".hint").filter({ hasText: "Recommended" }).waitFor();
  await input.fill("pa");
  await p
    .getByRole("option", { name: "Parokya Ni Edgar", exact: true })
    .waitFor();
  await p.locator(".pick").first().waitFor();
  await p
    .locator(".pick img")
    .first()
    .evaluate((i) => i.decode().catch(() => {}));
  await p.screenshot({ path: "dist/suggestions.png" });
  await input.press("ArrowDown");
  await input.press("Enter");
  assert.equal(await input.inputValue(), "Parokya Ni Edgar");
  assert.equal(await p.locator(".suggestions").count(), 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("nav").getByText("Search").click();
  await p.locator(".suggestions").waitFor();
  await input.fill("chill");
  await p.locator(".pick").first().waitFor();
  await p.screenshot({ path: "dist/phone-search.png" });
  await p.locator('.pick [title="Add to playlist"]').first().click();
  await p.locator(".modal").waitFor();
  await p.locator(".modal button").first().click();
  await input.click();
  await p.locator(".pick [role=option]").first().click();
  assert.equal(await p.locator(".suggestions").count(), 0);
  await p.locator("nav").getByText("Search").click();
  await input.fill("pan");
  await p.getByRole("option", { name: "Panata", exact: true }).waitFor();
  await input.press("Escape");
  assert.equal(ytCalls, 1);
  console.log(
    "Recommendations, live tracks, keyboard, playlist, playback selection and YouTube suggestions passed",
  );
} finally {
  await b.close();
  server.httpServer.close();
}
