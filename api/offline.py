"""Stream one public, unprotected audio source for on-device MP3 conversion."""
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
import re

from yt_dlp import YoutubeDL

LIMIT = 32 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.headers.get("X-Jhocobai") != "offline" or self.headers.get("Content-Length") != "11":
            return self.send_error(400)
        video = self.rfile.read(11).decode("ascii", "replace")
        if not re.fullmatch(r"[\w-]{11}", video, re.ASCII):
            return self.send_error(400)
        started = False
        try:
            with YoutubeDL({
                "format": "bestaudio[protocol=https][ext=m4a]/bestaudio[protocol=https]",
                "quiet": True, "no_warnings": True, "noplaylist": True,
                "socket_timeout": 8, "retries": 0, "extractor_retries": 0,
                "cachedir": False, "js_runtimes": {}, "remote_components": set(),
            }) as client:
                info = client.extract_info("https://www.youtube.com/watch?v=" + video, download=False)
            url = info["url"]
            uri = urlsplit(url)
            if (info.get("id") != video or info.get("has_drm") or info.get("is_live")
                    or info.get("vcodec") != "none" or info.get("acodec") in (None, "none")
                    or uri.scheme != "https" or uri.port not in (None,443) or uri.username is not None
                    or not (uri.hostname or "").endswith(".googlevideo.com")):
                return self.send_error(403)
            if not 0 < (info.get("duration") or 0) <= 1200:
                return self.send_error(413)
            opener = build_opener(NoRedirect)
            offset = 0
            size = LIMIT
            while offset < size:
                end = min(offset + 2097152, size) - 1
                req = Request(url, headers={"Range": f"bytes={offset}-{end}"})
                with opener.open(req, timeout=12) as response:
                    mime = response.headers.get_content_type()
                    content_range = response.headers.get("Content-Range", "")
                    total = int(content_range.split("/")[-1])
                    if total > LIMIT:
                        return self.send_error(413)
                    if not started:
                        size = total
                    end = min(end, size - 1)
                    if (response.status != 206 or mime not in ("audio/mp4", "audio/webm")
                            or content_range != f"bytes {offset}-{end}/{size}"):
                        raise ValueError("Invalid response")
                    if not started:
                        self.send_response(200)
                        self.send_header("Content-Type", mime)
                        self.send_header("Cache-Control","private, no-store")
                        self.send_header("X-Audio-Length", str(size))
                        self.end_headers()
                        started = True
                    while chunk := response.read(65536):
                        self.wfile.write(chunk)
                        offset += len(chunk)
                    if offset != end+1:
                        raise ValueError("Incomplete response")
        except Exception:
            if not started:
                self.send_error(502)
