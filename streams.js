import { useEffect, useState, useRef } from "react";

const origin = import.meta.env?.VITE_API_ORIGIN || "";
const valid = (item) =>
  /^[\w-]{11}$/.test(item?.id || "") && item.title && item.artist;
export function combineStreams(...lists) {
  const byId = new Map();
  for (const list of lists)
    for (const item of list) {
      if (
        valid(item) &&
        !byId.has(item.id) &&
        !/\b(teaser|preview|snippet|trailer)\b/i.test(item.title) &&
        (!item.duration || item.duration > 30)
      )
        byId.set(item.id, item);
    }
  return [...byId.values()];
}

// Long mixes, interviews and short promos still belong in Videos.
export function musicStreams(items) {
  return items.filter(
    (t) =>
      (!t.duration || (t.duration >= 60 && t.duration <= 900)) &&
      !/\b(teaser|trailer|interview|reaction|behind the scenes|making of|shorts|challenge|podcast|prank|vlog|tutorial|full album|dance practice|album sampler|compilation)\b/i.test(
        t.title,
      ),
  );
}

async function request(path, params, signal) {
  const response = await fetch(
    origin + "/api/" + path + "?" + new URLSearchParams(params),
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12500)]),
    },
  );
  if (!response.ok) throw Error("Catalog unavailable");
  const result = await response.json();
  const data = Array.isArray(result) ? { items: result } : result;
  if (!Array.isArray(data?.items)) throw Error("Invalid response");
  return { ...data, items: combineStreams(data.items) };
}
const empty = { items: [], artistItems: [], state: "", more: "" };
export function useStreamSearch(
  query,
  refresh,
  retry,
  device,
  region = "WORLD",
) {
  const [data, setData] = useState(empty);
  const market = /^[A-Z]{2}$/.test(region) ? region : "US";
  const generation = useRef();
  useEffect(() => {
    if (!query) {
      setData(empty);
      return;
    }
    const controller = new AbortController();
    generation.current = controller;
    const update = (fn) => {
      if (!controller.signal.aborted) setData(fn);
    };
    const oldData = (old) =>
      old.query === query && old.market === market ? old : empty;
    update((old) => ({
      ...oldData(old),
      query,
      market,
      state: "loading",
      more: "",
    }));
    async function load() {
      let result;
      try {
        result = await request(
          "youtube",
          { q: query, catalog: "1", region: market },
          controller.signal,
        );
      } catch {
        /* Try the native source if the catalog is down. */
      }
      if (!result?.items?.length && device && !controller.signal.aborted) {
        try {
          const local = await device.searchAudio({ query, provider: "yt" });
          if (local?.items?.length) result = local;
        } catch {}
      }
      if (controller.signal.aborted) return;
      if (!result) {
        update((old) => ({ ...old, state: "unavailable" }));
        return;
      }
      update((old) => ({
        ...old,
        items: combineStreams(result.items, old.items),
        artist: result.artist,
        next: result.next,
        state: result.items.length ? "ready" : "empty",
        loadingArtist: !!result.artist,
      }));
      if (!result.artist) return;
      try {
        const channel = await request(
          "youtube",
          { channel: result.artist.id, catalog: "1" },
          controller.signal,
        );
        update((old) => ({
          ...old,
          artistItems: combineStreams(channel.items, old.artistItems),
          artistNext: channel.next,
          loadingArtist: false,
        }));
      } catch {
        update((old) => ({ ...old, loadingArtist: false }));
      }
    }
    load();
    return () => controller.abort();
  }, [query, refresh, retry, device, market]);
  async function more(artist = false) {
    const current = generation.current;
    const page = artist ? data.artistNext : data.next;
    if (!page || !current || current.signal.aborted || data.more === "loading")
      return;
    setData((old) => ({ ...old, more: "loading" }));
    try {
      const result = await request(
        "youtube",
        {
          catalog: "1",
          page,
          ...(artist
            ? { channel: data.artist.id }
            : { q: query, region: market }),
        },
        current.signal,
      );
      if (current.signal.aborted) return;
      const field = artist ? "artistItems" : "items";
      setData((old) => ({
        ...old,
        [field]: combineStreams(old[field], result.items),
        [artist ? "artistNext" : "next"]:
          result.next === page ? null : result.next,
        more: "",
      }));
    } catch {
      if (!current.signal.aborted)
        setData((old) => ({ ...old, more: "error" }));
    }
  }
  return [data.query === query ? data : empty, more];
}

export function rankStreams(items, latest) {
  if (!items) return null;
  // Interleave charts by position, or use upload time across every market.
  const ranked = [...items].sort(
    (a, b) =>
      (latest ? (b.publishedAt || "").localeCompare(a.publishedAt || "") : 0) ||
      (a.rank || 0) - (b.rank || 0),
  );
  return combineStreams(ranked);
}

const cache = new Map();
const initialMarkets = "US BR KR IN PH MX JP GB NG ZA DE FR AU ID".split(" ");
export function useRegionalMusic(region, refresh) {
  const [feed, setFeed] = useState({});
  const [regions, setRegions] = useState(initialMarkets);
  useEffect(() => {
    if (!region) return;
    const cached = cache.get(region);
    if (cached) {
      setFeed(cached);
      if (Date.now() - cached.time < 900000) return;
    }
    const controller = new AbortController();
    const params = { region, catalog: "1" };
    async function load() {
      const parts = [];
      const get = async (group) => {
        const result = await request(
          "charts",
          group ? { ...params, group } : params,
          controller.signal,
        );
        parts[group] = musicStreams(result.items);
        return result;
      };
      const publish = (done) => {
        if (controller.signal.aborted) return;
        const items = parts.flat();
        if (!items.length && cached?.items.length) return;
        const data = { region, items, time: Date.now() };
        if (done && items.length) {
          cache.set(region, data);
          if (cache.size > 10) cache.delete(cache.keys().next().value);
        }
        setFeed(data);
      };
      const first = await get(0);
      if (controller.signal.aborted) return;
      if (first.regions?.length) setRegions(first.regions);
      const count = Math.min(first.groups || 1, 20);
      if (!cached && parts[0].length && count > 1) publish(false);
      let next = 1;
      async function worker() {
        while (next < count && !controller.signal.aborted) {
          await get(next++).catch(() => {
            /* Keep other regions playable. */
          });
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      publish(true);
    }
    load().catch(() => {
      if (!controller.signal.aborted && !cached) setFeed({ region, items: [] });
    });
    return () => controller.abort();
  }, [region, refresh]);
  return {
    items: feed.region === region ? feed.items : null,
    regions,
    recent: feed.items,
  };
}
