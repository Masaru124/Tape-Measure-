import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
const g = execSync("npm root -g", { encoding: "utf8" }).trim();
const { chromium } = createRequire(path.join(g, "index.js"))("playwright");
const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + "/ms-playwright/chromium-1148/chrome-win/chrome.exe", args: ["--disable-gpu-sandbox"] });
const page = await browser.newPage({ viewport: { width: 411, height: 813 } });
await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
await page.waitForTimeout(1000);
mkdirSync("artifacts/powerup-shots", { recursive: true });
const rows = [];
for (const kind of ["steam", "magnet", "protect"]) {
  await page.evaluate((k) => window.__tms.showPower(k), kind);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `artifacts/powerup-shots/${kind}-marker.png` });
  await page.evaluate((k) => window.__tms.grantPower(k), kind);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `artifacts/powerup-shots/${kind}-active.png` });
  const hud = await page.evaluate(() => document.getElementById("power-label")?.textContent || "");
  const snap = await page.evaluate(() => window.__tms.snapshot());
  rows.push({ kind, hud, power: snap.power, magnetT: snap.magnetT });
}
const perfRows = [];
for (const metres of [0, 50, 120, 200]) perfRows.push({ metres, ...(await page.evaluate((m) => window.__tms.perfAt(m), metres)) });
console.log(JSON.stringify({ rows, perfRows }, null, 2));
await browser.close();
