import { recommendations } from "./personal.js";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
const song = (id, artist, genre) => ({ id, artist, genre, title: id });
const target = song("Solar", "Sun", "Disco");
const trending = [
  song("Calm", "Forest", "Ambient"),
  song("Dawn", "Ray", "Disco"),
  song("Heat", "Sun", "Disco"),
];
const base = {
  trending,
  history: [],
  shelf: [],
  likes: [],
  lists: [],
  recent: [],
  downloads: [],
};
assert.deepEqual(recommendations(base), []);
for (const signal of [
  { likes: [target] },
  { recent: [target] },
  { downloads: [target] },
  { lists: [{ songs: [target] }] },
]) {
  const ranked = recommendations({ ...base, ...signal });
  assert.equal(ranked[0].id, "Solar");
  assert.equal(ranked[1].id, "Dawn");
  assert.equal(new Set(ranked.map((t) => t.id)).size, ranked.length);
}
const next = song("Second", "New", "Pop");
const ranked = recommendations({
  ...base,
  likes: [target],
  recent: [target],
  downloads: [target],
  history: ["second", "solar"],
  shelf: [
    { key: "second", songs: [next] },
    { key: "solar", songs: [target] },
  ],
});
assert.equal(ranked[0].id, "Second");
const server = await preview({
  preview: { host: "127.0.0.1", port: 4197, strictPort: true },
});
const b = await chromium
  .launch({ channel: "chrome" })
  .catch(() => chromium.launch());
try {
  const p = await b.newPage();
  p.setDefaultTimeout(6500);
  await p.route("**/api/jamendo?*", (r) => r.fulfill({ json: [] }));
  await p.route("https://api.openverse.org/**", (r) =>
    r.fulfill({ json: { results: [] } }),
  );
  await p.route("https://archive.org/advancedsearch.php*", (r) =>
    r.fulfill({ json: { response: { docs: [] } } }),
  );
  let appleCalls = 0;
  await p.route("**/api/apple?*", (r) =>
    r.fulfill({
      json: [
        { id: 1, title: "Original", artist: "Sun", released: "2020-03-01" },
        {
          id: 2,
          title: "New version " + ++appleCalls,
          artist: "Sun",
          released: "2026-01-01",
        },
      ],
    }),
  );
  await p.clock.install();
  await p.route("**/api/youtube?*", (r) => r.fulfill({ json: [] }));
  await p.route("https://api.audius.co/**", (r) => {
    const q = new URL(r.request().url()).searchParams.get("query");
    return r.fulfill({
      json: {
        data: (q === "second" ? [next] : q ? [target] : trending).map((t) => ({
          ...t,
          stream: { url: "https://cdn.example.org/tracks/cidstream/token123" },
          duration: 180,
          user: { name: t.artist },
          is_streamable: true,
          is_downloadable: true,
          is_download_gated: false,
        })),
      },
    });
  });
  await p.goto("http://127.0.0.1:4197");
  const input = p.locator('input[role="combobox"]');
  await input.fill("solar");
  await input.press("Enter");
  await p.locator(".song").getByText("Solar", { exact: true }).waitFor();
  await p.getByText("Newest first").click();
  await p
    .locator(".apple-results strong")
    .first()
    .getByText("New version 1")
    .waitFor();
  await p.clock.fastForward(901000);
  await p
    .locator(".apple-results strong")
    .first()
    .getByText("New version 2")
    .waitFor();
  assert.equal(appleCalls, 2);
  await p.locator("nav").getByText("Home").click();
  await p.locator(".cards").getByText("Solar", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => JSON.stringify(localStorage).includes("token123")),
    false,
  );
  await input.fill("second");
  await input.press("Enter");
  await p.locator(".song").getByText("Second", { exact: true }).waitFor();
  await p.locator("nav").getByText("Home").click();
  await p
    .locator(".recommendations strong")
    .first()
    .getByText("Second")
    .waitFor();
  await p.locator('.save-card [title="Download song"]').first().waitFor();
  await p.route("https://**/*", (r) => r.abort());
  await p.reload();
  await p.getByText("Made for you").waitFor();
  assert.equal(
    await p.locator(".cards strong").first().textContent(),
    "Second",
  );
  console.log(
    "All preference signals, local persistence and cached Home passed",
  );
} finally {
  await b.close();
  server.httpServer.close();
}
