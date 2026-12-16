import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, Music2 } from "lucide-react";

function cleanTitle(t) {
  return (t || "")
    .replace(/\s*[\(\[][^)\]]*(official|video|audio|lyrics|visualizer|hd|4k|remaster|mv)[^)\]]*[\)\]]/gi, "")
    .replace(/\s*\|\s*.*$/, "")
    .trim();
}

function cleanArtist(a) {
  return (a || "").replace(/ - Topic$/i, "").replace(/VEVO$/i, "").trim();
}

function parseLrc(lrc) {
  if (!lrc) return [];
  const lines = [];
  for (const raw of lrc.split("\n")) {
    const match = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/.exec(raw.trim());
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const ms = match[3] ? Number(match[3].padEnd(3, "0")) / 1000 : 0;
    const text = match[4].trim();
    if (text) lines.push({ time: mins * 60 + secs + ms, text });
  }
  return lines;
}

const cache = new Map();

export default function Lyrics({ track, position, onClose }) {
  const [state, setState] = useState({ status: "idle", synced: [], plain: "" });
  const activeRef = useRef(null);

  const title = cleanTitle(track?.title);
  const artist = cleanArtist(track?.artist);
  const key = `${artist.toLowerCase()}|${title.toLowerCase()}`;

  useEffect(() => {
    if (!title) return;
    if (cache.has(key)) {
      setState(cache.get(key));
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading", synced: [], plain: "" });
    const params = new URLSearchParams({ track_name: title });
    if (artist && artist !== "Unknown artist") params.set("artist_name", artist);
    fetch("https://lrclib.net/api/search?" + params, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]),
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((items) => {
        if (controller.signal.aborted) return;
        const list = Array.isArray(items) ? items : [];
        const best =
          list.find((x) => x.syncedLyrics) ||
          list.find((x) => x.plainLyrics) ||
          null;
        const next = best
          ? {
              status: "ready",
              synced: parseLrc(best.syncedLyrics),
              plain: best.plainLyrics || "",
            }
          : { status: "empty", synced: [], plain: "" };
        cache.set(key, next);
        if (cache.size > 60) cache.delete(cache.keys().next().value);
        setState(next);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ status: "error", synced: [], plain: "" });
      });
    return () => controller.abort();
  }, [key, title, artist]);

  const activeIdx = useMemo(() => {
    if (!state.synced.length || !position) return -1;
    let idx = -1;
    for (let i = 0; i < state.synced.length; i++) {
      if (state.synced[i].time <= position + 0.3) idx = i;
      else break;
    }
    return idx;
  }, [state.synced, position]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIdx]);

  return (
    <div className="lyrics-panel" role="dialog" aria-label="Lyrics">
      <div className="lyrics-head">
        <div>
          <strong>{track?.title || "Lyrics"}</strong>
          <span>{artist || "Synced lyrics via LRCLIB"}</span>
        </div>
        <button type="button" title="Close lyrics" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="lyrics-body">
        {state.status === "loading" && <p role="status">Finding lyrics…</p>}
        {state.status === "error" && (
          <p>Lyrics service is temporarily unavailable.</p>
        )}
        {state.status === "empty" && (
          <p>
            <Music2 size={18} /> No lyrics found for this track yet.
          </p>
        )}
        {state.status === "ready" && state.synced.length > 0 && (
          <div className="lyrics-lines">
            {state.synced.map((line, i) => (
              <p
                key={i}
                ref={i === activeIdx ? activeRef : null}
                className={i === activeIdx ? "current-line" : ""}
              >
                {line.text}
              </p>
            ))}
          </div>
        )}
        {state.status === "ready" && !state.synced.length && state.plain && (
          <pre className="lyrics-plain">{state.plain}</pre>
        )}
      </div>
    </div>
  );
}
