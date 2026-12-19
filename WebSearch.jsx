import React, { useEffect, useState } from "react";
import StreamShelf from "./StreamShelf.jsx";
import { combineStreams, musicStreams } from "./streams.js";
import { recordingKey } from "./recordings.js";

function Browse({ params, region, children }) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState(null);
  const key = new URLSearchParams({ ...params, region }).toString();
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    fetch((import.meta.env.VITE_API_ORIGIN || "") + "/api/youtube?" + key, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult(data.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult(false);
      });
    return () => controller.abort();
  }, [key, attempt]);
  if (result === false)
    return (
      <button className="more-streams" onClick={() => retry((n) => n + 1)}>
        Couldn’t load results. Retry
      </button>
    );
  if (!result) return <p role="status">Loading…</p>;
  if (!result.length) return <p>No matches here. Try another category.</p>;
  return children(result);
}

export default function WebSearch({
  query,
  region,
  items,
  feed,
  artistSongs,
  play,
  favorite,
  downloadButton,
  loadMore,
  retry,
  tab,
  choose,
}) {
  const [collection, open] = useState(null);
  const market = region === "WORLD" ? "US" : region;
  const songs = items.filter((t) => t.artTrack);
  const videos = items.filter((t) => !t.artTrack);
  const seed = songs[0] || items[0];
  const list = (tracks, props = {}) =>
    tracks.length ? (
      <StreamShelf
        key={tab + String(collection?.id)}
        searchList
        items={tracks}
        play={play}
        downloadButton={downloadButton}
        favorite={favorite}
        {...props}
      />
    ) : (
      <p>No matching songs here.</p>
    );
  const groups = [
    "Audio",
    "YouTube Music",
    "Videos",
    "Related",
    "Albums",
    "Playlists",
  ];
  if (artistSongs.length) groups.push("Artist uploads");
  return (
    <section className="web-results">
      <div
        className="search-categories"
        role="group"
        aria-label="Search categories"
      >
        {groups.map((name) => (
          <button
            key={name}
            aria-pressed={name === tab}
            disabled={name === "Related" && !seed}
            onClick={() => {
              choose(name);
              open(null);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {tab !== "Audio" && (
        <p className="source-note">
          Play here or save MP3s you have permission to download.
        </p>
      )}
      {tab === "YouTube Music" &&
        (items.length ? (
          songs.length ? (
            list(songs, {
              more: feed.next ? () => loadMore(false) : null,
              busy: feed.more === "loading",
              error: feed.more === "error",
            })
          ) : (
            <button className="more-streams" onClick={() => choose("Videos")}>
              No album recordings found. See videos ({videos.length})
            </button>
          )
        ) : feed.state === "unavailable" ? (
          <button onClick={retry}>Retry search</button>
        ) : (
          <p role="status">
            {feed.state === "empty"
              ? "No matching songs found."
              : "Finding songs…"}
          </p>
        ))}
      {tab === "Videos" && list(videos)}
      {tab === "Artist uploads" &&
        list(artistSongs, {
          more: feed.artistNext ? () => loadMore(true) : null,
          busy: feed.more === "loading",
          error: feed.more === "error",
        })}
      {tab === "Related" && seed && (
        <>
          <h3>
            Based on {seed.title} by {seed.artist}
          </h3>
          <Browse key={seed.id} region={market} params={{ radio: seed.id }}>
            {(tracks) =>
              list(
                musicStreams(combineStreams(tracks)).filter(
                  (t) =>
                    t.id !== seed.id && recordingKey(t) !== recordingKey(seed),
                ),
              )
            }
          </Browse>
        </>
      )}
      {(tab === "Albums" || tab === "Playlists") &&
        (collection ? (
          <>
            <button className="more-streams" onClick={() => open(null)}>
              ← Back to {tab.toLowerCase()}
            </button>
            <h3>{collection.title}</h3>
            <Browse
              key={collection.id}
              region={market}
              params={{ collection: collection.id }}
            >
              {(tracks) =>
                list(
                  combineStreams(tracks).map((t) =>
                    collection.id.startsWith("MPRE") && collection.image
                      ? { ...t, image: collection.image }
                      : t,
                  ),
                )
              }
            </Browse>
          </>
        ) : (
          <Browse
            key={tab}
            region={market}
            params={{ kind: tab.toLowerCase(), q: query }}
          >
            {(results) => (
              <div className="collection-grid">
                {results.map((entry) => (
                  <button key={entry.id} onClick={() => open(entry)}>
                    <img
                      loading="lazy"
                      src={entry.image || "/icon.svg"}
                      alt=""
                    />
                    <strong>{entry.title}</strong>
                    <span>{entry.subtitle}</span>
                  </button>
                ))}
              </div>
            )}
          </Browse>
        ))}
    </section>
  );
}
