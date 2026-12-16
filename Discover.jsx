import Cover from "./Cover.jsx";
import React, {
  useEffect,
  useRef,
  useState,
  useMemo,
  useImperativeHandle,
} from "react";
import { Search, X, Plus, ArrowRight, Clock3 } from "lucide-react";

const ideas = [
  "OPM",
  "BINI",
  "Ben&Ben",
  "Parokya Ni Edgar",
  "SHEAN",
  "Maroon 5",
  "Taylor Swift",
  "Bruno Mars",
  "The Weeknd",
  "K-Pop",
  "Pop",
  "Hip-Hop",
  "R&B",
  "Rock",
  "Lo-fi",
];
const unique = (values) => [...new Set(values.filter(Boolean))];

export default function Discover({
  offlineMode,
  searchRef,
  lists,
  downloads,
  history,
  recent,
  likes,
  onSearch,
  onPlay,
  onAdd,
}) {
  const [open, show] = useState(false);
  const [index, highlight] = useState(-1);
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
  const [remoteSuggestions, setRemoteSuggestions] = useState([]);

  useEffect(() => {
    if (!open || offlineMode || q.length < 2 || /^https?:/.test(q)) {
      setRemoteSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          (import.meta.env.VITE_API_ORIGIN || "") +
            "/api/youtube?" +
            new URLSearchParams({ suggest: q }),
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(3500),
            ]),
          },
        );
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && Array.isArray(data))
          setRemoteSuggestions(data);
      } catch {
        /* Local suggestions remain available. */
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, open, offlineMode]);

  const library = useMemo(
    () => [
      ...recent,
      ...likes,
      ...downloads,
      ...lists.flatMap((list) => list.songs),
    ],
    [recent, likes, downloads, lists],
  );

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
    const pool = offlineMode ? downloads : library;
    const found = new Map();
    for (const t of pool) {
      if (!t || found.has(t.id)) continue;
      if (
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q)
      ) {
        found.set(t.id, t);
        if (found.size === 4) break;
      }
    }
    return [...found.values()];
  }, [open, q, library, offlineMode, downloads]);

  const choices = unique([
    ...(offlineMode ? [] : remoteSuggestions),
    ...(offlineMode ? [] : history),
    ...(offlineMode ? [] : ideas),
  ])
    .filter(matches)
    .sort(
      (a, b) =>
        Number(b.toLowerCase().startsWith(q)) -
        Number(a.toLowerCase().startsWith(q)),
    )
    .slice(0, 5);

  if (q && !choices.length && !/^https?:/.test(q)) choices.push(query.trim());
  const total = choices.length + songs.length;

  const close = () => {
    show(false);
    highlight(-1);
    input.current.blur();
  };

  function choose(i) {
    close();
    if (i >= choices.length && i < total)
      onPlay(i - choices.length, songs, query.trim());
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
        placeholder="Search any song or artist"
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
            {q ? "Suggestions" : "Trending searches"}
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
                  <span>{t.artist}</span>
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
