/**
 * Captures the look of the game for review: title, three depths, and each
 * power-up marker. Needs a dev server on 127.0.0.1:5173 and ?test=1 hooks.
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { mkdirSync } from "node:fs";

const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
const { chromium } = createRequire(path.join(globalRoot, "index.js"))("playwright");

const outDir = "artifacts/visual-shots";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.LOCALAPPDATA + "/ms-playwright/chromium-1148/chrome-win/chrome.exe",
  args: ["--disable-gpu-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 411, height: 813 } });
await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
await page.waitForTimeout(1200);

await page.screenshot({ path: `${outDir}/00-title.png` });

await page.evaluate(() => window.__tms.freeze());

const depths = [0, 60, 180, 340];
for (const metres of depths) {
  const at = await page.evaluate((m) => window.__tms.warp(m), metres);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${outDir}/depth-${String(metres).padStart(3, "0")}.png` });
  console.log("depth", metres, "->", Math.round(at.metres), "m, table", at.index);
}

await page.evaluate(() => window.__tms.thaw());
await page.waitForTimeout(200);

const perf = [];
for (const metres of [0, 50, 120, 200]) {
  perf.push({ metres, ...(await page.evaluate((m) => window.__tms.perfAt(m), metres)) });
}
console.log(JSON.stringify({ perf }, null, 1));
await browser.close();
