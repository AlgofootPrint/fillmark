// Self-hosted walkthrough (public/slipmark-demo.mp4, faststart so it streams). preload="none" keeps the
// 21 MB file off the wire until the viewer presses play; only the poster loads with the page.
export function DemoVideo() {
  return (
    <section className="demo-video panel" aria-label="Demo video">
      <div className="demo-video-copy">
        <div className="eyebrow">Walkthrough video · 1:56</div>
        <p>One trader&apos;s swaps, where every dollar went, the app cost index, the failure drills, and a seal on Solana. The full report is below.</p>
      </div>
      <div className="demo-video-frame">
        <video controls preload="none" playsInline poster="/slipmark-demo-poster.jpg" aria-label="Slipmark demo walkthrough">
          <source src="/slipmark-demo.mp4" type="video/mp4" />
          <a href="/slipmark-demo.mp4">Download the demo video</a>
        </video>
      </div>
    </section>
  );
}
