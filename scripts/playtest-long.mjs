(() => {
  const t = window.__tms;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = [];
  const shots = [];
  (async () => {
    let hops = 0, firstLatchAt = null;
    const marks = [50, 120, 200];
    const start = performance.now();
    while (performance.now() - start < 70000) {
      await wait(35);
      const s = t.snapshot();
      if (s.gameState !== "run" || s.phase === "dead" || s.phase === "cleared") break;
      for (const m of marks) if (s.distance >= m) shots.push(m);
      if (s.phase === "idle") { t.press(); firstLatchAt = null; continue; }
      if (s.phase === "extending" && s.latchable) {
        if (firstLatchAt === null) firstLatchAt = s.length;
        if (s.length - firstLatchAt >= 0.12) { t.release(); hops++; }
      }
    }
    const s = t.snapshot();
    log.push({ hops, dist: +s.distance.toFixed(1), death: s.death, shots });
    window.__playlog2 = log;
  })();
  return "long";
})()
