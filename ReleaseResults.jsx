import React, { useMemo } from "react";
import { Play, LoaderCircle } from "lucide-react";
import { sameAudio } from "./recordings.js";

export default function ReleaseResults({
  matches,
  android,
  term,
  tracks,
  playRelease,
  resolving,
  downloadControl,
  favorite,
}) {
  const { top, releases } = matches;
  const audioBySong = useMemo(
    () =>
      new Map(
        releases.map((song) => [
          song.key,
          tracks.find((t) => sameAudio(song, t)),
        ]),
      ),
    [releases, tracks],
  );
  if (!top) return null;
  const ready = (song) => song.video || audioBySong.get(song.key);
  const available = releases.filter((song) => song !== top && ready(song));
  const other = releases.filter((song) => song !== top && !ready(song));
  function render(song, lead) {
    const audio = audioBySong.get(song.key);
    const busy = resolving === song.key;
    const label = busy
      ? "Finding stream"
      : ready(song)
        ? "Play"
        : "Find stream";
    return (
      <section
        key={song.key}
        className={"release-row" + (lead ? " lead-release" : "")}
      >
        <img
          loading={lead ? "eager" : "lazy"}
          src={song.image || "/icon.svg"}
          alt=""
          onError={(e) => {
            e.currentTarget.src = "/icon.svg";
          }}
        />
        <div className="release-info">
          {lead && <small>Top match</small>}
          <strong>{song.title}</strong>
          <span>{song.artist}</span>
          {song.album && <span>{song.album}</span>}
        </div>
        <div className="release-actions">
          <button
            className="release-play"
            disabled={busy}
            onClick={() => playRelease(song, audio)}
            aria-label={label + " " + song.title + " by " + song.artist}
            title={label}
          >
            {busy ? (
              <LoaderCircle className="spin" />
            ) : (
              <Play fill="currentColor" />
            )}
            {lead && label}
          </button>
          {audio && downloadControl(audio, true)}
          {audio ? favorite(audio) : song.video && favorite(song.video, true)}
        </div>
        {lead && (
          <small className="stream-label">
            {android
              ? ready(song)
                ? "In-app audio"
                : "Find full recording"
              : audio
                ? "In-app audio"
                : song.video
                  ? "YouTube \u00b7 " + song.video.artist
                  : "Find a full recording in Jhocobai"}
          </small>
        )}
      </section>
    );
  }
  return (
    <section className="release-results">
      {render(top, true)}
      {available.length > 0 && (
        <section className="available-streams">
          <h3>Ready to play</h3>
          {available.slice(0, 5).map((song) => render(song, false))}
          {available.length > 5 && (
            <details key={term + "streams"}>
              <summary>Show {available.length - 5} more songs</summary>
              {available.slice(5).map((song) => render(song, false))}
            </details>
          )}
        </section>
      )}
      {other.length > 0 && (
        <details key={term}>
          <summary>More matches ({other.length})</summary>
          {other.map((song) => render(song, false))}
        </details>
      )}
    </section>
  );
}
