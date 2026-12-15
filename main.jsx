import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Download,
  CircleCheck,
  LoaderCircle,
  Heart,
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
import { Capacitor, registerPlugin } from "@capacitor/core";
import "./style.css";
import Discover from "./Discover.jsx";
import { catalog, primary, mirror } from "./catalog.js";
const android = Capacitor.getPlatform() === "android";
const music = registerPlugin("JhocoMusic");
const time = (n) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
function saved(key, initial) {
  const [value, set] = useState(
    () => JSON.parse(localStorage.getItem(key)) ?? initial,
  );
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [value]);
  return [value, set];
}
function cover(t) {
  return (
    <img
      alt=""
      decoding="async"
      src={t?.image || "/icon.svg"}
      onError={(e) => (e.currentTarget.src = "/icon.svg")}
    />
  );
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
  const [page, go] = useState("Home"),
    [tracks, setTracks] = useState([]),
    [query, setQuery] = useState(""),
    [term, submit] = useState(""),
    [genre, filter] = useState("All"),
    [status, message] = useState("Loading music…");
  const [likes, like] = saved("likes", []),
    [lists, save] = saved("playlists", []),
    [recent, log] = saved("recent", []);
  const [queue, setQueue] = useState([]),
    [index, select] = useState(0),
    [playing, play] = useState(false),
    [pos, seek] = useState(0),
    [repeat, loop] = useState(false),
    [shuffle, mix] = useState(false);
  const [adding, add] = useState(null),
    [musicVideos, setVideos] = useState([]),
    [video, watch] = useState(""),
    [error, fail] = useState(""),
    [retry, reload] = useState(0);
  const input = useRef();
  const [history, remember] = saved("search-history", []);
  const audio = useRef(),
    current = queue[index],
    home = page === "Home";
  const [downloads, setDownloads] = saved("downloads", []);
  const [pending, setPending] = useState([]);
  const generation = useRef(-1);
  const lastError = useRef("");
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
      .offline({ action: "check", ids })
      .then((result) =>
        setDownloads((old) =>
          old.filter((t) => !ids.includes(t.id) || result.ids.includes(t.id)),
        ),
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
  const offline = (t) => downloads.some((d) => d.id === t.id);
  async function download(t) {
    const remove = offline(t);
    if (remove && !confirm("Remove this offline copy?")) return;
    setPending((old) => [...old, t.id]);
    fail("");
    try {
      await music.offline({
        action: remove ? "remove" : "save",
        song: t,
        id: t.id,
      });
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
  const pause = () => (android ? control("pause") : audio.current.pause());
  const list = lists.find((l) => l.id === page);
  const rows =
    list?.songs ??
    {
      "Liked Songs": likes,
      Recent: recent,
      Queue: queue,
      Downloads: downloads,
    }[page] ??
    tracks;
  const liked = (t) => likes.some((x) => x.id === t.id);
  const toggle = (t) =>
    like(liked(t) ? likes.filter((x) => x.id !== t.id) : [t, ...likes]);
  function navigate(p) {
    go(p);
    if (p === "Search") requestAnimationFrame(() => input.current?.focus());
    watch("");
    setQuery("");
    submit("");
    filter("All");
    fail("");
    document.querySelector("main").scrollTop = 0;
  }
  useEffect(() => {
    if (!home && page !== "Search") return;
    const controller = new AbortController();
    setTracks([]);
    message("Loading music…");
    async function load() {
      const songs = await catalog(term, genre, controller.signal);
      if (controller.signal.aborted) return;
      setTracks(songs);
      message(songs.length ? "" : "No matches. Try another title.");
    }
    load().catch(() => {
      if (!controller.signal.aborted)
        message("Could not load music. Check your connection and retry.");
    });
    return () => controller.abort();
  }, [term, genre, page, retry]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) watch("");
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => {
    setVideos([]);
    if (page !== "Search" || !term) return;
    const origin = import.meta.env.VITE_API_ORIGIN || "";
    if (android && !origin) return;
    const controller = new AbortController();
    fetch(origin + "/api/youtube?q=" + encodeURIComponent(term), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data)) setVideos(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [term, page, retry]);
  function openVideo(id) {
    pause();
    go("Search");
    watch(id);
    document.querySelector("main").scrollTop = 0;
  }
  function start(i, songs = rows) {
    if (!songs[i]) return;
    watch("");
    setQueue(songs);
    select(i);
    seek(0);
    fail("");
    if (android) return control("load", { songs, index: i, repeat, shuffle });
    const a = audio.current;
    const track = songs[i];
    const path = track.id + "/stream?app_name=Jhocobai";
    a.src = track.stream || (track.viaMirror ? mirror : primary) + path;
    a.onerror = () => {
      if (!track.stream && !a.dataset.retried) {
        a.dataset.retried = "yes";
        a.src = (track.viaMirror ? primary : mirror) + path;
        resume();
      } else fail("Stream unavailable. Try another track.");
    };
    delete a.dataset.retried;
    resume();
  }
  function resume() {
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
  const heart = (t) => (
    <button title={liked(t) ? "Unlike" : "Like"} onClick={() => toggle(t)}>
      <Heart
        fill={liked(t) ? "#bd9aff" : "none"}
        color={liked(t) ? "#bd9aff" : "currentColor"}
      />
    </button>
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
          {nav("Liked Songs", Heart)}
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
          Catalog by{" "}
          <a
            href={
              tracks[0]?.stream ? "https://openverse.org/" : "https://audius.co"
            }
            target="_blank"
          >
            {tracks[0]?.stream ? "Openverse" : "Audius"} ↗
          </a>
        </small>
      </aside>
      <main>
        <header>
          <Discover
            {...{ input, query, setQuery, history, recent, likes }}
            tracks={tracks}
            onAdd={add}
            onPlay={start}
            onSearch={(q) => {
              setQuery(q);
              const id = videoId(q);
              if (id) {
                submit("");
                openVideo(id);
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
        {home && (
          <>
            <article>
              <small>
                <Headphones size={16} /> WEEKLY SPOTLIGHT
              </small>
              <h1>Golden Hour</h1>
              <p>
                {tracks[0]?.stream
                  ? "Free music from Openverse · CC0"
                  : "A sunset soundtrack from Audius trending."}
              </p>
              <button
                className="primary"
                disabled={!tracks.length}
                onClick={() => start(0, tracks)}
              >
                <Play fill="currentColor" />
                Play mix
              </button>
            </article>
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
            <h2>{tracks[0]?.stream ? "Openverse picks" : "Trending now"}</h2>
            <div className="cards">
              {tracks.slice(0, 6).map((t, i) => (
                <button key={t.id} onClick={() => start(i)}>
                  {cover(t)}
                  <strong>{t.title}</strong>
                  <span>{t.artist}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <h2>
          {home
            ? "Top tracks"
            : page === "Search" && tracks[0]?.stream
              ? "Openverse · CC0"
              : list?.name ||
                (page === "Search" && !term ? "Recommended for you" : page)}
        </h2>
        {page === "Library" ? (
          <div className="library">
            {nav("Liked Songs", Heart)}
            {nav("Recent", Clock3)}
            {android && nav("Downloads", Download)}
            <button onClick={() => create()}>
              <Plus />
              New playlist
            </button>
            {lists.map((l) => nav(l.id, ListMusic, l.name))}
          </div>
        ) : (
          <>
            {video && (
              <div className="video">
                <button onClick={() => watch("")}>
                  <X />
                  Close video
                </button>
                <iframe
                  title="YouTube"
                  src={
                    "https://www.youtube.com/embed/" +
                    video +
                    "?autoplay=1&playsinline=1"
                  }
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                />
                <a href={"https://youtu.be/" + video} target="_blank">
                  Open on YouTube ↗
                </a>
              </div>
            )}
            {page === "Search" && term && musicVideos.length > 0 && (
              <section className="music-results">
                <h3>Music on YouTube</h3>
                <div>
                  {musicVideos.map((t) => (
                    <button key={t.id} onClick={() => openVideo(t.id)}>
                      <img src={t.image} alt="" />
                      <strong>{t.title}</strong>
                      <span>{t.artist}</span>
                    </button>
                  ))}
                </div>
                <h3>Songs</h3>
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
            {!rows.length && (
              <p>
                {home || page === "Search"
                  ? status
                  : "Nothing here yet. Explore music on Home."}
                {status.startsWith("Could") && home && (
                  <button onClick={() => reload(retry + 1)}>Retry</button>
                )}
              </p>
            )}
            {page === "Downloads" && (
              <p>
                Saved on this device. Tap the download arrow beside eligible
                songs to listen offline.
              </p>
            )}
            {rows.map((t, i) => (
              <div className="row" key={t.id}>
                <button className="song" onClick={() => start(i)}>
                  <em>{i + 1}</em>
                  {cover(t)}
                  <div>
                    <strong className={current?.id === t.id ? "accent" : ""}>
                      {t.title}
                    </strong>
                    <span>{t.artist}</span>
                  </div>
                </button>

                {android && (t.downloadable || offline(t)) && (
                  <button
                    title={offline(t) ? "Remove download" : "Save offline"}
                    disabled={pending.includes(t.id)}
                    onClick={() => download(t)}
                  >
                    {pending.includes(t.id) ? (
                      <LoaderCircle className="spin" />
                    ) : offline(t) ? (
                      <CircleCheck className="accent" />
                    ) : (
                      <Download />
                    )}
                  </button>
                )}
                {heart(t)}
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
            ))}
          </>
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
        <div className="now">
          {cover(current)}
          <div>
            <strong>{current?.title || "Jhocobai"}</strong>
            <span>
              {current ? (
                <a
                  href={current.source || "https://audius.co" + current.path}
                  target="_blank"
                >
                  {current.artist} ·{" "}
                  {current.stream ? "Openverse · CC0" : "Audius"} ↗
                </a>
              ) : (
                "Choose a track"
              )}
            </span>
          </div>
          {current && heart(current)}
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
                android ? control("repeat", { value: !repeat }) : loop(!repeat)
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
                else if (current) audio.current.currentTime = +e.target.value;
              }}
            />
            {time(current?.duration || 0)}
          </label>
        </div>
        <div className="tools">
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
