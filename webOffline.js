import { downloadUrl } from "./catalog.js";

let db;
function store(mode, action) {
  db ||= new Promise((resolve, reject) => {
    const req = indexedDB.open("jhocobai-offline", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("tracks");
      req.result.createObjectStore("audio");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db.then(
    (database) =>
      new Promise((resolve, reject) => {
        const tx = database.transaction(["tracks", "audio"], mode);
        tx.onabort = () => reject(tx.error);
        const result = action(
          tx.objectStore("tracks"),
          tx.objectStore("audio"),
        );
        tx.oncomplete = () => resolve(result?.result);
      }),
  );
}
export const listOffline = () =>
  store("readonly", (tracks) => tracks.getAll()).then((items) =>
    items.sort((a, b) => b.savedAt - a.savedAt),
  );
export const readOffline = (id) =>
  store("readonly", (_, audio) => audio.get(id));
export const deleteOffline = (id) =>
  store("readwrite", (tracks, audio) => {
    tracks.delete(id);
    audio.delete(id);
  });
export async function saveOffline(track, blob) {
  const url = URL.createObjectURL(blob);
  const media = new Audio();
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Unreadable audio")), 15000);
      media.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      media.onerror = () => {
        clearTimeout(timer);
        reject(Error("Unreadable audio"));
      };
      media.src = url;
    });
    if (!Number.isFinite(media.duration) || media.duration <= 0)
      throw Error("Unreadable audio");
    const saved = {
      ...track,
      duration: Math.round(media.duration),
      savedAt: Date.now(),
    };
    if (track.image?.startsWith("https://")) {
      try {
        const r = await fetch(track.image, {
          signal: AbortSignal.timeout(3000),
        });
        const img = await r.blob();
        if (
          r.ok &&
          /^image\/(webp|jpeg|png)$/.test(img.type) &&
          img.size < 350000
        ) {
          saved.image = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(img);
          });
        }
      } catch {}
    }
    await store("readwrite", (tracks, audio) => {
      tracks.put(saved, saved.id);
      audio.put(blob, saved.id);
    });
    return saved;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function fetchDownload(track, video, progress) {
  const url = video ? "/api/offline" : downloadUrl(track);
  if (!url) throw Error("No download");
  const r = await fetch(url, {
    ...(video
      ? { method: "POST", body: track.id, headers: { "X-Jhocobai": "offline" } }
      : {}),
    signal: AbortSignal.timeout(120000),
  });
  if (r.status === 413) throw new RangeError();
  if (!r.ok) throw Error("Unavailable");
  const blob = await r.blob();
  if (!blob.size || blob.size > 64 * 1024 * 1024) throw new RangeError();
  if (!video) return saveOffline(track, blob);
  if (blob.size !== Number(r.headers.get("X-Audio-Length")))
    throw Error("Incomplete audio");
  const { convert } = await import("./mp3.js");
  const mp3 = await convert(blob, progress);
  return saveOffline(
    {
      id: "offline:" + track.id,
      title: track.title,
      artist: track.artist,
      image: track.image,
    },
    mp3,
  );
}
