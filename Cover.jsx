import React, { useState, useEffect, useRef } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { artworkSources, primary } from "./catalog.js";

export const music = registerPlugin("JhocoMusic");
const native = Capacitor.getPlatform() === "android";
const pending = new Map();
const resolved = new Map();

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.src = "";
      reject(new Error("Cover timed out"));
    }, 4500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(src);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Missing cover"));
    };
    img.src = src;
  });
}

async function resolveCover(track) {
  const tried = new Set();
  async function attempt(urls) {
    for (const url of urls) {
      if (!url || tried.has(url) || url === "/dusk.webp" || url === "/icon.svg")
        continue;
      tried.add(url);
      try {
        return await loadImage(url);
      } catch {}
    }
  }
  if (native && Capacitor.isPluginAvailable("JhocoMusic")) {
    try {
      const result = await music.cover({ song: track });
      if (result.uri)
        return await loadImage(Capacitor.convertFileSrc(result.uri));
    } catch {}
  }
  const cover = await attempt([track.image, ...(track.artworkBackups || [])]);
  if (cover) return cover;
  // Older saved tracks only have a single host. Look up the same track ID.
  if (!native && /^[a-zA-Z0-9_-]+$/.test(track.id)) {
    const response = await fetch(primary + track.id + "?app_name=Jhocobai", {
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const { data } = await response.json();
      if (data?.id === track.id) return attempt(artworkSources(data.artwork));
    }
  }
}

function sourceKey(t) {
  // The same content ID may be served from a different host on each request.
  return t.id + "|" + (t.image?.split("/content/").pop() || "");
}
function fetchCover(t, key) {
  if (pending.has(key)) return pending.get(key);
  const task = resolveCover(t)
    .then((src) => {
      if (src) {
        resolved.set(key, src);
        if (resolved.size > 240) resolved.delete(resolved.keys().next().value);
      }
      return src;
    })
    .catch(() => null)
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
function Picture({ track, cacheKey }) {
  const [url, setUrl] = useState(() => resolved.get(cacheKey));
  const element = useRef(null);
  const failures = useRef(0);
  useEffect(() => {
    let active = true;
    if (url) return;
    function update() {
      if (!active) return;
      fetchCover(track, cacheKey).then((src) => {
        if (active && src) setUrl(src);
      });
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          if (failures.current < 2) update();
        }
      },
      { root: element.current.closest("main"), rootMargin: "300px" },
    );
    observer.observe(element.current);
    window.addEventListener("online", update);
    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener("online", update);
    };
  }, [cacheKey, url]);
  return (
    <img
      ref={element}
      alt=""
      decoding="async"
      src={url || "/record.svg"}
      onError={() => {
        if (url) {
          failures.current++;
          resolved.delete(cacheKey);
          setUrl(null);
        }
      }}
    />
  );
}

export default function Cover({ track }) {
  if (!track) return <img alt="" src="/icon.svg" />;
  const key = sourceKey(track);
  return <Picture key={key} cacheKey={key} track={track} />;
}
