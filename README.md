<p align="center"><img src="public/icon.svg" width="80" alt="Jhocobai sunglasses icon"></p>
<h1 align="center">Jhocobai</h1>
<p align="center">Discover music, build playlists and keep listening as you browse.</p>
<p align="center"><a href="https://jhocobai.vercel.app/"><strong>Open the web player</strong></a> &middot; <a href="https://github.com/razaele0003/jhocobai/releases/latest/download/Jhocobai.apk"><strong>Download Android APK</strong></a> &middot; <a href="#deploy-to-vercel">Deploy your own</a></p>

## Web player

[![Jhocobai desktop home with Golden Hour, trending tracks, library sidebar and playback controls](docs/previews/desktop-web.png)](https://jhocobai.vercel.app/)

## Mobile app

| Home | Search | Queue |
| :---: | :---: | :---: |
| [![Mobile home with genre filters and the Golden Hour mix](docs/previews/mobile-home.png)](docs/previews/mobile-home.png) | [![Live suggestions with tracks and playlist controls](docs/previews/mobile-search.png)](docs/previews/mobile-search.png) | [![Playback queue with the current track highlighted in purple](docs/previews/mobile-queue.png)](docs/previews/mobile-queue.png) |

The Android app uses the same responsive interface shown here. These previews were captured in a mobile browser. Select any phone screen to view it full size.

## Search and autoplay

**Top match** compares Apple Music and Deezer releases with YouTube channels. It prefers matching artist and title metadata, including Topic uploads. A title ending a letter early can still match a release. A matching studio version in local or streaming audio must have the same artist and title and be within two seconds of the catalog duration. Search ranking estimates relevance and cannot verify authorship. Use **More matches** or include the artist in the query when songs share a title.

Play stays in Jhocobai. It checks for a saved or streaming audio match, then a matching YouTube recording. When the artist channel is unavailable, a video with the artist and title in its name and a duration within six seconds may be offered with its uploader shown. For other releases, a focused lookup runs when you tap Play. Apple Music and Deezer supply metadata and artwork only. If the app cannot find a full stream it reports the problem in place. Each service controls full playback and offline rights. On Android, **Library > Downloads > Import from phone** accepts multiple selected audio files. Saved songs appear in both online and offline searches.


**Worldwide** is the default on Home and in empty Search. **Latest** orders YouTube music chart videos by upload date, which can differ from the recording's release date. **Trending** interleaves regional charts by position. The region shown is a chart where the song appears. Use the country selector to narrow the chart. The server loads YouTube's supported regions in cached groups and keeps available results if some regions fail. Charts refresh about hourly. When a chart video fails to embed, the player can look for another matching upload and resume the queue. A chart is a selection of popular songs and releases can be missing or blocked in some locations.

**All music** searches YouTube without a country filter. Select **Load more** to continue through matches. Matching artist channels can also show a separate shelf of uploads. Apple Music searches up to 100 songs each from the US and the selected store. In Worldwide mode the second store is based on the query's writing system, with the Philippines as a fallback. Select **Newest first** to sort those matches by release date. Visible Home and Search catalogs refresh every 15 minutes and on return after that interval. Refresh pauses while an embedded player is open. Select a cover to play the release in the app. Full playback depends on account and regional availability. These results stay separate from the downloadable catalog.

Audio advances through the queue automatically unless Repeat One is enabled. Starting a single search result or switching from a video to audio adds available related tracks to the queue. The web version uses a visible YouTube playlist, subject to browser playback settings.

### Open-source research

- [Music Assistant recording comparison](https://github.com/music-assistant/server/blob/d5fbafb487/music_assistant/helpers/compare.py) uses provider identifiers, artist, version and duration evidence. Jhocobai keeps different versions separate and treats fuzzy text as a search hint only.
- [Metrolist search](https://github.com/MetrolistGroup/Metrolist/blob/bf556ededa/shared/src/commonMain/kotlin/com/metrolist/shared/viewmodels/SearchViewModel.kt) handles search jobs, filters and history independently. [InnerTune local search](https://github.com/z-huang/InnerTune/blob/bfba5ecb16/app/src/main/java/com/zionhuang/music/viewmodels/LocalSearchViewModel.kt) queries the device library. Jhocobai searches saved files even when online and cancels stale provider requests.
- [OuterTune download handling](https://github.com/OuterTune/OuterTune/blob/1b91406d75/app/src/main/java/com/dd3boh/outertune/playback/DownloadUtil.kt) separates playback and download caches. Jhocobai uses its own private offline store for permitted files and keeps service embeds online.

## Favorites and MP3 conversion

Tap a star on a song or a YouTube video to keep it in **Library > Favorites** on this device. Existing likes appear there automatically. Video favorites are bookmarks and still require internet access. In Search, a cloud identifies a streaming-only track. If the video search service is unavailable, retry in the app or choose a different recording.

**Library > Convert file to MP3** encodes the primary audio track of a local file you have permission to use. Supported formats depend on your browser or Android WebView. Files up to one hour are processed locally. The website downloads an MP3 and the APK saves the audio to Downloads. This feature does not extract audio from YouTube.

The converter loads [Mediabunny and its MP3 encoder](https://github.com/Vanilagy/mediabunny) (MPL 2.0) on demand and uses the [LAME MP3 encoder](https://lame.sourceforge.io/) (LGPL). See [third-party notices](public/audio-licenses.txt) for licenses and source links. Test with Chrome, FFmpeg and ffprobe installed using `npm run build` and `node media-test.mjs`.

## How it works

Home shows **Recently played** and a row of downloadable picks. If a searched song is streaming-only and has genre information, the player also looks for downloadable songs in that genre. After you search, listen, like, add to playlists or download music, **Made for you** ranks songs on this device. It considers artists, genres, recency and matching searches, and gives different artists a turn in the first row. Genre filters still show the selected genre.

The player keeps the most recent eight submitted search terms and up to 40 recent tracks locally. A separate cache stores up to ten result sets for seven days. Temporary Audius stream URLs stay in memory for up to three minutes. The website and Android app keep separate libraries. Search queries go to providers for results, but Jhocobai does not upload your recommendation profile. Clearing app or browser data removes the local history and library.

 Open Search for recommendations, then type to see matching songs and artists. Use the arrow keys and Enter or select a suggestion. Select a song to queue the displayed list, or use + to save it in a playlist. Likes, history and playlists live in local storage on each device. Clearing site data or uninstalling the APK removes them.

## Deploy to Vercel

1. Import [razaele0003/jhocobai](https://github.com/razaele0003/jhocobai) into Vercel. Use the repository root, the Vite preset, Node 22, `npm run build` and `dist`. Leave the root-level api directory in place for Vercel Functions.
2. Deploy. Audius playback and pasting public YouTube video links work without a developer key, subject to availability and embed permissions.
3. For optional YouTube title search, enable YouTube Data API v3 in Google Cloud. Restrict the key to that API. Add `YOUTUBE_API_KEY` to Vercel's server environment and redeploy. Never prefix this secret with VITE or place it in the APK. The public search endpoint shares the project quota. Configure Vercel rate limiting before promoting the app.

To test locally, use Node 22.12+ and run `npm ci`, then `npm run dev`. Use `vercel dev` for the server function. For the live browser test, run `npm run build`, install Chrome or run `npx playwright install chromium`, then `node smoke.mjs`. The test depends on a working Audius connection.

## Android player and offline music

Android 7.0 or later is required. The APK uses [Media3](https://developer.android.com/media/media3/session/background-playback) for audio playback. Android searches SoundCloud alongside the other catalogs. A [Chaquopy](https://chaquo.com/chaquopy/) Python runtime with [yt-dlp](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12) looks up public audio streams on the device. The player opens AAC, Opus or HLS directly. It stores track IDs and keeps temporary stream URLs in memory. No provider account, cookies or media files are bundled. Search providers receive queries and playback requests. This is an unofficial integration. Provider terms can restrict use, including audio separation and background playback. Check permissions before use or distribution. An upload can be incomplete, blocked, or removed even if its metadata is available.

Start an audio track to use the Android media notification and lock-screen controls. The controls shown depend on the device. To add the home-screen player, long-press an empty space on the home screen, open **Widgets** and place **Jhocobai Player**. Start a queue in the app before using the widget.

Android Home starts in **All music** mode and remembers your Home preference. Each new online search starts in **All music**. Select **Downloadable** to filter the current results without repeating the search. Offline searches use only saved tracks. Your existing library and queue are preserved. On the web the arrow opens the provider's file, which some browsers play directly. Use the browser's save option in that case.

Tap the download arrow beside the queue in Now Playing to save the current track while playback continues. A cloud indicates a streaming-only track. On the website, if a Jamendo artist allows downloads, the arrow checks the current permission and opens the file from Jamendo in your browser. On Android, **Save to phone** requests the artist-approved MP3 through the system download manager or browser. Check the phone's Downloads folder and use **Import from phone** to play the file offline.

For **Save offline** on Android, tap the arrow next to a track or in Now Playing. The APK saves the file directly in private storage. No link or external browser is needed. Use **Import from phone** in Downloads to copy an existing audio file into the app. The check mark means a local copy is ready. Open **Library &rarr; Downloads** to play saved tracks without a connection. Tap the check mark to remove a copy. Uninstalling removes downloads. Files stay inside the Android app and are limited to 250 MiB each.

Audius downloads require an artist-enabled, ungated download. Openverse results are limited to CC0 Freesound audio. Internet Archive results are filtered for CC0 MP3s. When Android reports no connection, Home and Search use your downloads and playback queues skip unavailable tracks. Video embeds require a visible online player. The Android audio queue can continue with the display locked. Force-stopping the app or turning off the phone ends playback.

## Android download

[Download the signed Jhocobai APK](https://github.com/razaele0003/jhocobai/releases/latest/download/Jhocobai.apk) or [view release notes and checksums](https://github.com/razaele0003/jhocobai/releases/latest). Open the downloaded APK on Android to install it.

If you previously installed a debug build, Android will require you to uninstall it before installing the signed release. Uninstalling clears local playlists, likes and history. Save a copy of any important track names first.

The APK bundles the website assets. To enable title search in the APK after deployment, add a GitHub Actions **variable** named `VITE_API_ORIGIN` containing the public Vercel HTTPS origin without a trailing slash. Run the workflow again. Only the public URL belongs in this variable.

To build locally from a fresh checkout, install JDK 21, Python 3.11 and Android SDK 35, run `npm ci`, `npm run build`, `npx cap add android`, and `node android.mjs`. From android run `./gradlew assembleDebug` or `gradlew.bat assembleDebug` on Windows. For later web changes use `npx cap sync android` and run node android.mjs after rebuilding. Set JHOCO_BUILD_PYTHON to a Python 3.11 executable if Gradle cannot find it.

## Spotify feature analysis and design decisions

Spotify's public help describes three important listening flows. This project implements the music essentials with independent artwork and a local library.

| Reference | Jhocobai behavior | Boundary |
| --- | --- | --- |
| [Search](https://support.spotify.com/us/article/search/) | Search Audius by text and explore genres. Submitted music searches also show matching YouTube music videos in a labeled section. | Results are tracks and videos. No lyrics index, podcast catalog or artist profiles. |
| [Your Library](https://support.spotify.com/us/article/your-library/) | Like tracks, create playlists, remove songs, revisit recent plays. | Device-local storage. No login or cloud sync. |
| [Play Queue](https://support.spotify.com/us/article/play-queue/) | Persistent player, queue view, skip, seek, shuffle and repeat one. | Selecting a list replaces the queue. Manual reordering and remote control are future work. |
| Discovery | Weekly trending tracks and filters provide a starting mix for new listeners. | Preferences stay on this device. |

Spotify's [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk/) requires eligible Premium accounts. This app uses [Audius](https://docs.audius.org/) for streamable, ungated tracks and links back to each playing track. Availability, API limits and rights depend on the provider. The app uses the Audius catalog for artist-enabled downloads.

[YouTube Search](https://developers.google.com/youtube/v3/docs/search/list) runs on submission, pagination, artist fallback, catalog refresh and focused recording lookup. The [default daily search quota](https://developers.google.com/youtube/v3/determine_quota_cost) is 100 calls per project, so 20 people making five distinct searches each could use it up. Direct links skip the search call. For a search with a matching audio title, **Play audio in background** closes the video and starts a separate music-provider track from the beginning. The recording may differ. Browser background playback depends on the OS and browser. The [official embed](https://developers.google.com/youtube/iframe_api_reference) stays visible and is removed when the page is hidden. The Android audio integration is separate from the embedded web player. See [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies).

Before a wider launch, test Android audio interruptions, screen rotation and video playback on physical devices, review provider terms and publish a privacy notice covering third-party requests to Audius, YouTube and the search server. This project is independent of Spotify.

## Backup music providers

The player uses fresh stream links returned by [Audius](https://docs.audius.org/) and retries its primary and mirror endpoints on failure. These two endpoints share one catalog. An outage may still affect both.

In **All music**, results from Jamendo and Audius appear together. Submitted searches also include CC0 audio from [Openverse](https://docs.openverse.org/api/reference/authentication_and_throttling.html) and selected [Internet Archive](https://archive.org/developers/md-read.html) collections. Results appear as each source responds. Full title matches rank first. Search shows the returned results from each provider without a shared 30-song cutoff. Each service still has its own catalog, result limits and availability. Providers receive the query when used.

When playback fails, the player can switch to another provider if the normalized title and artist match and durations differ by at most two seconds. This metadata check cannot guarantee identical recordings. A fresh lookup requires a connection and an active app. Jamendo, SoundCloud and YouTube streams do not enter the Android offline library.

[SoundCloud](https://developers.soundcloud.com/docs/api/rate-limits) publishes separate default limits for search and playback. Its [terms](https://developers.soundcloud.com/docs/api/terms-of-use) rule out offline listening. [Jamendo](https://devportal.jamendo.com/api_terms_of_use) restricts free use to noncommercial projects and prohibits offline access. Set `JAMENDO_CLIENT_ID` in Vercel and redeploy to enable Jamendo as the first streaming source for **All music**. Use a registered [developer app](https://devportal.jamendo.com/) and confirm your use meets Jamendo's terms. With no ID, no matches or a provider error, the player tries Audius. Jamendo playback requires connectivity and links back to the artist's track. Jhocobai never saves Jamendo audio offline. SoundCloud streaming in the APK uses public audio playlists and skips results of 30 seconds or less.

After building, run node streams-test.mjs for global charts and provider fallbacks, node personal-test.mjs for local rankings and persistence, node suggestion-test.mjs for cached suggestions, node fallback-test.mjs for provider outages, and node android-ui-test.mjs for the simulated Android bridge with the network blocked. A physical device is still needed to test native media playback and controls.

The production website is https://jhocobai.vercel.app. Android builds use this origin for YouTube title search. The YouTube key is restricted to YouTube Data API v3 and configured for production only.
