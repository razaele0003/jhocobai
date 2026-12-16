import React, { useEffect, useRef, useState } from "react";

const WALK_IN_MS = 1100;
const DANCE_MS = 9000;
const WALK_OUT_MS = 950;

export default function BrazilDance() {
  const [phase, setPhase] = useState("idle");
  const [runId, setRunId] = useState(0);
  const timers = useRef([]);

  function clearTimers() {
    for (const id of timers.current) clearTimeout(id);
    timers.current = [];
  }

  function preload() {
    for (const src of ["/brazil-dance-pose.webp", "/brazil-dance.webp"]) {
      const img = new Image();
      img.src = src;
    }
  }

  function startDance() {
    if (phase !== "idle") return;
    clearTimers();
    preload();
    const nextRun = runId + 1;
    setRunId(nextRun);
    setPhase("entering");
    timers.current.push(
      setTimeout(() => {
        setPhase("dancing");
        timers.current.push(
          setTimeout(() => {
            setPhase("exiting");
            timers.current.push(
              setTimeout(() => setPhase("idle"), WALK_OUT_MS),
            );
          }, DANCE_MS),
        );
      }, WALK_IN_MS),
    );
  }

  function leaveEarly() {
    if (phase === "idle" || phase === "exiting") return;
    clearTimers();
    setPhase("exiting");
    timers.current.push(setTimeout(() => setPhase("idle"), WALK_OUT_MS));
  }

  useEffect(() => {
    if (phase === "idle") return;
    const onKey = (e) => {
      if (e.key === "Escape") leaveEarly();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  useEffect(() => clearTimers, []);

  return (
    <>
      <button
        type="button"
        className={`brazil-trigger${phase !== "idle" ? " away" : ""}`}
        aria-label="Play Brazil dance"
        title="Brazil dance"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={startDance}
      >
        <img src="/brazil-dance-btn.webp" alt="" draggable="false" />
        <span>Dance</span>
      </button>

      {phase !== "idle" && (
        <div
          className={`brazil-stage ${phase}`}
          role="region"
          aria-label="Brazil dance performance"
        >
          <div className="brazil-actor">
            <div className="brazil-aura" aria-hidden="true" />
            <div className="brazil-shadow" aria-hidden="true" />
            <button
              type="button"
              className="brazil-gait"
              title="Tap to send dancer back"
              aria-label="Send dancer back to the side"
              onClick={leaveEarly}
            >
              <img
                className="brazil-figure"
                src={
                  phase === "dancing"
                    ? `/brazil-dance.webp?run=${runId}`
                    : "/brazil-dance-pose.webp"
                }
                alt="Brazil dance trend performer"
                draggable="false"
              />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
