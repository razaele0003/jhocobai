import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4188, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  const requests = [];
  const song = (title) => ({
    id: title.replaceAll(" ", ""),
    title,
    user: { name: "Artist" },
    is_streamable: true,
    is_downloadable: true,
    is_download_gated: false,
    duration: 180,
  });
  await page.route("https://api.audius.co/**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get("query");
    if (!q) return route.fulfill({ json: { data: [song("Ocean Lights")] } });
    requests.push([q, params.get("limit")]);
    if (q === "river")
      return route.fulfill({ json: { data: [song("River Blue")] } });
    // Hold fresh results until the next query cancels them.
    await new Promise((resolve) =>
      route.request().response().then(resolve).catch(resolve),
    );
  });
  await page.route("**/api/deezer?*", (r) =>
    r.fulfill({ json: [{ artist: "Maroon 5", title: "She Will Be Loved" }] }),
  );
  await page.goto("http://127.0.0.1:4188");
  await page.locator(".cards button").first().waitFor();
  const input = page.locator('input[role="combobox"]');
  await input.click();
  const timing = await page.evaluate(async () => {
    const field = document.querySelector("[role=combobox]");
    const times = [];
    for (const value of ["o", "oc", "oce", "ocea", "ocean", "oce", "oc", "o"]) {
      const start = performance.now();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise(requestAnimationFrame);
      if (
        !document.querySelector(".pick")?.textContent.includes("Ocean Lights")
      )
        throw Error("Missing local match");
      times.push(performance.now() - start);
    }
    return times.map(Math.round);
  });
  console.log("Local matches present by next animation frame (ms)", timing);
  await input.fill("river");
  await page.locator(".pick").getByText("River Blue").waitFor();
  await input.fill("river b");
  await page.locator(".pick").getByText("River Blue").waitFor();
  await page
    .waitForRequest("**/tracks/search?**query=river+b*", { timeout: 1500 })
    .catch(() => {});
  await input.fill("river");
  assert.equal(
    await page
      .locator(".pick")
      .first()
      .innerText()
      .then((s) => s.includes("River Blue")),
    true,
  );
  assert.equal(requests.filter(([q]) => q === "river").length, 1);
  assert.ok(requests.every(([, limit]) => limit === "8"));
  assert.equal(await page.getByText(/Finding songs/).count(), 0);
  await input.fill("She Will Be love");
  await page
    .getByRole("option", { name: "Maroon 5 - She Will Be Loved" })
    .waitFor();
  console.log("Artist and title, cached prefix and backspace checks passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
