import sharp from "sharp";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
cpSync("native", "android/app/src/main", { recursive: true });
cpSync("native-test", "android/app/src/androidTest/java/app/jhocobai/music", { recursive: true });
const gradle = "android/app/build.gradle";
const manifest = "android/app/src/main/AndroidManifest.xml";
const existing = readFileSync(manifest, "utf8");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const buildNumber = Number(process.env.GITHUB_RUN_NUMBER || 1);
const rootGradle = "android/build.gradle";
let root = readFileSync(rootGradle, "utf8");
if (!root.includes("com.chaquo.python:gradle:"))
  root = root.replace(
    "dependencies {",
    'dependencies {\n        classpath "com.chaquo.python:gradle:17.2.0"',
  );
if (!root.includes("details.requested.name.startsWith('kotlin-stdlib')"))
  root = root.replace(
    "allprojects {",
    `allprojects {
    configurations.all {
        resolutionStrategy.eachDependency { details ->
            if (details.requested.group == 'org.jetbrains.kotlin' && details.requested.name.startsWith('kotlin-stdlib')) {
                details.useVersion '1.8.22'
            }
        }
    }`,
  );
writeFileSync(rootGradle, root);
let app = readFileSync(gradle, "utf8");
if (!app.includes("com.chaquo.python")) {
  app = app
    .replace(
      "apply plugin: 'com.android.application'",
      "apply plugin: 'com.android.application'\napply plugin: 'com.chaquo.python'",
    )
    .replace(
      /minSdkVersion .+/,
      'minSdkVersion 24\n        ndk { abiFilters "arm64-v8a", "armeabi-v7a", "x86_64", "x86" }',
    );
  app += `
chaquopy {
    defaultConfig {
        version = "3.11"
        if (System.getenv("JHOCO_BUILD_PYTHON")) buildPython(System.getenv("JHOCO_BUILD_PYTHON"))
        pip { install("yt-dlp==2026.12.12") }
    }
}
`;
}
if (!app.includes("androidx.media3:media3-exoplayer:"))
  app = app.replace(
    /dependencies \{/,
    `dependencies {
    implementation "androidx.media3:media3-exoplayer:1.5.1"
    implementation "androidx.media3:media3-session:1.5.1"`,
  );
if (!app.includes("androidx.media3:media3-exoplayer-hls:"))
  app = app.replace(
    'implementation "androidx.media3:media3-exoplayer:1.5.1"',
    'implementation "androidx.media3:media3-exoplayer:1.5.1"\n    implementation "androidx.media3:media3-exoplayer-hls:1.5.1"',
  );
writeFileSync(
  gradle,
  app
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
if (!existing.includes(".PlaybackService"))
  writeFileSync(
    manifest,
    existing
      .replace(
        "</application>",
        `
        <service android:name=".PlaybackService" android:foregroundServiceType="mediaPlayback" android:exported="false">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService"/>
            </intent-filter>
        </service>
        <receiver android:name=".PlayerWidget" android:label="Jhocobai Player" android:exported="false">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE"/></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/player_info"/>
        </receiver>
    </application>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"/>
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>
    <uses-permission android:name="android.permission.WAKE_LOCK"/>`,
      )
      .replace(
        /<application(?! android:usesCleartextTraffic)/,
        '<application android:usesCleartextTraffic="false"',
      ),
  );

const installed = readFileSync(manifest, "utf8");
if (!installed.includes("android.permission.ACCESS_WIFI_STATE"))
  writeFileSync(
    manifest,
    installed.replace(
      "</manifest>",
      '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>\n</manifest>',
    ),
  );

const audioManifest = readFileSync(manifest,"utf8");
if(!audioManifest.includes("android.permission.READ_MEDIA_AUDIO"))
  writeFileSync(manifest,audioManifest.replace("</manifest>",`
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO"/>
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/>
</manifest>`));
