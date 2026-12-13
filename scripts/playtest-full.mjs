// Full play driver (run inside page) - fixes vs this run is a fresh run:
// uses length-solver release timing would need gen solver; instead uses
// latched edge: press in idle, watch extent, release at ~0.9 of first latchable.
(() => {
  const t = window.__tms;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = [];
  const snap = (label) => { const s = t.snapshot(); log.push({ label, phase: s.phase, state: s.gameState, dist: +s.distance.toFixed(1), hooks: s.hooks, nuts: s.nuts, combo: s.combo }); return s; };
  (async () => {
    snap("boot");
    t.start();
    let firstLatchAt = null;
    let hops = 0;
    const start = performance.now();
    const maxMs = 60000;
    while (performance.now() - start < maxMs) {
      await wait(40);
      const s = t.snapshot();
      if (s.gameState !== "run" || s.phase === "dead" || s.phase === "cleared") break;
      if (s.phase === "idle") { t.press(); firstLatchAt = null; continue; }
      if (s.phase === "extending" && s.latchable) {
        if (firstLatchAt === null) firstLatchAt = s.length;
        const past = s.length - firstLatchAt;
        if (past >= 0.25) { t.release(); hops++; snap("hop" + hops); }
      }
    }
    snap("end");
    const s = t.snapshot();
    log.push({ hops, elapsedMs: Math.round(performance.now() - start), death: s.death, missions: s.missions });
    window.__playlog = log;
  })();
  return "playing2";
})()
