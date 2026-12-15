import React, { useEffect, useRef, useState } from "react";
import { Search, X, Plus, ArrowRight, Clock3 } from "lucide-react";
import { catalog } from "./catalog.js";

const ideas = [
  "OPM",
  "Chill",
  "Lo-fi",
  "R&B",
  "Parokya Ni Edgar",
  "Pangarap Lang Kita",
  "Panata",
  "Pahintulot",
  "BINI",
  "Ben&Ben",
  "IV of Spades",
  "Sunkissed Lola",
  "Pop",
  "Jazz",
  "House",
  "Rock",
  "Electronic",
];
const unique = (values) => [...new Set(values.filter(Boolean))];

export default function Discover({
  input,
  query,
  setQuery,
  yt,
  history,
  tracks,
  recent,
  likes,
  onSearch,
  onPlay,
  onAdd,
}) {
  const [open, show] = useState(false);
  const [index, highlight] = useState(-1);
  const [results, setResults] = useState(null);
  const form = useRef();
  const q = query.trim().toLowerCase();
  const matches = (s) => s.toLowerCase().includes(q);
  useEffect(() => {
    if (!open || yt || q.length < 2 || /^https?:/.test(q)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const items = await catalog(q, "All", controller.signal);
        if (!controller.signal.aborted) setResults({ q, items });
      } catch {
        if (!controller.signal.aborted) setResults({ q, items: [] });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, open, yt]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!form.current.contains(e.target)) show(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const remote = results?.q === q ? results.items : [];
  const pool = yt ? [] : [...remote, ...recent, ...likes, ...tracks];
  const songs = [
    ...new Map(
      pool
        .filter(
          (t) =>
            t && (remote.includes(t) || matches(t.title) || matches(t.artist)),
        )
        .map((t) => [t.id, t]),
    ).values(),
  ].slice(0, 4);
  const choices = unique([
    ...history,
    ...ideas,
    ...songs.flatMap((t) => [t.artist, t.title]),
  ])
    .filter(matches)
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(q)) -
        Number(a.toLowerCase().startsWith(q)),
    )
    .slice(0, 4);
  if (q && !choices.length && !/^https?:/.test(q)) choices.push(query.trim());
  const total = choices.length + songs.length;
  const close = () => {
    show(false);
    highlight(-1);
    input.current.blur();
  };
  function choose(i) {
    close();
    if (i >= choices.length && i < total) onPlay(i - choices.length, songs);
    else onSearch(choices[i] ?? query.trim());
  }
  function keys(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(e.key) || !total) return;
    e.preventDefault();
    show(true);
    const next =
      e.key === "ArrowDown"
        ? (index + 1) % total
        : index <= 0
          ? total - 1
          : index - 1;
    highlight(next);
    requestAnimationFrame(() =>
      document
        .getElementById("pick-" + next)
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  function option(i) {
    return {
      id: "pick-" + i,
      type: "button",
      role: "option",
      "aria-selected": i === index,
      tabIndex: -1,
      onClick: () => choose(i),
    };
  }
  const visible = open && !(yt && /^https?:/.test(q));
  return (
    <form
      ref={form}
      className="discover"
      onSubmit={(e) => {
        e.preventDefault();
        choose(visible ? index : -1);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false);
      }}
    >
      <Search />
      <input
        ref={input}
        aria-label="Search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls="suggestions"
        aria-activedescendant={
          visible && index >= 0 ? "pick-" + index : undefined
        }
        autoComplete="off"
        placeholder={
          yt ? "YouTube title or video link" : "Search songs and artists"
        }
        value={query}
        onFocus={() => {
          show(true);
          highlight(-1);
        }}
        onClick={() => show(true)}
        onKeyDown={keys}
        onChange={(e) => {
          setQuery(e.target.value);
          show(true);
          highlight(-1);
        }}
      />
      {query && (
        <button
          type="button"
          title="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setQuery("");
            highlight(-1);
            input.current.focus();
            show(true);
          }}
        >
          <X />
        </button>
      )}
      <button title="Search">
        <ArrowRight />
      </button>
      {visible && (
        <div
          id="suggestions"
          className="suggestions"
          role="listbox"
          aria-label="Search suggestions"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="hint">
            {q ? "Suggestions" : "Recommended"}
            <small>↑ ↓ Navigate　 Enter to select</small>
          </div>
          {choices.map((name, i) => (
            <button key={name} {...option(i)}>
              {history.includes(name) ? <Clock3 /> : <Search />}
              <strong>
                {q && name.toLowerCase().startsWith(q) ? (
                  <>
                    <mark>{name.slice(0, q.length)}</mark>
                    {name.slice(q.length)}
                  </>
                ) : (
                  name
                )}
              </strong>
            </button>
          ))}
          {songs.map((t, i) => (
            <div className="pick" key={t.id}>
              <button {...option(i + choices.length)}>
                <img
                  alt=""
                  src={t.image || "/icon.svg"}
                  onError={(e) => (e.currentTarget.src = "/icon.svg")}
                />
                <div>
                  <strong>{t.title}</strong>
                  <span>Song · {t.artist}</span>
                </div>
              </button>
              <button
                type="button"
                title="Add to playlist"
                onClick={() => {
                  close();
                  onAdd(t);
                }}
              >
                <Plus />
              </button>
            </div>
          ))}
          {!yt && q.length >= 2 && results?.q !== q && !/^https?:/.test(q) && (
            <div className="hint">Finding songs…</div>
          )}
        </div>
      )}
    </form>
  );
}
