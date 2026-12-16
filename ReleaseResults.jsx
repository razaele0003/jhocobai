import React from "react";
import { Play, ExternalLink } from "lucide-react";
import { sameAudio } from "./recordings.js";

function ServiceLinks({ song, term }) {
  const q = encodeURIComponent(song ? song.artist + " " + song.title : term);
  return (
    <div className="service-links">
      <a
        href={"https://open.spotify.com/search/" + q}
        target="_blank"
        rel="noopener noreferrer"
      >
        Search Spotify <ExternalLink />
      </a>
      <a
        href={
          song?.video
            ? "https://music.youtube.com/watch?v=" + song.video.id
            : "https://music.youtube.com/search?q=" + q
        }
        target="_blank"
        rel="noopener noreferrer"
      >
        {song?.video ? "YouTube Music" : "Search YouTube Music"}{" "}
        <ExternalLink />
      </a>
      {song?.apple && (
        <a href={song.apple.url} target="_blank" rel="noopener noreferrer">
          Apple Music <ExternalLink />
        </a>
      )}
      {song?.deezer && (
        <a href={song.deezer.url} target="_blank" rel="noopener noreferrer">
          Deezer <ExternalLink />
        </a>
      )}
    </div>
  );
}

export default function ReleaseResults({
  matches,
  term,
  tracks,
  openVideo,
  openApple,
  playAudio,
  downloadControl,
  favorite,
}) {
  const { top, releases } = matches;
  if (!top) return <ServiceLinks term={term} />;
  function render(song, lead) {
    const audio = tracks.find((t) => sameAudio(song, t));
    const action = audio
      ? () => playAudio(audio)
      : song.video
        ? () => openVideo(song.video.id)
        : song.apple
          ? () => openApple(song.apple)
          : null;
    const label = audio
      ? "Play song"
      : song.video
        ? "Play on YouTube"
        : song.apple
          ? "Apple Music player"
          : "Open Deezer";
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
          {action ? (
            <button
              className="release-play"
              onClick={action}
              aria-label={label + " – " + song.title + " by " + song.artist}
              title={label}
            >
              <Play fill="currentColor" />
              {lead && label}
            </button>
          ) : (
            <a
              className="release-play"
              href={song.deezer.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {lead && label}
              <ExternalLink />
            </a>
          )}
          {audio && downloadControl(audio, true)}
          {audio ? favorite(audio) : song.video && favorite(song.video, true)}
        </div>
        {lead && <ServiceLinks song={song} />}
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
