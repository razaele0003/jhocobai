import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Download,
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
  Radio,
  AlignLeft,
} from "lucide-react";
import Cover, { music } from "./Cover.jsx";
import { Capacitor } from "@capacitor/core";
import "./style.css";
import Discover from "./Discover.jsx";
import WebSearch from "./WebSearch.jsx";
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
import Lyrics from "./Lyrics.jsx";
import {
  audioResults,
  chartRecording,
  matchesLibrary,
  playbackVideos,
} from "./recordings.js";
import {fetchDownload, listOffline, readOffline, deleteOffline, saveOffline} from "./webOffline.js";
import { catalog, downloadUrl, streamRoutes } from "./catalog.js";

const android = Capacitor.getPlatform() === "android";
if (!android && import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(()=>{});


const GENRES = [
  "All",
  "Electronic",
  "Hip-Hop/Rap",
  "Pop",
  "House",
  "Rock",
  "Jazz",
];

const time = (n) =>
  Math.floor((n || 0) / 60) +
  ":" +
  String(Math.floor((n || 0) % 60)).padStart(2, "0");

function saved(key, initial) {
  const [value, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      if (android || key !== "downloads") localStorage.setItem(key, JSON.stringify(value, (k,v)=>k==="image" && v?.startsWith?.("data:") ? undefined : v));
    } catch {}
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

function providerLabel(t) {
  if (!t) return "YouTube Music";
  if (t.id?.startsWith("offline:")) return "Offline MP3";
  if (t.id?.startsWith("device:")) return "Phone library";
  if (t.id?.startsWith("local:")) return "On device";
  if (t.id?.startsWith("yt:")) return "YouTube Music";
  if (t.id?.startsWith("openverse:")) return "Openverse";
  return "Audius";
}

function normalizeClip(t) {
  const id = t.id?.startsWith("yt:") ? t.id.slice(3) : t.id;
  return {
    ...t,
    id,
    artist: (t.artist || "Unknown artist").replace(/ - Topic$/i, ""),
  };
}

function App() {
  const [page, go] = useState("Home");
  const [searchTab, setSearchTab] = useState("Audio");
  const [panel, setPanel] = useState(() => window.innerWidth >= 1120);
  const [showCharts, setShowCharts] = useState(false);
  const [term, submit] = useState("");
  const [genre, filter] = useState("All");
  const [tracks, setTracks] = useState([]);
  useEffect(() => setSearchTab("Audio"), [term]);
  const [status, message] = useState("Loading music…");
  const [likes, like] = saved("likes", []);
  const [lists, save] = saved("playlists", []);
  const [recent, log] = saved("recent", []);
  const [favoriteVideos, saveVideos] = saved("favorite-videos", []);
  const [history, remember] = saved("search-history", []);
  const [downloads, setDownloads] = saved("downloads", []);
  const [region, setRegion] = saved("stream-region", "WORLD");
  const [latestUploads, setLatestUploads] = saved("stream-latest", true);

  const [queue, setQueue] = useState([]);
  const [index, select] = useState(0);
  const [playing, play] = useState(false);
  const [pos, seek] = useState(0);
  const [repeat, loop] = useState(false);
  const [shuffle, mix] = useState(false);
  const [adding, add] = useState(null);
  const [video, watch] = useState("");
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  const [videoRetry, retryVideo] = useState(0);
  const [videoPlayback, setVideoPlayback] = useState({});
  const [embedError, setEmbedError] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [upcomingVideos, setUpcomingVideos] = useState([]);
  const [videoQueue, setVideoQueue] = useState([]);
  const [conversion, setConversion] = useState("");
  const [converting, setConverting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState([]);
  const [connected, setConnected] = useState(navigator.onLine);
  const [refreshTick, refreshCatalog] = useState(0);
  const [showLyrics, setShowLyrics] = useState(false);
  const [radioLoading, setRadioLoading] = useState(false);

  const picker = useRef(null);
  const input = useRef();
  const audio = useRef();
  const videoController = useRef(null);
  const generation = useRef(-1);
  const lastError = useRef("");
  const lastPlayed = useRef("");

  const current = queue[index];
  const panelOpen = !android && current && !video && panel;
  const upNext = queue.slice(index+1).concat(queue.slice(0,index)).slice(0,4);
  const home = page === "Home";
  const offlineMode = !connected;
  const objectUrl = useRef(null);
  const audioRequest = useRef(0);
  const [saving,setSaving] = useState(null);
  useEffect(()=>{
    if (android) return;
    listOffline().then(setDownloads).catch(()=>fail("Browser storage unavailable."));
    return ()=>{if(objectUrl.current) URL.revokeObjectURL(objectUrl.current)};
  },[]);
  const offlineHome = offlineMode && home;
  const [deviceSongs,setDeviceSongs]=useState([]);
  const [deviceStatus,setDeviceStatus]=useState("");
  const [libraryFilter,setLibraryFilter]=useState("");
  const [libraryLimit,setLibraryLimit]=useState(100);
  const filePicker=useRef(null), folderPicker=useRef(null);
  const scanId=useRef(0);
  async function scanPhone(request=false){
    const ticket=++scanId.current;
    setDeviceStatus("Reading phone music...");
    try{
      const result=await music.deviceMusic({request});
      if(ticket!==scanId.current)return;
      setDeviceSongs(result.granted?result.songs:[]);
      setDeviceStatus(result.granted?"":"Allow Music and audio in Android permissions to see songs on this phone.");
    }catch{
      if(ticket===scanId.current)setDeviceStatus("Could not read phone music. Check Android permissions.");
    }
  }
  useEffect(()=>{
    if(!android)return;
    const first=localStorage.getItem("asked-audio")!=="yes";
    if(first)localStorage.setItem("asked-audio","yes");
    scanPhone(first);
    const rescan=()=>{if(!document.hidden)scanPhone()};
    document.addEventListener("visibilitychange",rescan);
    return ()=>document.removeEventListener("visibilitychange",rescan);
  },[]);
  async function importBrowserFiles(event){
    const files=Array.from(event.target.files).filter(f=>f.type.startsWith("audio/")||/\.(mp3|wav|flac|ogg|opus|aac|m4a|aiff|weba)$/i.test(f.name));
    event.target.value="";
    if(importing)return;
    setImporting(true);
    let count=0;
    try{
      for(const [index,file] of files.entries()){
        setNotice("Saving "+(index+1)+" of "+files.length);
        try{
          const name=file.webkitRelativePath||file.name;
          const id="offline:file:"+name+":"+file.size+":"+file.lastModified;
          const item=await saveOffline({id,title:file.name.replace(/\.[^.]+$/,""),artist:"On this device"},file);
          setDownloads(old=>[item,...old.filter(t=>t.id!==item.id)]);
          count++;
        }catch(e){if(e.name==="QuotaExceededError")break}
      }
    }finally{
      setImporting(false);
      setNotice(files.length?count+" saved, "+(files.length-count)+" skipped.":"No audio files selected.");
    }
  }
  const available=useMemo(()=>[...downloads,...deviceSongs],[downloads,deviceSongs]);
  const offlineIds=useMemo(()=>new Set(available.map(t=>t.id)),[available]);
  const offline=t=>offlineIds.has(t.id);
  const localRows=useMemo(()=>libraryFilter.trim()?deviceSongs.filter(t=>matchesLibrary(t,libraryFilter)):deviceSongs,[deviceSongs,libraryFilter]);

  // Classic v1.0.0 Audius v1 + Openverse v1 direct-audio catalog on Home and Search.
  useEffect(() => {
    if (!home && page !== "Search") return;
    if (offlineMode) {
      message("You're offline. Open Downloads to play saved songs.");
      return;
    }
    const controller = new AbortController();
    setTracks([]);
    message("Loading music…");
    catalog(term, genre, controller.signal)
      .then((songs) => {
        if (controller.signal.aborted) return;
        const results = android ? songs : audioResults(songs, term);
        setTracks(results);
        message(results.length ? "" : "No matching audio tracks.");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          message("Could not load Audius/Openverse tracks right now.");
      });
    return () => controller.abort();
  }, [term, genre, page, retry, offlineMode, refreshTick]);

  useEffect(() => {
    const changed = () => setConnected(navigator.onLine);
    window.addEventListener("offline", changed);
    window.addEventListener("online", changed);
    return () => {
      window.removeEventListener("offline", changed);
      window.removeEventListener("online", changed);
    };
  }, []);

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
  }, [connected, home, page, term, video]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden && !android) watch("");
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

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
      const song = android ? await saveMp3(blob, name, music)
        : await saveOffline({id:"offline:"+crypto.randomUUID(), title:name,artist:"On device"},blob);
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
      if (state.error && state.error !== lastError.current) fail(state.error);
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

  async function saveWeb(track,fromVideo){
    if(saving)return;
    const id=fromVideo?"offline:"+track.id:track.id;
    setSaving({id,label:"Downloading"});
    fail("");
    try{
      const savedTrack=await fetchDownload(track,fromVideo,p=>setSaving({id,label:"Converting "+p+"%"}));
      setDownloads(old=>[savedTrack,...old.filter(t=>t.id!==id)]);
      setNotice(savedTrack.title+" saved in Downloads.");
      navigator.storage?.persist?.().catch(()=>{});
    }catch(e){
      fail(e.name==="QuotaExceededError"?"Storage full. Remove a download first.":e instanceof RangeError?"Choose a video up to 20 minutes and 32 MB.":"Could not save this source. You can convert your own file in Downloads.");
    }finally{setSaving(null)}
  }

  function downloadButton(t,fromVideo=false){
    if(android)return null;
    const id=fromVideo?"offline:"+t.id:t.id;
    if(downloads.some(d=>d.id===id))return <button className="saved-mark" title="Show in Downloads" onClick={()=>navigate("Downloads")}><CircleCheck/></button>;
    const label=fromVideo?"Download MP3":"Download";
    return <button className="track-download" title={label+" in Jhocobai"} aria-label={label+" - "+t.title}
      disabled={!!saving||offlineMode} onClick={()=>saveWeb(t,fromVideo)}>
      {saving?.id===id?<LoaderCircle className="spin"/>:<Download/>}
    </button>;
  }

  async function removeLocal(t) {
    if (android && !confirm("Remove this offline copy?")) return;
    setPending((old) => [...old, t.id]);
    fail("");
    try {
      if (!android) {
        await deleteOffline(t.id);
        setDownloads(old=>old.filter(d=>d.id!==t.id));
        setNotice("Removed from Downloads.");
        if(!t.id.startsWith("offline:"))return;
        if(current?.id===t.id){
          audioRequest.current++;
          audio.current.pause();
          audio.current.removeAttribute("src");
          audio.current.load();
          setQueue([]);
          select(0);
          seek(0);
        }else if(current){
          const remaining=queue.filter(d=>d.id!==t.id);
          setQueue(remaining);
          select(remaining.indexOf(current));
        }
      } else await music.offline({ action: "remove", song: t, id: t.id });
      const without = (items) => items.filter((item) => item.id !== t.id);
      like(without);
      log(without);
      save((old) => old.map((l) => ({ ...l, songs: without(l.songs) })));
      setDownloads((old) => old.filter((d) => d.id !== t.id));
    } catch {
      fail("Could not remove this download.");
    } finally {
      setPending((old) => old.filter((id) => id !== t.id));
    }
  }

  const pause = () => (android ? control("pause") : audio.current?.pause());
  const list = lists.find((l) => l.id === page);

  const browseStreams = connected && (home || (page === "Search" && !term));
  const feed = useRegionalMusic(browseStreams && (android || showCharts) ? region : null, refreshTick);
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
    page === "Search" && !offlineMode ? term : "",
    refreshTick,
    retry + ":" + videoRetry,
    android ? music : null,
    region,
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

  const savedMatches = useMemo(
    () =>
      page === "Search" && term
        ? available.filter((t) => matchesLibrary(t, term))
        : [],
    [page, term, available],
  );

  const favoritePage = page === "Favorites";
  const shownVideos = favoritePage ? favoriteVideos : musicVideos;

  const activeId = videoPlayback.id || video;
  const activeClip =
    videoQueue.find((v) => v.id === activeId) ||
    musicVideos.find((v) => v.id === activeId) ||
    favoriteVideos.find((v) => v.id === activeId) ||
    (chart || []).find((v) => v.id === activeId);

  function openVideo(
    id,
    session = null,
    source = shownVideos,
    embedded = false,
  ) {
    const cleanId = id?.startsWith("yt:") ? id.slice(3) : id;
    if (android && !embedded)
      return start(
        0,
        audioQueue(cleanId, source, session, [...downloads, ...tracks], musicVideos),
      );
    audioRequest.current++;
    if (!session?.recovering) failedEmbeds.current.clear();
    if (window.innerWidth < 1120) setPanel(false);
    setVideoPlayback({});
    setEmbedError(false);
    const at = source.findIndex((t) => t.id === cleanId);
    const ordered =
      at < 0 ? source : source.slice(at).concat(source.slice(0, at));
    const videos = combineStreams(ordered, session?.clips || []);
    setVideoQueue(videos);
    setUpcomingVideos(
      videos
        .filter((t) => t.id !== cleanId)
        .slice(0, 49)
        .map((t) => t.id),
    );
    pause();
    watch(cleanId);
    const clip = videos.find((v) => v.id === cleanId);
    if (clip) {
      const entry = { ...clip, id: "yt:" + clip.id };
      log((old) =>
        [entry, ...old.filter((t) => t.id !== entry.id)].slice(0, 40),
      );
    }
    document.querySelector("main").scrollTop = 0;
  }

  async function startRadio(track) {
    const rawId = track?.id?.startsWith("yt:") ? track.id.slice(3) : track?.id;
    if (!rawId || !/^[\w-]{11}$/.test(rawId) || radioLoading) return;
    setRadioLoading(true);
    fail("");
    try {
      const r = await fetch(
        (import.meta.env.VITE_API_ORIGIN || "") +
          "/api/youtube?" +
          new URLSearchParams({ radio: rawId }),
        { signal: AbortSignal.timeout(8500) },
      );
      if (!r.ok) throw Error("Radio unavailable");
      const data = await r.json();
      if (!Array.isArray(data?.items) || !data.items.length)
        throw Error("Empty radio");
      openVideo(data.items[0].id, null, data.items);
    } catch {
      fail("Could not start Smart Radio right now.");
    } finally {
      setRadioLoading(false);
    }
  }

  useEffect(() => {
    if (android || !navigator.mediaSession || !window.MediaMetadata || !current || video) return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title:current.title, artist:current.artist,
      artwork:[{src: current.image || "/icon.svg"}],
    });
    const controls = {play:resume, pause, nexttrack:()=>next(1), previoustrack:()=>next(-1),
      seekto:({seekTime})=>{if(Number.isFinite(seekTime))audio.current.currentTime=seekTime}};
    for(const [action,handler] of Object.entries(controls)){
      try { session.setActionHandler(action,handler); } catch {}
    }
    return ()=>{
      session.metadata=null;
      for(const action of Object.keys(controls)){
        try { session.setActionHandler(action,null); } catch {}
      }
    };
  },[current,video,queue,index,shuffle]);

  const failedEmbeds = useRef(new Set());
  // Automatic fallback if a distributor blocks an embed on web.
  useEffect(() => {
    if (!video || embedError !== activeId || !activeClip) return;
    failedEmbeds.current.add(activeId);
    if (failedEmbeds.current.size >= 3) return;
    const song = chartRecording(activeClip) || activeClip;
    const request = new AbortController();
    setRecovering(true);
    const params = new URLSearchParams({
      q: (song.artist + " " + song.title).trim(),
      catalog: "1",
    });
    fetch((import.meta.env.VITE_API_ORIGIN || "") + "/api/youtube?" + params, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(9500)]),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((result) => {
        if (request.signal.aborted || !result?.items) return;
        const clips = playbackVideos(song, result.items)
          .filter((t) => !failedEmbeds.current.has(t.id) && (!activeClip.artTrack || t.artTrack))
          .slice(0, 3);
        if (!clips.length) return;
        const at = videoQueue.findIndex((t) => t.id === activeId);
        const rest = videoQueue.slice(at + 1).concat(videoQueue.slice(0, at));
        openVideo(clips[0].id, { song, clips, recovering: true }, [clips[0], ...rest], true);
      })
      .catch(() => {})
      .finally(() => {
        if (!request.signal.aborted) setRecovering(false);
      });
    return () => {
      request.abort();
      setRecovering(false);
    };
  }, [video, activeId, embedError, activeClip, videoQueue]);

  function start(i, songs = rows) {
    if (!songs[i]) return;
    const selected = songs[i];
    if (!android && selected.id.startsWith("yt:")) {
      const clips = songs
        .filter((t) => t.id.startsWith("yt:"))
        .map(normalizeClip);
      return openVideo(selected.id.slice(3), null, clips, true);
    }
    if (!android) {
      // A mixed history or playlist must not switch an audio session to an embed.
      songs = songs.filter(t => !t.id.startsWith("yt:"));
      i = songs.indexOf(selected);
    }
    if (android && selected.id.startsWith("device:") && songs.length>200) {
      songs=songs.slice(i).concat(songs.slice(0,i)).slice(0,200);
      i=0;
    }
    if (offlineMode) {
      songs = songs.filter(offline);
      i = songs.indexOf(selected);
      if (i < 0) return;
    }
    watch("");
    setQueue(songs);
    select(i);
    seek(0);
    fail("");
    if (android) {
      return control("load", {
        songs,
        index: i,
        repeat,
        shuffle,
        direct: "",
      });
    }
    const a = audio.current;
    const ticket=++audioRequest.current;
    a.onerror=null;
    if(objectUrl.current){URL.revokeObjectURL(objectUrl.current);objectUrl.current=null}
    if(offline(selected)||selected.id.startsWith("offline:")){
      a.pause();
      readOffline(selected.id).then(blob=>{
        if(ticket!==audioRequest.current)return;
        if(!blob)throw Error("Missing audio");
        objectUrl.current=URL.createObjectURL(blob);
        a.src=objectUrl.current;
        a.onerror=()=>fail("This saved file cannot be played.");
        resume();
      }).catch(()=>{if(ticket===audioRequest.current)fail("Download missing. Save the track again.")});
      return;
    }
    const routes = streamRoutes(selected);
    const first = routes.shift();
    a.onerror = () => {
      if (routes.length) {
        a.src = routes.shift();
        resume();
      } else fail("Stream unavailable. Try another track.");
    };
    if (first) {
      if (a.src !== first || a.error) a.src = first;
      else if (a.currentTime > 0) a.currentTime = 0;
      resume();
    }
  }

  function resume() {
    watch("");
    fail("");
    if (android) return control("play");
    audio.current?.play().catch((e) => {
      if (e.name !== "AbortError" && !audio.current?.error)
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

  function navigate(p) {
    go(p);
    if (window.innerWidth < 1120) setPanel(false);
    input.current?.reset(p === "Search");
    watch("");
    submit("");
    filter("All");
    fail("");
    document.querySelector("main").scrollTop = 0;
  }

  async function startRadio(track) {
    const rawId = track?.id?.startsWith("yt:") ? track.id.slice(3) : track?.id;
    if (!rawId || !/^[\w-]{11}$/.test(rawId) || radioLoading) return;
    setRadioLoading(true);
    fail("");
    try {
      const r = await fetch(
        (import.meta.env.VITE_API_ORIGIN || "") +
          "/api/youtube?" +
          new URLSearchParams({ radio: rawId }),
        { signal: AbortSignal.timeout(8500) },
      );
      if (!r.ok) throw Error("Radio unavailable");
      const data = await r.json();
      if (!Array.isArray(data?.items) || !data.items.length)
        throw Error("Empty radio");
      openVideo(data.items[0].id, null, data.items);
    } catch {
      fail("Could not start Smart Radio right now.");
    } finally {
      setRadioLoading(false);
    }
  }

  function searchFor(q) {
    const id = !offlineMode && videoId(q);
    if (id) {
      submit("");
      openVideo(id, null, []);
      return;
    }
    if (q && !/^https?:/i.test(q))
      remember(
        [q, ...history.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(
          0,
          8,
        ),
      );
    watch("");
    document.querySelector("main").scrollTop = 0;
    setSearchTab("Audio");
    if (window.innerWidth < 1120) setPanel(false);
    submit(q);
    go("Search");
    reload(retry + 1);
  }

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

  const liked = (t) => likes.some((x) => x.id === t.id);
  const toggle = (t) =>
    like(liked(t) ? likes.filter((x) => x.id !== t.id) : [t, ...likes]);

  function favorite(t, isVideo = false) {
    if (t.id?.startsWith("yt:")) {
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

  const allRows = offlineHome
    ? available
    : (list?.songs ??
      {
        Favorites: likes,
        Recent: recent,
        Search: [...savedMatches, ...tracks],
        Queue: queue,
        Downloads: downloads,
        "On device": localRows,
      }[page] ??
      tracks);
  const rows = offlineMode
    ? page === "Search"
      ? term
        ? savedMatches
        : available
      : allRows.filter(offline)
    : allRows;

  const recentTracks = offlineHome ? recent.filter(offline) : recent;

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
        Convert your own local video or audio file to MP3 on this device (up to
        one hour).
      </p>
      <div role="status">{conversion}</div>
    </div>
  );

  return (
    <>
      <aside>
        <b>
          <img src="/icon.svg" alt="" />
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
          {nav("Downloads", Download)}
          {android && nav("On device", FileMusic)}
          <hr />
          <button onClick={() => create()}>
            <Plus />
            New playlist
          </button>
          {lists.map((l) => nav(l.id, ListMusic, l.name))}
        </section>
        <small>
          Open-source player · No audio hosted.
          {!android && (
            <>
              {" "}
              <a
                href="https://github.com/razaele0003/jhocobai/issues"
                target="_blank"
                rel="noreferrer"
              >
                Copyright / Removal ↗
              </a>
            </>
          )}
        </small>
      </aside>
      <main className={panelOpen ? "with-panel" : ""}>
        <header>
          <Discover
            key={String(offlineMode)}
            offlineMode={offlineMode}
            {...{ history, recent, likes, lists, downloads }}
            searchRef={input}
            onAdd={add}
            onPlay={(idx, songs) => start(idx, songs)}
            onSearch={searchFor}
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
        {android && (home || page==="Search") && (
          <button className="saved-link" onClick={()=>navigate("On device")}>
            <FileMusic/> On device ({deviceSongs.length})
          </button>
        )}
        {!android && home && (
          <button className="saved-link" onClick={()=>navigate("Downloads")}><FileMusic/> Add music from this device</button>
        )}
        {(android || downloads.length>0) && (home || page === "Search") && (
          <button className="saved-link" onClick={() => navigate("Downloads")}>
            <Download />
            Downloads ({downloads.length})
          </button>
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
              Close player
            </button>
            {activeClip && downloadButton(activeClip,true)}
            <VideoPlayer
              key={video}
              video={video}
              upcoming={upcomingVideos}
              controller={videoController}
              onState={(st) => {
                setVideoPlayback(st);
                if (st.playing) setEmbedError(false);
              }}
              onError={() => setEmbedError(activeId)}
            />
            {embedError === activeId && (
              <p role="status">
                {recovering
                  ? "Trying another recording..."
                  : "This track cannot play here. Try another version."}
              </p>
            )}
          </div>
        )}
        {home && (
          <>
            <article>
              <small>
                <Headphones size={16} />{" "}
                {offlineHome ? "OFFLINE" : "GLOBAL STREAMING"}
              </small>
              <h1>{offlineHome ? "Downloads" : "Jhocobai"}</h1>
              <p>
                {offlineHome
                  ? "Music saved on this device."
                  : "Stream the latest global music charts and search any song or artist."}
              </p>
              <button
                className="primary"
                disabled={
                  offlineHome
                    ? !available.length
                    : !tracks.length && (!android || !chart?.length)
                }
                onClick={() =>
                  offlineHome
                    ? start(0, available)
                    : tracks.length
                      ? start(0, tracks)
                      : android && chart?.length && openVideo(chart[0].id, null, chart)
                }
              >
                <Play fill="currentColor" />
                Play mix
              </button>
            </article>
            {!offlineHome && (
              <div className="chips">
                {GENRES.map((g) => (
                  <button
                    className={genre === g ? "chosen" : ""}
                    key={g}
                    onClick={() => filter(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
            {recentTracks.length > 0 && (
              <section className="recent">
                <div className="shelf-heading">
                  <h2>Recently played</h2>
                  <button onClick={() => navigate("Recent")}>Show all</button>
                </div>
                <div className="cards">
                  {recentTracks.slice(0, 8).map((t, i) => (
                    <button key={t.id} onClick={() => start(i, recentTracks)}>
                      <Cover track={t} />
                      <strong>{t.title}</strong>
                      <span>{t.artist}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {browseStreams && !android && (
          <button className="chart-toggle" aria-expanded={showCharts} onClick={()=>setShowCharts(v=>!v)}>
            <Play /> {showCharts ? "Hide" : "Browse"} YouTube charts
          </button>
        )}
        {browseStreams && (android || showCharts) && (
          <StreamShelf
            audioOnly={android}
            title="Music charts"
            key={region}
            regions={feed.regions}
            latest={latestUploads}
            onLatest={setLatestUploads}
            downloadButton={downloadButton}
            items={chart}
            region={region}
            onRegion={setRegion}
            play={openVideo}
            favorite={favorite}
          />
        )}
        <h2>
          {home
            ? offlineHome
              ? "Saved songs"
              : "Top tracks"
            : offlineMode && page === "Search"
              ? "Search downloads"
              : list?.name || (page === "Search" && term ? term : page)}
        </h2>
        {!android && (home || (page === "Search" && !term)) && status && <p role="status">{status}</p>}
        {page === "Library" ? (
          <div className="library">
            {nav("Favorites", Star)}
            {nav("Recent", Clock3)}
            {nav("Downloads", Download)}
          {android && nav("On device", FileMusic)}
            {converter}
            <button onClick={() => create()}>
              <Plus />
              New playlist
            </button>
            {lists.map((l) => nav(l.id, ListMusic, l.name))}
          </div>
        ) : (
          <>
            {!android && page === "Search" && term && !offlineMode && (
              <WebSearch
                key={term + ":" + region}
                downloadButton={downloadButton}
                tab={searchTab}
                choose={setSearchTab}
                query={term}
                region={region}
                feed={searchFeed}
                items={musicVideos}
                artistSongs={artistSongs}
                play={openVideo}
                favorite={favorite}
                loadMore={loadMore}
                retry={() => retryVideo(n => n + 1)}
              />
            )}
            {android && page === "Search" && term && !offlineMode && searchFeed.artist && (
              <StreamShelf
                audioOnly={android}
                key={term + ":artist"}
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
              ((android && page === "Search" && term) ||
                (favoritePage && favoriteVideos.length > 0)) && (
                <section className="native-results">
                  <h3>{favoritePage ? "Favorite songs" : "Songs"}</h3>
                  {!favoritePage && videoState === "loading" && (
                    <p role="status">Finding songs...</p>
                  )}
                  {!favoritePage &&
                    !shownVideos.length &&
                    ["unavailable", "empty"].includes(videoState) && (
                      <section className="video-status">
                        <span>
                          {videoState === "empty"
                            ? "No matching songs found."
                            : "Music search is temporarily unavailable."}
                        </span>
                        {videoState === "unavailable" && (
                          <button onClick={() => retryVideo((n) => n + 1)}>
                            Retry search
                          </button>
                        )}
                      </section>
                    )}
                  <StreamShelf
                    title=""
                    key={term || "fav"}
                    items={shownVideos}
                    play={openVideo}
                    favorite={favorite}
                    downloadButton={downloadButton}
                    audioOnly={android}
                    more={
                      !favoritePage && searchFeed.next ? () => loadMore(false) : null
                    }
                    busy={searchFeed.more === "loading"}
                    error={searchFeed.more === "error"}
                  />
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
            {android && page==="On device" && <section className="offline-panel">
              <strong>{deviceSongs.length} tracks on this phone</strong>
              <p role="status">{deviceStatus || "Play your audio files directly, even without internet."}</p>
              <button onClick={()=>scanPhone(true)}><FileMusic/> {deviceStatus?"Allow music access":"Refresh music"}</button>
              <input className="library-filter" type="search" aria-label="Filter phone music" placeholder="Search your phone" value={libraryFilter} onChange={e=>{setLibraryFilter(e.target.value);setLibraryLimit(100)}}/>
            </section>}
            {!android && page==="Downloads" && <section className="offline-panel">
              <strong>{downloads.length} saved in this browser</strong>
              <p>Choose music files or a folder to keep in this browser. Clearing site data removes your downloads.</p>
              <input hidden multiple type="file" accept="audio/*,.mp3,.wav,.flac,.m4a,.opus,.ogg,.aac" ref={filePicker} aria-label="Choose music files" onChange={importBrowserFiles}/>
              <input hidden multiple type="file" webkitdirectory="" ref={folderPicker} aria-label="Choose music folder" onChange={importBrowserFiles}/>
              <button disabled={importing} onClick={()=>filePicker.current.click()}><Plus/>Add music files</button>
              <button disabled={importing} onClick={()=>folderPicker.current.click()}><FileMusic/>Add music folder</button>
              {converter}
              <div role="status">{notice}</div>
            </section>}
            {android && page === "Downloads" && (
              <section className="offline-panel">
                <strong>{downloads.length} saved on this phone</strong>
                <p>
                  Import audio files from your phone to play offline anytime.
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
            {!home &&
              page !== "Downloads" && page !== "On device" &&
              !rows.length &&
              !(page === "Search" && !offlineMode) &&
              !(favoritePage && favoriteVideos.length > 0) && (
                <p>
                  {offlineMode
                    ? "No saved songs here. Open Downloads to import music."
                    : "Nothing here yet. Explore Music charts on Home or search any song."}
                </p>
              )}
            {!android && !offlineMode && page === "Search" && term && searchTab === "Audio" && (
              <div className="audio-status">
                <p role="status">{status || ("Audio only - " + rows.length + (rows.length === 1 ? " track" : " tracks"))}</p>
                {!rows.length && !status.startsWith("Loading") && (
                  <button onClick={()=>setSearchTab("YouTube Music")}>Check YouTube Music (embedded player)</button>
                )}
              </div>
            )}
            {(android || offlineMode || page !== "Search" || !term || searchTab === "Audio") && rows.slice(0, page==="On device"||offlineHome?libraryLimit:rows.length).map((t, i) => (
              <div className="row" key={t.id}>
                <button className="song" onClick={() => start(i)}>
                  <em>{i + 1}</em>
                  <Cover track={t} />
                  <div>
                    <strong className={current?.id === t.id ? "accent" : ""}>
                      {t.title}
                    </strong>
                    <span>
                      {t.artist} · {providerLabel(t)}
                    </span>
                  </div>
                </button>
                {!android && page!=="Downloads" && (offline(t)||downloadUrl(t)) && downloadButton(t)}
                {(android || page==="Downloads") && !t.id.startsWith("device:") && offline(t) && (
                  <button
                    type="button"
                    title="Remove download"
                    aria-label={"Remove download of " + t.title}
                    disabled={pending.includes(t.id)}
                    onClick={() => removeLocal(t)}
                  >
                    {pending.includes(t.id) ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      <CircleCheck className="accent" />
                    )}
                  </button>
                )}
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
                <span>{t.duration ? time(t.duration) : ""}</span>
              </div>
            ))}
            {(page==="On device" || offlineHome) && rows.length>libraryLimit &&
              <button className="more-streams" onClick={()=>setLibraryLimit(n=>n+100)}>Show more songs</button>}
          </>
        )}
      </main>
      {panelOpen && (
        <section className="audio-panel" aria-label="Now playing">
          <div className="panel-head">
            <strong>Now playing</strong>
            <button title="Close now playing" onClick={()=>setPanel(false)}><X/></button>
          </div>
          <Cover track={current} />
          <h2>{current.title}</h2>
          <span>{current.artist} &middot; {providerLabel(current)}</span>
          <div className="panel-actions">
            {favorite(current)}
            <button onClick={()=>setShowLyrics(v=>!v)}><AlignLeft/>Lyrics</button>
            <button onClick={()=>add(current)}><Plus/>Playlist</button>
          </div>
          {!!upNext.length && !shuffle && !repeat && <>
            <h3>Up next</h3>
            {upNext.map((track,n)=><button key={track.id} className="panel-track" onClick={()=>start((index+n+1)%queue.length,queue)}>
              <Cover track={track}/><div><strong>{track.title}</strong><span>{track.artist}</span></div>
            </button>)}
          </>}
        </section>
      )}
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
                <strong>{activeClip?.title || "YouTube Music"}</strong>
                <span>{activeClip?.artist || "Now playing"}</span>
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
              {activeClip && (
                <>
                  <button
                    title="Start Smart Radio"
                    disabled={radioLoading}
                    onClick={() => startRadio(activeClip)}
                  >
                    <Radio />
                  </button>
                  <button
                    title="Lyrics"
                    className={showLyrics ? "accent" : ""}
                    onClick={() => setShowLyrics((v) => !v)}
                  >
                    <AlignLeft />
                  </button>
                </>
              )}
              <button title="Close player" onClick={() => watch("")}>
                <X />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="now">
              {!android && current ? (
                <button className="panel-toggle" title="Now playing" aria-expanded={!!panelOpen} onClick={()=>setPanel(v=>!v)}>
                  <Cover track={current} />
                </button>
              ) : <Cover track={current} />}
              <div>
                <strong>{current?.title || "Jhocobai"}</strong>
                <span>
                  {current
                    ? current.artist +
                      " · " +
                      (android && offline(current)
                        ? "Offline"
                        : providerLabel(current))
                    : "Choose a track"}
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
              {current && current.id.startsWith("yt:") && (
                <button
                  title="Start Smart Radio"
                  disabled={radioLoading}
                  onClick={() => startRadio(current)}
                >
                  <Radio />
                </button>
              )}
              {current && (
                <button
                  title="Lyrics"
                  className={showLyrics ? "accent" : ""}
                  onClick={() => setShowLyrics((v) => !v)}
                >
                  <AlignLeft />
                </button>
              )}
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
      {showLyrics && (video ? activeClip : current) && (
        <Lyrics
          track={video ? activeClip : current}
          position={video ? 0 : pos}
          onClose={() => setShowLyrics(false)}
        />
      )}
      <BrazilDance />
      {saving && <div className="toast" role="status"><LoaderCircle className="spin"/>{saving.label}</div>}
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
