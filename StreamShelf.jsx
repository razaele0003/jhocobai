import React, { useState } from "react";
import { Play } from "lucide-react";

const names =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;
const day = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export default function StreamShelf({
  title,
  searchList = false,
  audioOnly,
  items,
  play,
  region,
  onRegion,
  regions,
  latest,
  onLatest,
  more,
  busy,
  error,
  favorite,
  downloadButton,
}) {
  const [limit, setLimit] = useState(searchList ? 30 : 6);
  const expanded = limit > 6;
  const markets = region
    ? [...new Set([...regions, region])]
        .filter((code) => code !== "WORLD")
        .map((code) => [code, names?.of(code) || code])
        .sort((a, b) => a[1].localeCompare(b[1]))
    : [];
  if (!items?.length && !region && !more) return null;
  return (
    <section className="streams">
      <div className="stream-head">
        {title && <h2>{title}</h2>}
        {region && (
          <select
            aria-label="Music region"
            value={region}
            onChange={(e) => {
              setLimit(6);
              onRegion(e.target.value);
            }}
          >
            <option value="WORLD">Worldwide</option>
            {markets.map(([value, name]) => (
              <option value={value} key={value}>
                {name}
              </option>
            ))}
          </select>
        )}
        {!searchList && items?.length > 6 && (
          <button
            onClick={() => setLimit(expanded ? 6 : 30)}
            aria-expanded={expanded}
          >
            {expanded ? "Less" : "More (" + items.length + ")"}
          </button>
        )}
      </div>
      {region && (
        <div className="stream-sort">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              aria-pressed={latest === value}
              onClick={() => {
                setLimit(6);
                onLatest(value);
              }}
            >
              {value ? "Latest" : "Trending"}
            </button>
          ))}
          <span>{latest ? "By upload date" : "By chart position"}</span>
        </div>
      )}
      {!items ? (
        <p role="status">Loading songs…</p>
      ) : !items.length ? (
        <p>No songs available here right now.</p>
      ) : (
        <div className="stream-grid">
          {items.slice(0, limit).map((t) => (
            <div className="stream-track" key={t.id}>
              <button
                className="stream-start"
                aria-label={"Play " + t.title + " by " + t.artist}
                onClick={() => play(t.id, null, items)}
              >
                <img src={t.image || "/icon.svg"} alt="" loading="lazy" />
                <div>
                  <strong>{t.title}</strong>
                  <span>
                    {audioOnly
                      ? t.artist.replace(/ - Topic$/i, "")
                      : t.artist +
                        (t.artTrack
                          ? " \u00b7 YouTube Music"
                          : " \u00b7 YouTube")}
                  </span>
                  {region && t.publishedAt && (
                    <small>
                      {t.region &&
                        (names?.of(t.region) || t.region) + " \u00b7 "}
                      {day.format(new Date(t.publishedAt))}
                    </small>
                  )}
                </div>
                {searchList && t.duration > 0 && (
                  <time>
                    {Math.floor(t.duration / 60)}:
                    {String(t.duration % 60).padStart(2, "0")}
                  </time>
                )}
                <Play fill="currentColor" aria-hidden="true" />
              </button>
              {downloadButton?.(t,true)}
              {favorite(t, true)}
            </div>
          ))}
        </div>
      )}
      {expanded && items.length > limit && (
        <button className="more-streams" onClick={() => setLimit(limit + 30)}>
          Show more songs
        </button>
      )}
      {more && items.length <= limit && (
        <button
          className="more-streams"
          disabled={busy}
          onClick={() => {
            setLimit(limit + 50);
            more();
          }}
        >
          {busy
            ? "Loading…"
            : error
              ? "Retry loading songs"
              : "Load more songs"}
        </button>
      )}
    </section>
  );
}
