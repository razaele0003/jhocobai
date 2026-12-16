import React, { useEffect, useRef } from "react";

let api;
function youtubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!api)
    api = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      script.onerror = () => {
        api = null;
        reject(Error("YouTube controls unavailable"));
      };
      document.head.appendChild(script);
    });
  return api;
}

// Render the iframe immediately so the provider's own controls work even
// if the optional control API is blocked.
export default function VideoPlayer({
  video,
  upcoming,
  controller,
  onState,
  onError,
}) {
  const frame = useRef(null);
  const events = useRef({});
  events.current = { onState, onError };
  useEffect(() => {
    let active = true,
      player;
    const sync = ({ target, data }) => {
      if (!active) return;
      const id = target.getVideoData()?.video_id || video;
      events.current.onState({
        id,
        playing: data === 1 || data === 3,
        ready: true,
      });
    };
    youtubeApi()
      .then((YT) => {
        if (!active) return;
        player = new YT.Player(frame.current, {
          events: {
            onReady: (e) => {
              if (!active) return;
              controller.current = e.target;
              sync({ target: e.target, data: e.target.getPlayerState() });
            },
            onStateChange: sync,
            onError: (e) => {
              if (active) events.current.onError(e.data);
            },
          },
        });
      })
      .catch(() => {
        /* The visible iframe remains usable on its own. */
      });
    return () => {
      active = false;
      controller.current = null;
      player?.destroy();
    };
  }, [video, controller]);
  const params = new URLSearchParams({
    autoplay: "1",
    playsinline: "1",
    enablejsapi: "1",
    origin: location.origin,
  });
  // With a playlist, YouTube starts at its first ID even when the URL names a video.
  if (upcoming.length) params.set("playlist", [video, ...upcoming].join(","));
  return (
    <div className="video-frame">
      <iframe
        ref={frame}
        title="YouTube"
        src={"https://www.youtube.com/embed/" + video + "?" + params}
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen
      />
    </div>
  );
}
