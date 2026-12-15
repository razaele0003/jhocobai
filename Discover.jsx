import Cover from "./Cover.jsx";
import React, {
  useEffect,
  useRef,
  useState,
  useMemo,
  useImperativeHandle,
} from "react";
import { Search, X, Plus, ArrowRight, Clock3 } from "lucide-react";
import { catalog, downloadUrl } from "./catalog.js";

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
  downloadsOnly,
  offlineMode,
  searchRef,
  lists,
  downloads,
  localCatalog,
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
  // Keep keystrokes local so the player and full track list don't rerender.
  const [query, setQuery] = useState("");
  const input = useRef();
  const form = useRef();
  useImperativeHandle(
    searchRef,
    () => ({
      reset(focus) {
        setQuery("");
        highlight(-1);
        show(focus);
        if (focus) input.current.focus();
        else input.current.blur();
      },
    }),
    [],
  );
  const q = query.trim().toLowerCase();
  const matches = (s) => s.toLowerCase().includes(q);
  const [cache, setCache] = useState(() => new Map());
  const lastRequest = useRef(-Infinity);
  const library = useMemo(
    () => [
      ...tracks,
      ...recent,
      ...likes,
      ...downloads,
      ...lists.flatMap((list) => list.songs),
      ...localCatalog,
    ],
    [recent, likes, tracks, downloads, lists, localCatalog],
  );
  useEffect(() => {
    if (offlineMode || !open || q.length < 2 || /^https?:/.test(q)) return;
    const entry = cache.get(q);
    if (entry && Date.now() - entry.time < 180000) return;
    const controller = new AbortController();
    async function fetchMatches() {
      lastRequest.current = performance.now();
      try {
        const items = await catalog(
          q,
          "All",
          controller.signal,
          8,
          downloadsOnly,
        );
        if (controller.signal.aborted) return;
        setCache((old) => {
          const next = new Map(old);
          next.delete(q);
          next.set(q, { items, time: Date.now() });
          if (next.size > 32) next.delete(next.keys().next().value);
          return next;
        });
      } catch {
        // The dropdown already contains local suggestions. Submit retries a full search.
      }
    }
    // Send the first request immediately. Coalesce bursts without delaying local results.
    const delay = 85 - (performance.now() - lastRequest.current);
    let timer;
    if (delay <= 0) fetchMatches();
    else timer = setTimeout(fetchMatches, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, q, cache]);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!form.current.contains(e.target)) show(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const songs = useMemo(() => {
    if (!open) return [];
    const exact = cache.get(q)?.items || [];
    const prior = q
      ? [...cache.values()].reverse().flatMap((entry) => entry.items)
      : [];
    const found = new Map();
    for (const t of offlineMode
      ? downloads
      : [...exact, ...library, ...prior]) {
      if (
        !t ||
        (downloadsOnly &&
          !downloadUrl(t) &&
          !downloads.some((d) => d.id === t.id)) ||
        found.has(t.id)
      )
        continue;
      if (
        !q ||
        exact.includes(t) ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q)
      ) {
        found.set(t.id, t);
        if (found.size === 4) break;
      }
    }
    return [...found.values()];
  }, [open, q, cache, library]);
  const choices = unique([
    ...(offlineMode ? [] : history),
    ...(offlineMode ? [] : ideas),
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
    else {
      const selected = choices[i] ?? query.trim();
      setQuery(selected);
      onSearch(selected);
    }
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
  const visible = open && !/^https?:/.test(q);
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
        placeholder={"Search songs and artists"}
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
                <Cover track={t} />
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
        </div>
      )}
    </form>
  );
}
