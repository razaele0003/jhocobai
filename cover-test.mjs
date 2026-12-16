import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import sharp from "sharp";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4195, strictPort: true },
});
const browser = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
const tracks = [
  { id: "ZRRBr6", title: "ya twin (your mom edition)", cid: "first" },
  {
    id: "g5m3mZW",
    title: "Skrillex & ISOxo - fuze (Fly Alpaca Remix)",
    cid: "second",
  },
  { id: "unavailable", title: "Missing Artwork", cid: "missing" },
].map((t) => ({
  ...t,
  is_streamable: true,
  is_downloadable: true,
  is_download_gated: false,
  duration: 120,
  user: { name: "Artist" },
  artwork: {
    "480x480": "https://broken.example/content/" + t.cid + "/480x480.jpg",
    mirrors: ["https://mirror.example"],
  },
}));
try {
  const p = await browser.newPage({ viewport: { width: 1152, height: 700 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  const red = await sharp({
    create: { width: 100, height: 100, channels: 3, background: "#f00" },
  })
    .jpeg()
    .toBuffer();
  const blue = await sharp({
    create: { width: 100, height: 100, channels: 3, background: "#00f" },
  })
    .jpeg()
    .toBuffer();
  const requests = [];
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await p.route("**/api/jamendo?*", (r) => r.fulfill({ status: 503 }));
  await p.route("https://api.audius.co/**", (r) =>
    r.request().url().includes("/stream")
      ? r.abort()
      : r.fulfill({
          json: {
            data: r.request().url().includes("/unavailable?")
              ? tracks[2]
              : tracks,
          },
        }),
  );
  await p.route("https://discoveryprovider.audius.co/**", (r) => r.abort());
  await p.route("https://broken.example/**", (r) => r.abort());
  await p.route("https://mirror.example/**", async (r) => {
    const url = r.request().url();
    requests.push(url);
    if (url.includes("missing")) return r.abort();
    if (url.includes("first")) await held;
    return r.fulfill({
      contentType: "image/jpeg",
      body: url.includes("first") ? red : blue,
    });
  });
  await p.goto("http://127.0.0.1:4195");
  const second = 'img[src*="/second/"]';
  await p.locator(".cards " + second).waitFor();
  await p.locator(".song").nth(1).scrollIntoViewIfNeeded();
  await p.locator(".song " + second).waitFor();
  await p.locator(".song").nth(0).click();
  await p.locator(".song").nth(1).click();
  await p.locator(".now " + second).waitFor();
  release();
  await p.locator('.song img[src*="/first/"]').waitFor();
  assert.match(await p.locator(".now img").getAttribute("src"), /second/);
  assert.equal(
    await p.locator(".song img").last().getAttribute("src"),
    "/record.svg",
  );
  assert.equal(await p.locator('.song img[src="/icon.svg"]').count(), 0);
  await p.locator('input[role="combobox"]').fill("fuze");
  await p
    .locator(".pick " + second)
    .first()
    .waitFor();
  assert.equal(errors.length, 0);
  console.log(
    "Blocked primary, delayed former track, missing artwork and search fallback passed.",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
