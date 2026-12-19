import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const assets = readdirSync("dist/assets")
  .filter((name) => /\.(js|css)$/.test(name))
  .map((name) => "/assets/" + name);
const files = [
  "/",
  "/icon.svg",
  "/record.svg",
  "/jhoco.svg",
  "/jhoco.png",
  ...assets,
];
const worker = readFileSync("offline-worker.js", "utf8");
const version = createHash("sha256")
  .update(worker)
  .update(readFileSync("dist/index.html"))
  .update(JSON.stringify(files))
  .digest("hex")
  .slice(0, 16);
writeFileSync(
  "dist/sw.js",
  "const cacheName='jhoco-shell-" +
    version +
    "', files=" +
    JSON.stringify(files) +
    ";\n" +
    worker,
);
