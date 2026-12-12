import { DrillsView } from "@/components/DrillsView";
import { DRILLS } from "@/lib/drills";

export const metadata = { title: "Failure drills — Slipmark" };

export default function DrillsPage() {
  const list = DRILLS.map(({ id, title, fault, expected }) => ({ id, title, fault, expected }));
  return (
    <div className="wrap">
      <section className="section-head" style={{ paddingTop: 56 }}>
        <div>
          <div className="eyebrow">Failure drills</div>
          <h1 className="display" style={{ fontSize: "clamp(38px,5vw,60px)", lineHeight: 1.02, margin: "10px 0 0" }}>
            Break it on purpose.
          </h1>
        </div>
        <p>
          Each drill re-runs the real pipeline on the recorded demo wallet with one upstream deliberately broken, then checks the behaviour Slipmark
          promises. They run offline in a few seconds and need no API key. The same drills run in the test suite.
        </p>
      </section>
      <DrillsView drills={list} />
    </div>
  );
}
