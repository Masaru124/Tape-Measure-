#!/usr/bin/env node
/**
 * Draw-call and frame-time probe for the kitchen gate.
 * Usage: npm run dev, then `node scripts/perf.mjs [url]`.
 * Prints one PERF line per distance at 390x844 and 1280x800.
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const URL_BASE = process.argv[2] ?? "http://127.0.0.1:5173/";

function resolvePlaywright() {
  try {
    return createRequire(path.join(ROOT, "package.json"))("playwright");
  } catch {
    const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    return createRequire(path.join(globalRoot, "index.js"))("playwright");
  }
}

const { chromium } = resolvePlaywright();
const launch = {
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
};
const chrome = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
].filter(Boolean).find((candidate) => existsSync(candidate));
if (chrome) launch.executablePath = chrome;

const browser = await chromium.launch(launch);
for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${URL_BASE}?test=1`);
  await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 30000 });
  await page.waitForTimeout(1400);
  await page.evaluate(() => window.__tms.start());
  await page.waitForTimeout(700);

  await page.evaluate(() => window.__tms.start());
  const heapStart = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
  await page.waitForTimeout(8000);
  const heapEnd = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);

  const rows = [];
  for (const metres of [0, 50, 120]) {
    if (metres === 0 || metres === 120) {
      await page.screenshot({ path: `artifacts/perf-${viewport.width}x${viewport.height}-${metres}m.png` });
    }
    const a = await page.evaluate((m) => window.__tms.perfAt(m), metres);
    const b = await page.evaluate((m) => window.__tms.perfAt(m), metres);
    rows.push({
      metres,
      calls: Math.max(a.calls, b.calls),
      triangles: Math.max(a.triangles, b.triangles),
      p95Ms: Math.max(a.p95Ms, b.p95Ms),
    });
  }
  console.log(`PERF ${JSON.stringify({ viewport, rows, heap: { start: heapStart, end: heapEnd, delta: heapEnd - heapStart }, errors })}`);
  await page.close();
}
await browser.close();
