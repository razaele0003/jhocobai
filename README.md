<p align="center"><img src="public/icon.svg" width="80" alt="Jhocobai sunglasses icon"></p>
<h1 align="center">Jhocobai</h1>
<p align="center">Open-source music streaming player for web and Android — global charts, search, playlists, background playback, and local MP3 support.</p>
<p align="center"><a href="https://jhocobai.vercel.app/"><strong>Open the web player</strong></a> &middot; <a href="https://github.com/razaele0003/jhocobai/releases/latest/download/Jhocobai.apk"><strong>Download Android APK</strong></a></p>

## Music catalog & architecture

Jhocobai uses a single clean mainstream music pipeline:

1. **YouTube Music (`ytmusicCatalog.js`) + YouTube Data API v3 fallback (`youtubeCatalog.js`)**: Powers global & regional charts, latest releases, mainstream song search, live autocomplete suggestions, and **Smart Radio** (`RDAMVM` endless related mixes).
2. **Classic v1.0.0 direct audio (`catalog.js`)**: Audius v1 (primary + mirror) with Openverse v1 fallback for instant direct `<audio>` streaming, genre-filtered Top tracks, and artist-enabled downloads.
3. **Synced lyrics — LRCLIB** (`Lyrics.jsx`): Uses the free, open-source [LRCLIB](https://lrclib.net/) API for time-synced (`.lrc`) and plain lyrics right inside the player.
4. **Background playback on Android**: The APK uses Android's Media3 `MediaSessionService` (`ExoPlayer`) so songs keep playing with the screen locked, with lock-screen media controls, auto-play next track, shuffle, repeat, and a home-screen widget.
5. **Offline & local tools**: Import local audio files on Android (**Library > Downloads > Import from phone**), or convert local video/audio files to MP3 on-device (**Library > Convert file to MP3**).
6. **Brazil Dance widget**: Click the floating **DANCE** button on the bottom-right side to trigger the transparent walk-out Brazil dance animation.

## Search and playback coverage

Web search opens **Audio** first. This uses the browser audio player for Audius and Openverse and keeps embedded videos out of autoplay. Click the cover in the bottom bar to toggle Now Playing, lyrics and the upcoming queue. Browser media controls depend on the operating system. Direct audio availability varies and user uploads can differ from official recordings.

**YouTube Music** opens art tracks in a visible YouTube embed. **Videos** keeps other uploads separate. **Related** builds a mix from the leading result. **Albums** and **Playlists** open track lists inside Jhocobai, limited to the first collection page. All these tabs use embedded playback.

The category design was informed by [Musify's search page](https://github.com/gokadzev/Musify/blob/master/lib/screens/search_page.dart). Run `node web-search-test.mjs` after building to check the mobile web flow with fixture data.

Search combines songs, music videos and general results in parallel. Exact artist matches rank first. Country selections apply to song searches and subsequent pages. Worldwide search uses the US catalog context. Availability varies by provider, location and device. A search result does not guarantee a playable stream.

The Android player builds a queue of up to 50 songs from a search selection. It can retry a failed network stream once and use matching recordings when available. Screen-off playback requires the phone to stay powered on and online for streams. The web player uses the embedded YouTube player.

Design references include [SimpMusic](https://github.com/maxrave-dev/SimpMusic) for parallel searches, [Nuclear](https://github.com/nukeop/nuclear) for alternate sources, [Metrolist](https://github.com/MetrolistGroup/Metrolist) for playback recovery, and [Limusic](https://github.com/SimoHypers/limusic) for queue management.

## Music on this device

Android asks for music access on first launch. Open **Library > On device** to filter or refresh tracks indexed by Android. Local playback reads the original file through MediaStore. No copy or upload is required. Use **Downloads > Import from phone** to copy individual files outside the indexed library. Protected files and unsupported codecs may be unplayable.

On the web, choose **Add music from this device** to select audio files or a supported folder. Copies are saved to IndexedDB for this browser. Open the website online first to cache the player. Clearing site data removes saved copies. Conversion from a public video requires a reachable audio source and permission to download. A provider may reject the hosted request. Imported files work independently.

Run `node offline-test.mjs` after the web build to check offline startup and audio playback. The Android instrumented test `app.jhocobai.music.DeviceMusicTest` creates a temporary WAV, locates it through MediaStore, plays it muted and removes the fixture on Android 10 or newer.

## Copyright & takedown notice

Jhocobai is an **open-source, non-commercial personal project** hosted publicly on GitHub.

- Jhocobai **does not host, store, or distribute** any copyrighted audio files. All online tracks are streamed directly from public third-party sources, and all rights remain with their respective artists, labels, and copyright owners.
- If you are a copyright owner or authorized representative and want specific content, references, or integrations removed from this repository, please [open an issue on GitHub](https://github.com/razaele0003/jhocobai/issues) and it will be addressed promptly.
- This project is independent and is not affiliated with Spotify, YouTube, or Google.

## Local development & testing

```bash
npm ci
npm run build
node recordings-test.mjs
node streams-test.mjs
node android-ui-test.mjs
node brazil-dance-test.mjs
```

To build the Android APK locally (JDK 21, Python 3.11, Android SDK 35):

```bash
npm run build
npx cap add android
node android.mjs
cd android && ./gradlew assembleDebug
```
