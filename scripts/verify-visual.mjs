#!/usr/bin/env node
/** Screenshots at four aspects, plus a mid-run resize check. */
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
const results = [];

for (const viewport of [
  { width: 390, height: 844, label: "portrait" },
  { width: 1280, height: 800, label: "landscape" },
  { width: 390, height: 910, label: "tall-9x21" },
  { width: 1280, height: 549, label: "wide-21x9" },
]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${URL_BASE}?test=1`);
  await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 30000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__tms.start());
  await page.waitForTimeout(900);
  const file = `artifacts/verify-${viewport.width}x${viewport.height}.png`;
  await page.screenshot({ path: file });
  const snapshot = await page.evaluate(() => window.__tms.snapshot());
  results.push({
    viewport: viewport.label,
    size: `${viewport.width}x${viewport.height}`,
    file,
    state: snapshot.gameState,
    distance: Number(snapshot.distance.toFixed(2)),
    errors,
  });
  await page.close();
}

// Resize mid-run: state and distance must survive.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await page.goto(`${URL_BASE}?test=1`);
  await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__tms.start());
  await page.waitForTimeout(700);
  const before = await page.evaluate(() => window.__tms.snapshot());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => window.__tms.snapshot());
  await page.screenshot({ path: "artifacts/verify-resize-after.png" });
  results.push({
    viewport: "resize-mid-run",
    before: { state: before.gameState, distance: Number(before.distance.toFixed(2)) },
    after: { state: after.gameState, distance: Number(after.distance.toFixed(2)) },
    keptState: before.gameState === after.gameState,
    distanceDidNotReset: after.distance >= before.distance - 0.01,
  });
  await page.close();
}

console.log(JSON.stringify(results, null, 2));
await browser.close();
