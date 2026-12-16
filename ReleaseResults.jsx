import React from "react";
import { Play, LoaderCircle } from "lucide-react";
import { sameAudio } from "./recordings.js";

export default function ReleaseResults({
  matches,
  term,
  tracks,
  playRelease,
  resolving,
  downloadControl,
  favorite,
}) {
  const { top, releases } = matches;
  if (!top) return null;
  function render(song, lead) {
    const audio = tracks.find((t) => sameAudio(song, t));
    const busy = resolving === song.key;
    const label = busy ? "Finding stream" : "Play";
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
            {audio
              ? "In-app audio"
              : song.video
                ? "YouTube \u00b7 " + song.video.artist
                : "Tries a full stream first, then an available preview"}
          </small>
        )}
      </section>
    );
  }
  return (
    <section className="release-results">
      {render(top, true)}
      {releases.length > 1 && (
        <details key={term}>
          <summary>More matches ({releases.length - 1})</summary>
          {releases.slice(1).map((song) => render(song, false))}
        </details>
      )}
    </section>
  );
}
