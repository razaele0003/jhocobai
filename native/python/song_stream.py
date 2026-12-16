"""Resolve an audio URL on the playback device. No downloads, cookies or accounts."""
import json
import re
from urllib.parse import urlsplit

from yt_dlp import YoutubeDL


def options():
    return {
        "quiet": True, "no_warnings": True, "noplaylist": True,
        "skip_download": True, "cachedir": False,
        "socket_timeout": 7, "extractor_retries": 0, "retries": 0,
        "js_runtimes": {}, "remote_components": set(),
    }


def soundcloud_host(host):
    return host.endswith((".soundcloud.cloud", ".sndcdn.com", ".soundcloud.com"))


def resolve(track_id):
    if re.fullmatch(r"yt:[A-Za-z0-9_-]{11}", track_id):
        source = "https://www.youtube.com/watch?v="
        fmt = "bestaudio[protocol=https][ext=m4a]/bestaudio[protocol=https]"
    elif re.fullmatch(r"sc:[0-9]{1,15}", track_id):
        source = "https://api.soundcloud.com/tracks/soundcloud%3Atracks%3A"
        fmt = "bestaudio[protocol^=m3u8]"
    else:
        raise ValueError("Invalid track")
    with YoutubeDL({**options(), "format": fmt}) as player:
        song = player.extract_info(source + track_id[3:], download=False)
    url = song.get("url", "")
    uri = urlsplit(url)
    host = uri.hostname or ""
    if (song.get("id") != track_id[3:] or song.get("has_drm") or
            song.get("vcodec") != "none" or song.get("acodec") in (None, "none") or
            uri.scheme != "https" or uri.port not in (443, None) or uri.username is not None):
        raise ValueError("No audio stream")
    if track_id.startswith("sc:"):
        if not soundcloud_host(host) or (song.get("duration") or 0) <= 30:
            raise ValueError("Preview or unavailable")
    elif not host.endswith(".googlevideo.com"):
        raise ValueError("Invalid audio host")
    return url


def search(query, provider):
    query = query.strip()[:100]
    if not query or provider not in ("sc", "yt"):
        return "[]"
    prefix = "scsearch15:" if provider == "sc" else "ytsearch25:"
    with YoutubeDL({**options(), "extract_flat": "in_playlist", "noplaylist": False}) as player:
        entries = player.extract_info(prefix + query, download=False)["entries"]
    tracks = []
    for item in entries:
        if not item or not item.get("title") or item.get("is_live"):
            continue
        duration = round(item.get("duration") or 0)
        if duration <= 30 or re.search(r"\b(preview|teaser|trailer|snippet)\b", item["title"], re.I):
            continue
        song_id = str(item.get("id", ""))
        if provider == "sc":
            if not re.fullmatch(r"[0-9]{1,15}", song_id):
                continue
            song_id = "sc:" + song_id
        elif not re.fullmatch(r"[A-Za-z0-9_-]{11}", song_id):
            continue
        images = [t["url"] for t in item.get("thumbnails") or []
                  if (t.get("url") or "").startswith("https://")]
        tracks.append(dict(id=song_id, title=item["title"], duration=duration,
                           artist=item.get("uploader") or item.get("channel") or "Unknown artist",
                           image=images[-1] if images else None))
    return json.dumps(tracks, ensure_ascii=False)
