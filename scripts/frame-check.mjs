#!/usr/bin/env node
/** Portrait frame check on the attached emulator: case, gauge and sponge in frame. */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { writeFileSync } from "node:fs";

const g = execSync("npm root -g", { encoding: "utf8" }).trim();
const { chromium } = createRequire(path.join(g, "index.js"))("playwright");

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = await browser.contexts()[0].newPage();
const client = await page.context().newCDPSession(page);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

const inside = (b) => b.left > -1 && b.right < 1 && b.top < 1 && b.bottom > -1;
const report = [];

// Load once to measure draw calls at the requested distances.
await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(() => window.__tms.start());
await page.waitForTimeout(1200);
const perfRows = [];
for (const metres of [0, 50, 120, 200]) {
  // perfAt renders a frame at that platform and returns draw-call stats.
  perfRows.push({ metres, ...(await page.evaluate((m) => window.__tms.perfAt(m), metres)) });
}

for (const [width, height] of [
  [411, 813],
  [390, 844],
  [360, 640],
  [320, 568],
]) {
  // Load first: a navigation on Android Chrome clears an earlier override.
  await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
  await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
  await client.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 0,
    mobile: true,
    screenWidth: width,
    screenHeight: height,
    positionX: 0,
    positionY: 0,
    dontSetVisibleSize: false,
  });
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__tms.start());
  await page.waitForTimeout(260);

  const viewport = await page.evaluate(() => ({
    w: innerWidth,
    h: innerHeight,
    aspect: +(innerWidth / innerHeight).toFixed(3),
  }));

  // Raw CDP capture: a Playwright screenshot resets the metrics override.
  const shot = async (file) => {
    const { data } = await client.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(file, Buffer.from(data, "base64"));
  };

  const atStart = await page.evaluate(() => window.__tms.bounds());
  await shot(`artifacts/frame-${width}x${height}-start.png`);

  // Move on: the case has travelled and the wipe trails at its cap.
  await page.evaluate(() => window.__tms.release());
  await page.waitForTimeout(2200);
  const moved = await page.evaluate(() => window.__tms.snapshot().distance);
  const later = await page.evaluate(() => window.__tms.bounds());
  await shot(`artifacts/frame-${width}x${height}-later.png`);

  report.push({
    size: `${width}x${height}`,
    viewport,
    distance: Math.round(moved * 10) / 10,
    start: { ...atStart, ok: { player: inside(atStart.player), gauge: inside(atStart.gauge), sponge: inside(atStart.sponge), anchor: inside(atStart.anchor) } },
    later: { ...later, ok: { player: inside(later.player), gauge: inside(later.gauge), sponge: inside(later.sponge), anchor: inside(later.anchor) } },
  });
}

await client.send("Emulation.clearDeviceMetricsOverride");
console.log(JSON.stringify({ perfAt: perfRows, report, errors }, null, 2));
await page.close();
await browser.close();
