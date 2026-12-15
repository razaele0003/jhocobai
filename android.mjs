import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const gradle = "android/app/build.gradle";
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const buildNumber = Number(process.env.GITHUB_RUN_NUMBER || 1);
writeFileSync(
  gradle,
  readFileSync(gradle, "utf8")
    .replace(/versionCode \d+/, "versionCode " + buildNumber)
    .replace(/versionName "[^"]+"/, 'versionName "' + version + '"'),
);
const res = "android/app/src/main/res/";
for (const [density, size] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  for (const name of [
    "ic_launcher",
    "ic_launcher_round",
    "ic_launcher_foreground",
  ]) {
    const pad = name.endsWith("foreground") ? Math.round(size * 0.625) : 0;
    await sharp("public/icon.svg")
      .resize(size, size)
      .extend({
        top: pad,
        bottom: pad,
        left: pad,
        right: pad,
        background: "#b699ff",
      })
      .png()
      .toFile(res + "mipmap-" + density + "/" + name + ".png");
  }
}
const manifest = "android/app/src/main/AndroidManifest.xml";
writeFileSync(
  manifest,
  readFileSync(manifest, "utf8").replace(
    "<application",
    '<application android:usesCleartextTraffic="false"',
  ),
);
