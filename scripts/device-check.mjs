#!/usr/bin/env node
/** Measures the game in Chrome on the attached Android emulator over CDP. */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";

const ROOT = process.cwd();
function resolvePlaywright() {
  try {
    return createRequire(path.join(ROOT, "package.json"))("playwright");
  } catch {
    const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    return createRequire(path.join(globalRoot, "index.js"))("playwright");
  }
}
const { chromium } = resolvePlaywright();

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const context = browser.contexts()[0];
// Open a fresh tab: a background tab is throttled to a few frames a second.
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: "artifacts/device-title.png" });

const view = await page.evaluate(() => ({
  innerWidth: window.innerWidth,
  innerHeight: window.innerHeight,
  dpr: window.devicePixelRatio,
  pixelRatio: window.__tms.pixelRatio(),
  renderer: (() => {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
  })(),
}));

await page.evaluate(() => window.__tms.start());
await page.waitForTimeout(1200);
await page.screenshot({ path: "artifacts/device-run.png" });

const rows = [];
for (const metres of [0, 50, 120]) {
  if (metres > 0) await page.evaluate((m) => window.__tms.perfAt(m), metres);
  await page.waitForTimeout(1200);
  rows.push({ metres, ...(await page.evaluate(() => window.__tms.perf())) });
}

// Restart on a fresh run and play it with the replay policy, so the frame
// sample comes from live play and not from the results screen.
await page.evaluate(() => window.__tms.restart());
await page.waitForTimeout(500);
await page.evaluate(() => window.__tms.start());
await page.waitForTimeout(400);
await page.evaluate(() => {
  window.__keepAlive = setInterval(() => {
    const t = window.__tms;
    if (!t) return;
    const s = t.snapshot();
    if (s.gameState !== "run") return;
    if (s.phase === "idle") t.press();
    else if (s.latchable) t.release();
  }, 16);
});
await page.waitForTimeout(1500);

// Real frame pacing: count animation frames for 6 s while the run is live.
const fps = await page.evaluate(
  () =>
    new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      const tick = () => {
        frames += 1;
        if (performance.now() - start < 6000) requestAnimationFrame(tick);
        else resolve(Math.round((frames * 1000) / (performance.now() - start)));
      };
      requestAnimationFrame(tick);
    }),
);

const fpsWindow = await page.evaluate(() => {
  const s = window.__tms.snapshot();
  return { state: s.gameState, distance: Math.round(s.distance) };
});
await page.evaluate(() => clearInterval(window.__keepAlive));

// Resize mid-run through a real viewport change.
const before = await page.evaluate(() => window.__tms.snapshot());
await page.setViewportSize({ width: 420, height: 900 });
await page.waitForTimeout(600);
const after = await page.evaluate(() => window.__tms.snapshot());
await page.screenshot({ path: "artifacts/device-resized.png" });

console.log(
  JSON.stringify(
    {
      view,
      rows,
      fps,
      fpsWindow,
      snapshot: { state: before.gameState, distance: before.distance, blade: before.blade?.stability },
      resize: { before: before.gameState, after: after.gameState, kept: before.gameState === after.gameState },
      errors,
    },
    null,
    2,
  ),
);
await page.close();
await browser.close();
