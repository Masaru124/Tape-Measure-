// Driver for agent-browser playing: execute in the test page, drive via __tms.
// This script is executed INSIDE the page (via eval) - keep it self-contained.
(() => {
  const t = window.__tms;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = [];
  const snap = (label) => { const s = t.snapshot(); log.push({ label, phase: s.phase, state: s.gameState, dist: +s.distance.toFixed(1), len: +s.length.toFixed(3), latchable: s.latchable, hooks: s.hooks, nuts: s.nuts, combo: s.combo }); return s; };
  (async () => {
    snap("boot");
    t.start(); // title -> run + press
    let hops = 0;
    const maxMs = 45000;
    const start = performance.now();
    while (performance.now() - start < maxMs) {
      await wait(50);
      const s = t.snapshot();
      if (s.gameState !== "run" || s.phase === "dead") break;
      if (s.phase === "idle") { t.press(); }
      if (s.phase === "extending" && s.latchable) { t.release(); hops++; }
      if (hops && hops % 3 === 0) { /* continue */ }
      if (s.distance > 60 && hops > 10) break;
    }
    snap("after-play");
    log.push({ hops, elapsedMs: Math.round(performance.now() - start) });
    window.__playlog = log;
  })();
  return "playing";
})()
