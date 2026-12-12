"use client";

import { useState } from "react";

const VIDEO_ID = "zBKbccDBDZA";

// Click-to-load: nothing from YouTube is fetched except the poster until the viewer presses play.
export function DemoVideo() {
  const [playing, setPlaying] = useState(false);
  return (
    <section className="demo-video panel" aria-label="Demo video">
      <div className="demo-video-copy">
        <div className="eyebrow">Walkthrough video</div>
        <p>Watch Slipmark audit this wallet, open a receipt, and verify a seal. The full report is below.</p>
      </div>
      <div className="demo-video-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&modestbranding=1`}
            title="Slipmark demo walkthrough"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="demo-video-poster" onClick={() => setPlaying(true)} aria-label="Play the Slipmark demo video">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`} alt="" loading="lazy" />
            <span className="demo-video-play" aria-hidden>
              <svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
