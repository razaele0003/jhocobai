import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Download,
  Cloud,
  CircleCheck,
  LoaderCircle,
  Star,
  FileMusic,
  Search,
  Library,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  ListMusic,
  Plus,
  X,
  Clock3,
  Repeat,
  Shuffle,
  Headphones,
} from "lucide-react";
import Cover, { music } from "./Cover.jsx";
import { Capacitor } from "@capacitor/core";
import "./style.css";
import Discover from "./Discover.jsx";
import ReleaseResults from "./ReleaseResults.jsx";
import StreamShelf from "./StreamShelf.jsx";
import {
  useRegionalMusic,
  rankStreams,
  useStreamSearch,
  combineStreams,
  musicStreams,
} from "./streams.js";
import { audioQueue } from "./audioQueue.js";
import VideoPlayer from "./VideoPlayer.jsx";
import BrazilDance from "./BrazilDance.jsx";
import {
  matchReleases,
  chartRecording,
  matchesLibrary,
  sameAudio,
  playbackVideos,
} from "./recordings.js";
import {
  catalog,
  downloadUrl,
  downloadSource,
  downloadableTracks,
  directLink,
  findBackup,
  streamRoutes,
  provider,
} from "./catalog.js";
import { readShelf, updateShelf, recommendations } from "./personal.js";
const android = Capacitor.getPlatform() === "android";

const time = (n) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
function saved(key, initial) {
  const [value, set] = useState(
    () => JSON.parse(localStorage.getItem(key)) ?? initial,
  );
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      localStorage.removeItem("home-catalog-v1");
      localStorage.setItem(key, JSON.stringify(value));
    }
  }, [key, value]);
  return [value, set];
}
function videoId(q) {
  try {
    const u = new URL(q);
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : /^(www\.|m\.|music\.)?youtube\.com$/.test(u.hostname)
          ? u.searchParams.get("v") || u.pathname.split("/")[2]
          : "";
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
function App() {
  const [homeDownloads, setHomeDownloads] = saved(
    android ? "android-home-filter-v2" : "downloads-only",
    false,
  );
  const [shelf, setShelf] = useState(readShelf);
  const cachedHome = shelf.find((entry) => !entry.key)?.songs;
  const [page, go] = useState("Home"),
    [results, setTracks] = useState(cachedHome || []),
    [term, submit] = useState(""),
    [genre, filter] = useState("All"),
    [status, message] = useState("Loading music…");
  const [searchDownloads, setSearchDownloads] = useState(false);
  const downloadsOnly = page === "Search" ? searchDownloads : homeDownloads;
  const restrictCatalog = page === "Home" && homeDownloads;
  const tracks = useMemo(
    () => (downloadsOnly ? downloadableTracks(results) : results),
    [results, downloadsOnly],
  );
  const [likes, like] = saved("likes", []),
    [lists, save] = saved("playlists", []),
    [recent, log] = saved("recent", []);
  const [favoriteVideos, saveVideos] = saved("favorite-videos", []);
  const [newest, setNewest] = saved("apple-newest", false);
  const [deezerSongs, setDeezerSongs] = useState([]);
  const [appleSongs, setAppleSongs] = useState([]);
  const [resolving, setResolving] = useState("");
  const resolveRequest = useRef(null);
  const videoController = useRef(null);
  const [videoPlayback, setVideoPlayback] = useState({});
  const [releaseSession, setReleaseSession] = useState(null);
  const [embedError, setEmbedError] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [upcomingVideos, setUpcomingVideos] = useState([]);
  const [videoQueue, setVideoQueue] = useState([]);
  const [region, setRegion] = saved("stream-region", "WORLD");
  const [latestUploads, setLatestUploads] = saved("stream-latest", true);
  const [videoRetry, retryVideo] = useState(0);
  const [conversion, setConversion] = useState("");
  const [converting, setConverting] = useState(false);
  const picker = useRef(null);
  async function convertFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || converting) return;
    setConverting(true);
    setConversion("Reading audio...");
    try {
      const { convert, saveMp3 } = await import("./mp3.js");
      const blob = await convert(file, (p) =>
        setConversion("Converting to MP3 " + p + "%"),
      );
      setConversion("Saving MP3...");
      const name = file.name.replace(/\.[^.]+$/, "") || "Converted track";
      const song = await saveMp3(blob, name, android ? music : null);
      if (song)
        setDownloads((old) => [song, ...old.filter((t) => t.id !== song.id)]);
      setConversion(
        song ? song.title + " saved in Downloads." : "MP3 download started.",
      );
    } catch (e) {
      setConversion(
        e instanceof RangeError
          ? "Choose audio up to one hour long."
          : "Could not convert this file. Check storage and try an unprotected MP4 or WebM with audio.",
      );
    } finally {
      setConverting(false);
    }
  }
  const [queue, setQueue] = useState([]),
    [index, select] = useState(0),
    [playing, play] = useState(false),
    [pos, seek] = useState(0),
    [repeat, loop] = useState(false),
    [shuffle, mix] = useState(false);
  const [adding, add] = useState(null),
    [video, watch] = useState(""),
    [error, fail] = useState(""),
    [retry, reload] = useState(0);
  const input = useRef();
  const [history, remember] = saved("search-history", []);
  const audio = useRef(),
    current = queue[index],
    home = page === "Home";
  const [downloads, setDownloads] = saved("downloads", []);
  const [connected, setConnected] = useState(navigator.onLine);
  useEffect(() => {
    const changed = () => setConnected(navigator.onLine);
    window.addEventListener("offline", changed);
    window.addEventListener("online", changed);
    return () => {
      window.removeEventListener("offline", changed);
      window.removeEventListener("online", changed);
    };
  }, []);
  const offlineMode = android && !connected;
  const [refreshTick, refreshCatalog] = useState(0);
  const lastScope = useRef("");
  useEffect(() => {
    if (!connected || (!home && page !== "Search") || video) return;
    const period = 15 * 60 * 1000;
    let checked = Date.now();
    function check() {
      if (document.hidden || Date.now() - checked < period) return;
      checked = Date.now();
      refreshCatalog((n) => n + 1);
    }
    const timer = setInterval(check, period);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [connected, home, page, term, genre, video]);
  const offlineHome = offlineMode && home;
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const offline = (t) => downloads.some((d) => d.id === t.id);
  const personalized =
    (home || (page === "Search" && !term)) && genre === "All";
  const recentTracks = offlineHome ? recent.filter(offline) : recent;
  const latest = shelf.find((e) => e.key === history[0]?.toLowerCase())
    ?.songs[0];
  const relatedGenre =
    (personalized || (page === "Search" && term)) &&
    !offlineMode &&
    latest &&
    !downloadSource(latest)
      ? latest.genre
      : "";
  const [related, setRelated] = useState([]);
  useEffect(() => {
    setRelated([]);
    if (!relatedGenre) return;
    const controller = new AbortController();
    catalog("", relatedGenre, controller.signal, 30, true)
      .then((songs) => {
        if (!controller.signal.aborted) setRelated(songs);
      })
      .catch(() => {
        /* Keep the local mix when the genre lookup is unavailable. */
      });
    return () => controller.abort();
  }, [relatedGenre, refreshTick]);
  const picks = useMemo(
    () =>
      personalized
        ? downloadableTracks(
            recommendations({
              shelf,
              history,
              likes,
              recent,
              lists,
              downloads,
              trending: tracks,
              related,
              eligible: downloadSource,
            }),
          )
        : [],
    [
      personalized,
      related,
      shelf,
      history,
      likes,
      recent,
      lists,
      downloads,
      tracks,
    ],
  );
  const suggestions = picks.length ? picks : downloadableTracks(tracks);
  const mixTracks = offlineHome
    ? downloads
    : suggestions.length
      ? suggestions
      : tracks;
  const localCatalog = useMemo(
    () => shelf.flatMap((entry) => entry.songs),
    [shelf],
  );
  const [pending, setPending] = useState([]);
  const generation = useRef(-1);
  const lastError = useRef("");
  const [failedTrack, setFailedTrack] = useState(null);
  const webRequest = useRef(null);
  useEffect(() => {
    if (!failedTrack) return;
    const controller = new AbortController();
    const { song, token } = failedTrack;
    async function recover() {
      try {
        const backup = await findBackup(song, controller.signal);
        if (controller.signal.aborted) return;
        if (backup) {
          await control("recover", {
            token,
            backup: { ...backup, alternates: [] },
          });
          return;
        }
      } catch {}
      if (!controller.signal.aborted)
        fail("No matching backup found. Try another track.");
    }
    recover();
    return () => controller.abort();
  }, [failedTrack]);
  const lastPlayed = useRef("");
  async function control(action, params = {}) {
    try {
      const state = await music.control({
        action,
        generation: generation.current,
        ...params,
      });
      if (state.queue) {
        setQueue(state.queue);
        generation.current = state.generation;
      }
      select(state.index);
      play(state.playing);
      seek(state.pos);
      loop(state.repeat);
      mix(state.shuffle);
      if (state.playing) watch("");
      if (state.failedSong && navigator.onLine) {
        setFailedTrack((old) =>
          old?.token === state.token
            ? old
            : { song: state.failedSong, token: state.token },
        );
      } else {
        setFailedTrack(null);
        if (state.error && state.error !== lastError.current) fail(state.error);
      }
      lastError.current = state.error;
    } catch {
      if (action !== "state") fail("Android playback unavailable. Try again.");
    }
  }
  useEffect(() => {
    if (!android) return;
    const ids = downloads.map((t) => t.id);
    music
      .offline({ action: "check", ids, songs: downloads })
      .then((result) =>
        setDownloads((old) => [
          ...new Map(
            [
              ...(result.songs || []),
              ...old.filter(
                (t) => !ids.includes(t.id) || result.ids.includes(t.id),
              ),
            ].map((t) => [t.id, t]),
          ).values(),
        ]),
      )
      .catch(() => {});
    const sync = () => {
      if (!document.hidden) control("state");
    };
    sync();
    const timer = setInterval(sync, 750);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    if (android && playing && current && lastPlayed.current !== current.id) {
      lastPlayed.current = current.id;
      log((old) =>
        [current, ...old.filter((t) => t.id !== current.id)].slice(0, 40),
      );
    }
  }, [playing, current]);
  async function addAudio() {
    if (importing) return;
    setNotice("");
    setImporting(true);
    try {
      const result = await music.importAudio();
      const imported = result.songs || (result.song ? [result.song] : []);
      if (!imported.length) return;
      const songs = new Map(imported.map((t) => [t.id, t]));
      setDownloads((old) => [
        ...songs.values(),
        ...old.filter((t) => !songs.has(t.id)),
      ]);
      setNotice(
        (songs.size === 1
          ? imported[0].title + " is ready offline."
          : songs.size + " songs ready offline.") +
          (result.skipped ? " Skipped " + result.skipped + " files." : ""),
      );
    } catch {
      setNotice(
        "Choose a playable audio file up to 250 MB and check your storage.",
      );
    } finally {
      setImporting(false);
    }
  }
  async function download(t) {
    const remove = offline(t);
    setNotice("");
    if (remove && !confirm("Remove this offline copy?")) return;
    setPending((old) => [...old, t.id]);
    fail("");
    try {
      await music.offline({
        action: remove ? "remove" : "save",
        song: t,
        id: t.id,
      });
      if (remove && t.id.startsWith("local:")) {
        const without = (items) => items.filter((item) => item.id !== t.id);
        like(without);
        log(without);
        save((old) => old.map((l) => ({ ...l, songs: without(l.songs) })));
      }
      setDownloads((old) =>
        remove
          ? old.filter((d) => d.id !== t.id)
          : [t, ...old.filter((d) => d.id !== t.id)],
      );
    } catch {
      fail(
        remove
          ? "Could not remove this download."
          : "Download failed. Check storage, connection and artist permissions.",
      );
    } finally {
      setPending((old) => old.filter((id) => id !== t.id));
    }
  }
  function downloadControl(t, player = false) {
    if (!offline(t)) t = downloadSource(t) || t;
    const url = downloadUrl(t);
    const savedHere = android && offline(t);
    if (!url && !savedHere) {
      if (downloadSource(t)) {
        return android ? (
          <button
            type="button"
            title="Save to phone"
            aria-label={"Save to phone " + t.title}
            onClick={async () => {
              try {
                await music.saveJamendo({ id: t.id.slice(8), title: t.title });
                fail(
                  "Download requested. Check your phone's Downloads, then import the MP3 for offline playback.",
                );
              } catch {
                fail(
                  "Could not start the download. Check your phone's download settings.",
                );
              }
            }}
          >
            <Download />
          </button>
        ) : (
          <a
            className="track-download"
            href={
              (import.meta.env.VITE_API_ORIGIN || "") +
              "/api/jamendo?download=" +
              t.id.slice(8)
            }
            target="_blank"
            rel="noopener noreferrer"
            title="Download on Jamendo"
            aria-label={"Download from Jamendo " + t.title}
          >
            <Download />
          </a>
        );
      }
      return player || page === "Search" ? (
        <button
          type="button"
          title="Streaming only"
          aria-label="Streaming only"
          onClick={() =>
            fail(
              "This track is streaming only. Select Downloadable on Home or Search to find music you can save.",
            )
          }
        >
          <Cloud />
        </button>
      ) : null;
    }
    if (!android)
      return (
        <a
          className="track-download"
          href={url}
          download
          target="_blank"
          rel="noopener noreferrer"
          title="Download song"
          aria-label={"Download " + t.title}
        >
          <Download />
        </a>
      );
    const busy = pending.includes(t.id);
    return (
      <button
        type="button"
        title={savedHere ? "Remove download" : "Save offline"}
        aria-label={
          (savedHere ? "Remove download of " : "Save offline ") + t.title
        }
        disabled={busy}
        onClick={() => download(t)}
      >
        {busy ? (
          <LoaderCircle className="spin" />
        ) : savedHere ? (
          <CircleCheck className="accent" />
        ) : (
          <Download />
        )}
      </button>
    );
  }
  function recommendationCards(suggestions, heading) {
    return suggestions.length ? (
      <section className="recommendations">
        <h2>{heading}</h2>
        <div className="cards">
          {suggestions.slice(0, 8).map((t, i) => (
            <div className="pick-card" key={t.id}>
              <button
                onPointerDown={() => prepare(t)}
                onClick={() => start(i, suggestions)}
              >
                <Cover track={t} />
                <strong>{t.title}</strong>
                <span>{t.artist}</span>
              </button>
              <div className="save-card">{downloadControl(t)}</div>
            </div>
          ))}
        </div>
      </section>
    ) : null;
  }
  const pause = () => (android ? control("pause") : audio.current.pause());
  const list = lists.find((l) => l.id === page);
  const savedMatches = useMemo(
    () =>
      page === "Search" && term
        ? downloads.filter((t) => matchesLibrary(t, term))
        : [],
    [page, term, downloads],
  );
  const [cloud, setCloud] = useState({ query: "", items: [] });
  const audioQuery =
    android && page === "Search" && !downloadsOnly && !offlineMode ? term : "";
  useEffect(() => {
    if (!audioQuery) return;
    let live = true;
    music
      .searchAudio({ provider: "sc", query: audioQuery })
      .then((result) => {
        if (live && Array.isArray(result?.items))
          setCloud({ query: audioQuery, items: result.items });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [audioQuery, retry, refreshTick]);
  const cloudRows =
    audioQuery && cloud.query === audioQuery ? cloud.items : null;
  const searchRows = useMemo(() => {
    if (!savedMatches.length && !cloudRows?.length) return tracks;
    const ids = new Set(savedMatches.map((t) => t.id));
    return [
      ...savedMatches,
      ...tracks.filter((t) => !ids.has(t.id)),
      ...(cloudRows || []),
    ];
  }, [savedMatches, tracks, cloudRows]);
  const allRows = offlineHome
    ? downloads
    : (list?.songs ??
      {
        Favorites: likes,
        Recent: recent,
        Search: !term && !offlineMode ? suggestions : searchRows,
        Queue: queue,
        Downloads: downloads,
      }[page] ??
      tracks);
  const rows = offlineMode
    ? page === "Search"
      ? term
        ? savedMatches
        : downloads
      : allRows
          .map((t) => (offline(t) ? t : t.alternates?.find(offline)))
          .filter(Boolean)
    : allRows;
  const liked = (t) => likes.some((x) => x.id === t.id);
  const toggle = (t) =>
    like(liked(t) ? likes.filter((x) => x.id !== t.id) : [t, ...likes]);
  function navigate(p) {
    setSearchDownloads(false);
    go(p);
    input.current?.reset(p === "Search");
    watch("");
    submit("");
    filter("All");
    fail("");
    document.querySelector("main").scrollTop = 0;
  }
  useEffect(() => {
    if (!home && page !== "Search") return;
    if (offlineMode) {
      message(
        "You're offline. Download eligible songs while connected to listen here.",
      );
      return;
    }
    const controller = new AbortController();
    const cached =
      genre === "All"
        ? shelf.find((entry) => entry.key === term.toLowerCase())?.songs
        : null;
    const scope = JSON.stringify([page, term, genre, restrictCatalog, retry]);
    const refreshing = scope === lastScope.current && results.length > 0;
    lastScope.current = scope;
    if (!refreshing) setTracks(cached || []);
    message("Loading music…");
    async function load() {
      const songs = await catalog(
        term,
        genre,
        controller.signal,
        30,
        restrictCatalog,
        (partial) => {
          if (refreshing) return;
          setTracks(partial);
          if (genre === "All" && term && partial.length)
            setShelf((old) => updateShelf(old, term, partial));
        },
      );
      if (controller.signal.aborted) return;
      if (refreshing && !songs.length) return;
      setTracks(songs);
      if (songs.length) {
        const fresh = new Map(
          songs.filter((t) => t.image).map((t) => [t.id, t]),
        );
        const refresh = (old) =>
          old.map((t) => {
            const next = fresh.get(t.id);
            if (
              !next ||
              next.image.split("/content/").pop() ===
                t.image?.split("/content/").pop()
            )
              return t;
            return {
              ...t,
              image: next.image,
              artworkBackups: next.artworkBackups,
            };
          });
        setDownloads(refresh);
        like(refresh);
        log(refresh);
        save((old) => old.map((l) => ({ ...l, songs: refresh(l.songs) })));
        setQueue(refresh);
      }
      if (genre === "All" && songs.length)
        setShelf((old) => updateShelf(old, term, songs));
      message(
        songs.length ? "" : "No matching audio tracks. Try another title.",
      );
    }
    load().catch(() => {
      if (!controller.signal.aborted)
        message("Could not load music. Check your connection and retry.");
    });
    return () => controller.abort();
  }, [term, genre, page, retry, offlineMode, restrictCatalog, refreshTick]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        cancelResolution();
        watch("");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const browseStreams =
    connected &&
    !downloadsOnly &&
    ((home && genre === "All") || (page === "Search" && !term));
  const feed = useRegionalMusic(browseStreams ? region : null, refreshTick);
  const chart = useMemo(
    () => rankStreams(feed.items, latestUploads),
    [feed.items, latestUploads],
  );
  const chartMatches = useMemo(
    () =>
      term && feed.recent
        ? feed.recent.filter((t) => matchesLibrary(t, term)).slice(0, 50)
        : [],
    [feed.recent, term],
  );
  const [searchFeed, loadMore] = useStreamSearch(
    page === "Search" && !offlineMode && !downloadsOnly ? term : "",
    refreshTick,
    retry + ":" + videoRetry,
    android ? music : null,
  );
  const musicVideos = useMemo(
    () =>
      combineStreams(searchFeed.items, searchFeed.artistItems, chartMatches),
    [searchFeed.items, searchFeed.artistItems, chartMatches],
  );
  const videoState = searchFeed.state;
  const artistSongs = useMemo(
    () => musicStreams(searchFeed.artistItems),
    [searchFeed.artistItems],
  );
  useEffect(() => {
    setAppleSongs([]);
    setDeezerSongs([]);
  }, [page, term, offlineMode, downloadsOnly, retry]);
  useEffect(() => {
    if (offlineMode || page !== "Search" || !term || downloadsOnly) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: term });
    for (const [name, update] of [
      ["apple", setAppleSongs],
      ["deezer", setDeezerSongs],
    ]) {
      fetch(
        (import.meta.env.VITE_API_ORIGIN || "") +
          "/api/" +
          name +
          "?" +
          params +
          (name === "apple" ? "&region=" + encodeURIComponent(region) : ""),
        {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8500),
          ]),
        },
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!controller.signal.aborted && Array.isArray(data)) update(data);
        })
        .catch(() => {
          /* Each catalog can fail independently. */
        });
    }
    return () => controller.abort();
  }, [page, term, offlineMode, downloadsOnly, retry, refreshTick, region]);
  const matches = useMemo(
    () => matchReleases(term, appleSongs, deezerSongs, musicVideos),
    [term, appleSongs, deezerSongs, musicVideos],
  );
  const activeId = videoPlayback.id || video;
  const activeClip =
    videoQueue.find((v) => v.id === activeId) ||
    musicVideos.find((v) => v.id === activeId) ||
    favoriteVideos.find((v) => v.id === activeId) ||
    releaseSession?.clips.find((v) => v.id === activeId);
  const playingRelease =
    video &&
    (releaseSession?.clips.some((v) => v.id === activeId)
      ? releaseSession.song
      : matches.releases.find((song) => song.video?.id === activeId));
  const audioOption =
    playingRelease && searchRows.find((t) => sameAudio(playingRelease, t));

  function cancelResolution() {
    resolveRequest.current?.abort();
    resolveRequest.current = null;
    setResolving("");
  }
  useEffect(() => {
    cancelResolution();
    return () => resolveRequest.current?.abort();
  }, [term, page, downloadsOnly, retry, offlineMode]);

  async function playRelease(song, audioTrack) {
    cancelResolution();
    if (audioTrack) {
      if (android && audioTrack.id.startsWith("sc:") && song.video)
        return start(0, [
          {
            ...audioTrack,
            alternates: [
              audioQueue(
                song.video.id,
                [song.video],
                { song, clips: [song.video] },
                [],
              )[0],
            ],
          },
        ]);
      return start(0, [audioTrack]);
    }
    let clips = playbackVideos(song, musicVideos);
    if (!clips.length) {
      const request = new AbortController();
      resolveRequest.current = request;
      setResolving(song.key);
      const q = (song.artist + " " + song.title).trim();
      try {
        const params = new URLSearchParams({
          q,
          client: android ? "android" : "web",
        });
        const response = await fetch(
          (import.meta.env.VITE_API_ORIGIN || "") + "/api/youtube?" + params,
          {
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(8500),
            ]),
          },
        );
        if (response.ok) clips = playbackVideos(song, await response.json());
      } catch {
        /* The on-device catalog is independent of server quotas. */
      }
      if (android && !clips.length && !request.signal.aborted) {
        try {
          const result = await music.searchAudio({ provider: "yt", query: q });
          clips = playbackVideos(song, result?.items || []);
        } catch {}
      }
      if (request.signal.aborted) return;
      setResolving("");
      resolveRequest.current = null;
    }
    if (clips.length) openVideo(clips[0].id, { song, clips });
    else {
      const backup = playbackVideos(song, cloudRows || [])[0];
      if (backup) start(0, [backup]);
      else fail("No full recording matched. Try another version below.");
    }
  }
  function openVideo(
    id,
    session = null,
    source = shownVideos,
    embedded = false,
  ) {
    cancelResolution();
    if (android && !embedded)
      return start(0, audioQueue(id, source, session, searchRows));
    setReleaseSession(session);
    setVideoPlayback({});
    setEmbedError(false);
    const at = source.findIndex((t) => t.id === id);
    const ordered =
      at < 0 ? source : source.slice(at).concat(source.slice(0, at));
    const videos = combineStreams(ordered, session?.clips || []);
    setVideoQueue(videos);
    setUpcomingVideos(
      videos
        .filter((t) => t.id !== id)
        .slice(0, 49)
        .map((t) => t.id),
    );
    webRequest.current?.abort();
    if (!android) audio.current.onerror = null;
    pause();
    if (!home || source === shownVideos) go("Search");
    watch(id);
    document.querySelector("main").scrollTop = 0;
  }
  // A distributor can block an embed even after the catalog accepts it.
  // Try one focused lookup per failed chart selection. Replacements use
  // the normal bounded list of matches and retain the rest of the queue.
  useEffect(() => {
    if (
      !video ||
      embedError !== activeId ||
      !activeClip?.region ||
      releaseSession
    )
      return;
    const song = chartRecording(activeClip);
    if (!song) return;
    const request = new AbortController();
    setRecovering(true);
    const params = new URLSearchParams({
      q: song.artist + " " + song.title,
      catalog: "1",
    });
    fetch((import.meta.env.VITE_API_ORIGIN || "") + "/api/youtube?" + params, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(9500)]),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((result) => {
        if (request.signal.aborted || !result?.items) return;
        const clips = playbackVideos(song, result.items)
          .filter((t) => t.id !== activeId)
          .slice(0, 3);
        if (!clips.length) return;
        const at = videoQueue.findIndex((t) => t.id === activeId);
        const rest = videoQueue.slice(at + 1).concat(videoQueue.slice(0, at));
        openVideo(clips[0].id, { song, clips }, [clips[0], ...rest]);
      })
      .catch(() => {})
      .finally(() => {
        if (!request.signal.aborted) setRecovering(false);
      });
    return () => {
      request.abort();
      setRecovering(false);
    };
  }, [video, activeId, embedError, activeClip, releaseSession, videoQueue]);
  // Warm the connection without starting an unrequested stream.
  const warmUrl =
    !android && mixTracks.length ? streamRoutes(mixTracks[0])[0] : "";
  useEffect(() => {
    if (!warmUrl || navigator.connection?.saveData) return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(warmUrl).origin;
    document.head.appendChild(link);
    return () => link.remove();
  }, [warmUrl]);
  function prepare(track) {
    const a = audio.current;
    if (
      android ||
      current ||
      !track ||
      !a.paused ||
      navigator.connection?.saveData
    )
      return;
    const url = streamRoutes(track)[0];
    if (a.src !== url) {
      a.preload = "metadata";
      a.src = url;
    }
  }
  function start(i, songs = rows) {
    if (!songs[i]) return;
    cancelResolution();
    // A single search match still needs a queue when it ends in the background.
    if (
      songs.length === 1 &&
      !songs[0].id.startsWith("yt:") &&
      (page === "Search" || home) &&
      !offlineMode
    ) {
      const selected = songs[0];
      const pool = [...related, ...tracks, ...(cachedHome || []), ...recent];
      const more = new Map();
      for (const t of pool) {
        const next = downloadsOnly || home ? downloadSource(t) : t;
        if (!next || next.id === selected.id || more.has(next.id)) continue;
        more.set(next.id, next);
        if (more.size === 20) break;
      }
      songs = [selected, ...more.values()];
    }
    if (android) {
      songs = songs.map((t) =>
        offline(t) ? t : t.alternates?.find(offline) || t,
      );
    }
    if (offlineMode) {
      const selected = songs[i];
      songs = songs.filter(offline);
      i = songs.indexOf(selected);
      if (i < 0) return;
    }
    watch("");
    setQueue(songs);
    select(i);
    seek(0);
    fail("");
    if (android)
      return control("load", {
        songs,
        index: i,
        repeat,
        shuffle,
        direct: offline(songs[i]) ? "" : directLink(songs[i].id) || "",
      });
    const a = audio.current;
    webRequest.current?.abort();
    const controller = new AbortController();
    webRequest.current = controller;
    const track = songs[i];
    let triedBackup = false;
    let routes = streamRoutes(track);
    const first = routes.shift();
    a.onerror = async () => {
      const position = a.currentTime;
      if (!routes.length && !triedBackup && navigator.onLine) {
        triedBackup = true;
        try {
          const backup = await findBackup(track, controller.signal);
          if (controller.signal.aborted) return;
          if (backup) {
            routes = streamRoutes(backup);
            setQueue((old) => old.map((t, j) => (j === i ? backup : t)));
          }
        } catch {}
      }
      if (controller.signal.aborted) return;
      if (routes.length) {
        a.src = routes.shift();
        if (position > 0) a.currentTime = position;
        resume();
      } else fail("Stream unavailable. Try another track.");
    };
    if (a.src !== first || a.error) a.src = first;
    else if (a.currentTime > 0) a.currentTime = 0;
    resume();
  }
  function resume() {
    cancelResolution();
    watch("");
    fail("");
    if (android) return control("play");
    audio.current.play().catch((e) => {
      if (e.name !== "AbortError" && !audio.current.error)
        fail("Stream unavailable. Try another track.");
    });
  }
  function next(step) {
    if (android) return control(step === 1 ? "next" : "previous");
    if (queue.length)
      start(
        shuffle && step === 1 && queue.length > 1
          ? (index + 1 + Math.floor(Math.random() * (queue.length - 1))) %
              queue.length
          : (index + step + queue.length) % queue.length,
        queue,
      );
  }
  useEffect(() => {
    if (android || !("mediaSession" in navigator) || !current || video) return;
    const session = navigator.mediaSession;
    if ("MediaMetadata" in window) {
      session.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: provider(current),
        artwork: current.image?.startsWith("https://")
          ? [{ src: current.image }]
          : [],
      });
    }
    const actions = {
      play: resume,
      pause,
      previoustrack: () => next(-1),
      nexttrack: () => next(1),
    };
    for (const [name, action] of Object.entries(actions)) {
      try {
        session.setActionHandler(name, action);
      } catch {}
    }
    return () => {
      session.metadata = null;
      for (const name of Object.keys(actions)) {
        try {
          session.setActionHandler(name, null);
        } catch {}
      }
    };
  }, [queue, index, video, shuffle]);
  function create(t) {
    const name = prompt("Playlist name")?.trim();
    if (!name) return;
    const id = crypto.randomUUID();
    save([...lists, { name, id, songs: t ? [t] : [] }]);
    add(null);
    navigate(id);
  }
  const nav = (p, I, label = p) => (
    <button
      key={p}
      className={page === p ? "active" : ""}
      onClick={() => navigate(p)}
    >
      <I />
      {label}
    </button>
  );
  function favorite(t, isVideo = false) {
    if (android && t.id.startsWith("yt:")) {
      t = { ...t, id: t.id.slice(3) };
      isVideo = true;
    }
    const active = isVideo
      ? favoriteVideos.some((v) => v.id === t.id)
      : liked(t);
    const label = active ? "Remove from Favorites" : "Add to Favorites";
    return (
      <button
        className="favorite"
        title={label}
        aria-label={label + " - " + t.title}
        aria-pressed={active}
        onClick={() =>
          isVideo
            ? saveVideos((old) =>
                active ? old.filter((v) => v.id !== t.id) : [t, ...old],
              )
            : toggle(t)
        }
      >
        <Star fill={active ? "currentColor" : "none"} />
      </button>
    );
  }
  const favoritePage = page === "Favorites";
  const shownVideos = favoritePage ? favoriteVideos : matches.videos;

  const converter = (
    <div className="converter">
      <input
        hidden
        ref={picker}
        type="file"
        accept="video/*,audio/*"
        onChange={convertFile}
        aria-label="Choose a video or audio file"
      />
      <button onClick={() => picker.current.click()} disabled={converting}>
        <FileMusic />
        Convert file to MP3
      </button>
      <p>
        Choose your own video or audio file, up to one hour. Conversion stays on
        this device. Powered by{" "}
        {android ? (
          "Mediabunny and LAME"
        ) : (
          <>
            <a href="https://mediabunny.dev/" target="_blank" rel="noreferrer">
              Mediabunny
            </a>{" "}
            and{" "}
            <a
              target="_blank"
              rel="noreferrer"
              href="https://lame.sourceforge.io/"
            >
              LAME
            </a>
          </>
        )}
        .
      </p>
      <div role="status">{conversion}</div>
    </div>
  );
  return (
    <>
      <aside>
        <b>
          <img src="/icon.svg" />
          Jhocobai
        </b>
        <nav>
          {nav("Home", House)}
          {nav("Search", Search)}
          {nav("Library", Library)}
        </nav>
        <section>
          {nav("Favorites", Star)}
          {nav("Recent", Clock3)}
          {android && nav("Downloads", Download)}
          <hr />
          <button onClick={() => create()}>
            <Plus />
            New playlist
          </button>
          {lists.map((l) => nav(l.id, ListMusic, l.name))}
        </section>
        <small>
          {!android && (
            <>
              Catalog by{" "}
              <a
                href={tracks[0]?.source || "https://audius.co"}
                target="_blank"
              >
                {provider(tracks[0])} ↗
              </a>
            </>
          )}
        </small>
      </aside>
      <main>
        <header>
          <Discover
            key={String(offlineMode)}
            offlineMode={offlineMode}
            {...{ history, recent, likes, lists, downloads, localCatalog }}
            searchRef={input}
            tracks={tracks}
            onAdd={add}
            downloadControl={downloadControl}
            suggestions={suggestions}
            onPlay={(index, songs, q) => {
              if (q && !offlineMode && !/^https?:/i.test(q)) {
                remember((old) =>
                  [
                    q,
                    ...old.filter((v) => v.toLowerCase() !== q.toLowerCase()),
                  ].slice(0, 8),
                );
                setShelf((old) => updateShelf(old, q, songs));
              }
              start(index, songs);
            }}
            onSearch={(q) => {
              setSearchDownloads(false);
              const id = !offlineMode && videoId(q);
              if (id) {
                submit("");
                openVideo(id, null, []);
                return;
              }
              if (q && !/^https?:/i.test(q))
                remember(
                  [q, ...history.filter((item) => item !== q)].slice(0, 8),
                );
              watch("");
              document.querySelector("main").scrollTop = 0;
              submit(q);
              filter("All");
              go("Search");
              reload(retry + 1);
            }}
          />
          {!Capacitor.isNativePlatform() && (
            <a
              className="apk-download"
              href="https://github.com/razaele0003/jhocobai/releases/latest/download/Jhocobai.apk"
              aria-label="Download Jhocobai APK for Android"
              title="Download Jhocobai for Android"
            >
              <Download aria-hidden="true" />
              <span>Download APK</span>
            </a>
          )}
          <img src="/jhoco.svg" alt="Jhoco in rainbow sunglasses" />
        </header>
        {android && (home || page === "Search") && (
          <button className="saved-link" onClick={() => navigate("Downloads")}>
            <Download />
            Downloads ({downloads.length})
          </button>
        )}
        {(home || page === "Search") && !offlineMode && (
          <div className="chips catalog-mode">
            {[false, true].map((value) => (
              <button
                key={String(value)}
                aria-pressed={value === downloadsOnly}
                className={value === downloadsOnly ? "chosen" : ""}
                onClick={() => {
                  watch("");
                  if (home) setHomeDownloads(value);
                  else setSearchDownloads(value);
                }}
              >
                {value ? "Downloadable" : "All music"}
              </button>
            ))}
          </div>
        )}
        {android &&
          !video &&
          current?.id.startsWith("yt:") &&
          lastError.current &&
          !playing &&
          !offlineMode && (
            <button
              onClick={() =>
                openVideo(
                  current.id.slice(3),
                  null,
                  [{ ...current, id: current.id.slice(3) }],
                  true,
                )
              }
            >
              Try YouTube in Jhocobai
            </button>
          )}
        {video && (
          <div className="video">
            <button onClick={() => watch("")}>
              <X />
              Close video
            </button>
            <VideoPlayer
              key={video}
              video={video}
              upcoming={upcomingVideos}
              controller={videoController}
              onState={(status) => {
                setVideoPlayback(status);
                if (status.playing) setEmbedError(false);
              }}
              onError={() => {
                const clips = releaseSession?.clips || [];
                const next = clips.findIndex((v) => v.id === video) + 1;
                if (activeId === video && clips[next])
                  openVideo(clips[next].id, releaseSession, [
                    clips[next],
                    ...videoQueue.filter(
                      (t) => !clips.some((c) => c.id === t.id),
                    ),
                  ]);
                else setEmbedError(activeId);
              }}
            />
            {embedError === activeId && (
              <p role="status">
                {recovering
                  ? "Trying another recording..."
                  : "This video cannot play here. Try another version."}
              </p>
            )}
            {audioOption && (
              <div className="audio-version">
                <button
                  className="background-track"
                  onClick={() => start(0, [audioOption])}
                >
                  <Headphones aria-hidden="true" />
                  <div>
                    <strong>Play audio in background</strong>
                    <span>
                      {audioOption.title} &middot; {audioOption.artist} &middot;{" "}
                      {provider(audioOption)}
                    </span>
                    <small>Starts a separate track from the beginning</small>
                  </div>
                </button>
                {downloadControl(audioOption, true)}
              </div>
            )}
          </div>
        )}
        {browseStreams && (
          <StreamShelf
            audioOnly={android}
            title="Music charts"
            key={region}
            regions={feed.regions}
            latest={latestUploads}
            onLatest={setLatestUploads}
            items={chart}
            region={region}
            onRegion={setRegion}
            play={openVideo}
            favorite={favorite}
          />
        )}
        {home && (
          <>
            <article>
              <small>
                <Headphones size={16} />{" "}
                {offlineHome
                  ? "OFFLINE"
                  : picks.length
                    ? "YOUR MIX"
                    : "WEEKLY SPOTLIGHT"}
              </small>
              <h1>
                {offlineHome
                  ? "Downloads"
                  : picks.length
                    ? "Made for you"
                    : "Golden Hour"}
              </h1>
              <p>
                {offlineHome
                  ? "Music saved on this device."
                  : picks.length
                    ? relatedGenre && related.length
                      ? relatedGenre +
                        " and more, inspired by your search for " +
                        history[0]
                      : history[0]
                        ? "Inspired by your search for " + history[0]
                        : "Inspired by your listens and saved music."
                    : provider(tracks[0]) === "Jamendo"
                      ? "Stream independent music from Jamendo."
                      : tracks[0]?.stream
                        ? "Free music from " + provider(tracks[0]) + " · CC0"
                        : "A sunset soundtrack from Audius trending."}
              </p>
              <button
                className="primary"
                disabled={!mixTracks.length}
                onPointerDown={() => prepare(mixTracks[0])}
                onClick={() => start(0, mixTracks)}
              >
                <Play fill="currentColor" />
                Play mix
              </button>
            </article>
            {recentTracks.length > 0 && (
              <section className="recent">
                <div className="shelf-heading">
                  <h2>Recently played</h2>
                  <button onClick={() => navigate("Recent")}>Show all</button>
                </div>
                <div className="cards">
                  {recentTracks.slice(0, 8).map((t, i) => (
                    <button
                      key={t.id}
                      onPointerDown={() => prepare(t)}
                      onClick={() => start(i, recentTracks)}
                    >
                      <Cover track={t} />
                      <strong>{t.title}</strong>
                      <span>{t.artist}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {!offlineHome && (
              <>
                <div className="chips">
                  {[
                    "All",
                    "Electronic",
                    "Hip-Hop/Rap",
                    "Pop",
                    "House",
                    "Rock",
                    "Jazz",
                  ].map((g) => (
                    <button
                      className={genre === g ? "chosen" : ""}
                      key={g}
                      onClick={() => filter(g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                {recommendationCards(
                  suggestions,
                  picks.length ? "Recommended for you" : "Downloadable picks",
                )}
              </>
            )}
          </>
        )}
        <h2>
          {home
            ? offlineHome
              ? "Saved songs"
              : "Top tracks"
            : offlineMode && page === "Search"
              ? "Search downloads"
              : list?.name ||
                (page === "Search" && !term ? "Recommended for you" : page)}
        </h2>
        {page === "Library" ? (
          <div className="library">
            {nav("Favorites", Star)}
            {nav("Recent", Clock3)}
            {android && nav("Downloads", Download)}
            {converter}
            <button onClick={() => create()}>
              <Plus />
              New playlist
            </button>
            {lists.map((l) => nav(l.id, ListMusic, l.name))}
          </div>
        ) : (
          <>
            {page === "Search" &&
              term &&
              !downloadsOnly &&
              !offlineMode &&
              !video && (
                <ReleaseResults
                  {...{
                    matches,
                    android,
                    term,
                    playRelease,
                    resolving,
                    downloadControl,
                    favorite,
                  }}
                  tracks={searchRows}
                />
              )}
            {page === "Search" &&
              term &&
              !downloadsOnly &&
              !offlineMode &&
              searchFeed.artist && (
                <StreamShelf
                  audioOnly={android}
                  key={term}
                  title={
                    searchFeed.artist.name.replace(/ - Topic$/i, "") + " songs"
                  }
                  items={artistSongs}
                  play={openVideo}
                  favorite={favorite}
                  more={searchFeed.artistNext ? () => loadMore(true) : null}
                  busy={searchFeed.more === "loading"}
                  error={searchFeed.more === "error"}
                />
              )}
            {!offlineMode &&
              ((page === "Search" && term && !downloadsOnly) ||
                (favoritePage && favoriteVideos.length > 0)) && (
                <section
                  className={android ? "native-results" : "music-results"}
                >
                  <h3>
                    {android
                      ? favoritePage
                        ? "Saved streams"
                        : "Songs"
                      : favoritePage
                        ? "Favorite videos"
                        : "Music on YouTube"}
                  </h3>
                  {!favoritePage && videoState === "loading" && (
                    <p role="status">
                      {android ? "Finding songs..." : "Searching YouTube..."}
                    </p>
                  )}
                  {!favoritePage &&
                    (!android ||
                      !(
                        cloudRows?.length ||
                        shownVideos.length ||
                        searchRows.length
                      )) &&
                    ["unavailable", "empty"].includes(videoState) && (
                      <section className="video-status">
                        <span>
                          {videoState === "empty"
                            ? android
                              ? "No matching songs."
                              : "No matching music videos."
                            : "YouTube search is temporarily unavailable."}
                        </span>
                        {videoState === "unavailable" && (
                          <button onClick={() => retryVideo((n) => n + 1)}>
                            {android ? "Retry search" : "Retry videos"}
                          </button>
                        )}
                      </section>
                    )}
                  {android ? (
                    <StreamShelf
                      title=""
                      key={term}
                      items={shownVideos}
                      play={openVideo}
                      favorite={favorite}
                      audioOnly
                    />
                  ) : (
                    <div>
                      {shownVideos.map((t) => (
                        <section className="video-card" key={t.id}>
                          <button
                            className="play-video"
                            onClick={() => openVideo(t.id)}
                          >
                            <img loading="lazy" src={t.image} alt="" />
                            <strong>{t.title}</strong>
                            <span>{t.artist}</span>
                          </button>
                          {favorite(t, true)}
                        </section>
                      ))}
                    </div>
                  )}
                  {!favoritePage && searchFeed.next && (
                    <button
                      className="more-streams"
                      disabled={searchFeed.more === "loading"}
                      onClick={() => loadMore(false)}
                    >
                      {searchFeed.more === "loading"
                        ? "Loading..."
                        : searchFeed.more === "error"
                          ? "Retry loading results"
                          : "Load more results"}
                    </button>
                  )}
                  {!android && appleSongs.length > 0 && (
                    <>
                      <section className="shelf-heading">
                        <h3>Apple Music</h3>
                        <button
                          aria-pressed={newest}
                          onClick={() => setNewest(!newest)}
                        >
                          {newest ? "Best match" : "Newest first"}
                        </button>
                      </section>
                      <div className="apple-results">
                        {(newest
                          ? [...appleSongs].sort((a, b) =>
                              (b.released || "").localeCompare(
                                a.released || "",
                              ),
                            )
                          : appleSongs
                        ).map((song) => (
                          <section key={song.id}>
                            <button
                              type="button"
                              onClick={() =>
                                playRelease(
                                  {
                                    ...song,
                                    apple: song,
                                    key: "apple:" + song.id,
                                  },
                                  searchRows.find((t) => sameAudio(song, t)),
                                )
                              }
                            >
                              <img
                                loading="lazy"
                                src={song.image || "/icon.svg"}
                                alt=""
                              />
                              <strong>{song.title}</strong>
                              <span>{song.artist}</span>
                              {song.released && <small>{song.released}</small>}
                            </button>
                            <small className="stream-label">
                              {resolving === "apple:" + song.id
                                ? "Finding stream..."
                                : "Find stream"}
                            </small>
                          </section>
                        ))}
                      </div>
                    </>
                  )}
                  {cloudRows?.length > 0 && (
                    <StreamShelf
                      title="SoundCloud"
                      items={cloudRows}
                      play={(id) =>
                        start(
                          cloudRows.findIndex((t) => t.id === id),
                          cloudRows,
                        )
                      }
                      favorite={(t) => favorite(t)}
                      audioOnly
                    />
                  )}
                  {(favoritePage || tracks.length > 0) && (
                    <h3>
                      {favoritePage
                        ? "Songs"
                        : "Audio tracks and other versions"}
                    </h3>
                  )}
                </section>
              )}
            {list && (
              <button
                onClick={() => {
                  if (confirm("Delete this playlist?")) {
                    save(lists.filter((l) => l !== list));
                    navigate("Library");
                  }
                }}
              >
                Delete playlist
              </button>
            )}
            {android && page === "Downloads" && (
              <section className="offline-panel">
                <strong>{downloads.length} saved on this phone</strong>
                <p>
                  Import one or more audio files, or tap the download arrow on a
                  song. A check mark means it is ready to play offline.
                </p>
                <button onClick={addAudio} disabled={importing}>
                  <Plus />
                  Import from phone
                </button>
                {converter}
                <div role="status">
                  {importing ? "Saving audio..." : notice}
                </div>
              </section>
            )}
            {page !== "Downloads" &&
              !rows.length &&
              !(
                page === "Search" &&
                !downloadsOnly &&
                shownVideos.length > 0
              ) && (
                <p>
                  {offlineMode
                    ? "No saved songs here. Open Downloads to import music."
                    : page === "Search" && downloadsOnly && results.length
                      ? "No downloadable matches. Select All music to see streaming results."
                      : home || page === "Search"
                        ? status
                        : "Nothing here yet. Explore music on Home."}
                  {status.startsWith("Could") && home && (
                    <button onClick={() => reload(retry + 1)}>Retry</button>
                  )}
                </p>
              )}
            {rows.map((t, i) =>
              page === "Search" &&
              cloudRows?.some((c) => c.id === t.id) ? null : (
                <div className="row" key={t.id}>
                  <button
                    className="song"
                    onPointerDown={() => prepare(t)}
                    onClick={() => start(i)}
                  >
                    <em>{i + 1}</em>
                    <Cover track={t} />
                    <div>
                      <strong className={current?.id === t.id ? "accent" : ""}>
                        {t.title}
                      </strong>
                      <span>
                        {t.artist}
                        {page === "Search" || provider(t) === "Jamendo"
                          ? " · " + provider(t)
                          : ""}
                      </span>
                      {page === "Search" && !offlineMode && (
                        <small className="availability">
                          {offline(t)
                            ? "Saved offline"
                            : downloadSource(t)
                              ? android
                                ? downloadUrl(downloadSource(t))
                                  ? "Save offline"
                                  : "Save to phone"
                                : "Download"
                              : "Streaming only"}
                        </small>
                      )}
                    </div>
                  </button>

                  {downloadControl(t)}
                  {favorite(t)}
                  <button
                    title={list ? "Remove from playlist" : "Add to playlist"}
                    onClick={() =>
                      list
                        ? save(
                            lists.map((l) =>
                              l === list
                                ? {
                                    ...l,
                                    songs: l.songs.filter((s) => s.id !== t.id),
                                  }
                                : l,
                            ),
                          )
                        : add(t)
                    }
                  >
                    {list ? <X /> : <Plus />}
                  </button>
                  <span>{time(t.duration)}</span>
                </div>
              ),
            )}
          </>
        )}
        {page === "Search" &&
          term &&
          downloadsOnly &&
          relatedGenre &&
          recommendationCards(
            downloadableTracks(related),
            "More in " + relatedGenre,
          )}
      </main>
      <footer>
        <audio
          ref={audio}
          onPlaying={() => {
            play(true);
            if (current)
              log(
                [current, ...recent.filter((t) => t.id !== current.id)].slice(
                  0,
                  40,
                ),
              );
          }}
          onPause={() => play(false)}
          onTimeUpdate={(e) => seek(e.target.currentTime)}
          onEnded={() => (repeat ? start(index, queue) : next(1))}
        />
        {video ? (
          <>
            <div className="now">
              {activeClip?.image && <img src={activeClip.image} alt="" />}
              <div>
                <strong>
                  {playingRelease?.title || activeClip?.title || "YouTube"}
                </strong>
                <span>{activeClip?.artist || "YouTube player"}</span>
              </div>
              {activeClip && favorite(activeClip, true)}
            </div>
            <div className="transport video-transport">
              <div>
                <button
                  title="Previous video"
                  disabled={!upcomingVideos.length || !videoPlayback.ready}
                  onClick={() => videoController.current?.previousVideo()}
                >
                  <SkipBack fill="currentColor" />
                </button>
                <button
                  className="round"
                  title={videoPlayback.playing ? "Pause video" : "Play video"}
                  disabled={!videoPlayback.ready}
                  onClick={() =>
                    videoPlayback.playing
                      ? videoController.current?.pauseVideo()
                      : videoController.current?.playVideo()
                  }
                >
                  {videoPlayback.playing ? (
                    <Pause fill="currentColor" />
                  ) : (
                    <Play fill="currentColor" />
                  )}
                </button>
                <button
                  title="Next video"
                  disabled={!upcomingVideos.length || !videoPlayback.ready}
                  onClick={() => videoController.current?.nextVideo()}
                >
                  <SkipForward fill="currentColor" />
                </button>
              </div>
            </div>
            <div className="tools">
              <button title="Close player" onClick={() => watch("")}>
                <X />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="now">
              <Cover track={current} />
              <div>
                <strong>{current?.title || "Jhocobai"}</strong>
                <span>
                  {current && android && offline(current) ? (
                    current.artist + " \u00b7 Offline"
                  ) : current && android ? (
                    current.artist + " \u00b7 " + provider(current)
                  ) : current ? (
                    <a
                      href={
                        current.source || "https://audius.co" + current.path
                      }
                      target="_blank"
                    >
                      {current.artist} · {provider(current)}
                      {current.stream && provider(current) !== "Jamendo"
                        ? " · CC0"
                        : ""}{" "}
                      ↗
                    </a>
                  ) : (
                    "Choose a track"
                  )}
                </span>
              </div>
              {current && favorite(current)}
            </div>
            <div className="transport">
              <div>
                <button
                  title="Shuffle"
                  className={shuffle ? "accent" : ""}
                  onClick={() =>
                    android
                      ? control("shuffle", { value: !shuffle })
                      : mix(!shuffle)
                  }
                >
                  <Shuffle />
                </button>
                <button title="Previous" onClick={() => next(-1)}>
                  <SkipBack fill="currentColor" />
                </button>
                <button
                  className="round"
                  title={playing ? "Pause" : "Play"}
                  disabled={!current}
                  onClick={() => (playing ? pause() : resume())}
                >
                  {playing ? (
                    <Pause fill="currentColor" />
                  ) : (
                    <Play fill="currentColor" />
                  )}
                </button>
                <button title="Next" onClick={() => next(1)}>
                  <SkipForward fill="currentColor" />
                </button>
                <button
                  title="Repeat track"
                  className={repeat ? "accent" : ""}
                  onClick={() =>
                    android
                      ? control("repeat", { value: !repeat })
                      : loop(!repeat)
                  }
                >
                  <Repeat />
                </button>
              </div>
              <label>
                {time(pos)}
                <input
                  aria-label="Position"
                  type="range"
                  value={pos}
                  max={current?.duration || 0}
                  onChange={(e) => {
                    if (android) control("seek", { value: +e.target.value });
                    else if (current)
                      audio.current.currentTime = +e.target.value;
                  }}
                />
                {time(current?.duration || 0)}
              </label>
            </div>
            <div className="tools">
              {current && downloadControl(current, true)}
              <button title="Queue" onClick={() => navigate("Queue")}>
                <ListMusic />
              </button>
              <Volume2 />
              <input
                aria-label="Volume"
                type="range"
                defaultValue="1"
                min="0"
                max="1"
                step=".01"
                onChange={(e) =>
                  android
                    ? control("volume", { value: +e.target.value })
                    : (audio.current.volume = +e.target.value)
                }
              />
            </div>
          </>
        )}
      </footer>
      {adding && (
        <div className="modal">
          <section>
            <button onClick={() => add(null)}>
              <X />
              Close
            </button>
            <h2>Add to playlist</h2>
            <button onClick={() => create(adding)}>
              <Plus />
              New playlist
            </button>
            {lists.map((l) => (
              <button
                key={l.id}
                onClick={() => {
                  save(
                    lists.map((x) =>
                      x === l && !l.songs.some((t) => t.id === adding.id)
                        ? { ...x, songs: [...x.songs, adding] }
                        : x,
                    ),
                  );
                  add(null);
                }}
              >
                {l.name}
              </button>
            ))}
          </section>
        </div>
      )}
      <BrazilDance />
      {error && (
        <button className="toast" onClick={() => fail("")}>
          {error}
          <X />
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
