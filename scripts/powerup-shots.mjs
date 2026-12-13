#!/usr/bin/env node
/** Screenshots of each power-up marker and its HUD state, on the emulator. */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
const g = execSync("npm root -g", { encoding: "utf8" }).trim();
const { chromium } = createRequire(path.join(g, "index.js"))("playwright");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = await browser.contexts()[0].newPage();
const client = await page.context().newCDPSession(page);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
mkdirSync("artifacts/powerup-shots", { recursive: true });
await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
await page.waitForFunction(() => window.__TMS_READY === true, null, { timeout: 60000 });
await page.waitForTimeout(1200);
const shot = async (file) => {
  const { data } = await client.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(file, Buffer.from(data, "base64"));
};
const rows = [];
for (const kind of ["steam", "magnet", "protect"]) {
  await page.evaluate((k) => window.__tms.showPower(k), kind);
  await page.waitForTimeout(700);
  await shot(`artifacts/powerup-shots/${kind}-marker.png`);
  const marker = await page.evaluate((k) => window.__tms.showPower(k), kind);
  await page.evaluate((k) => window.__tms.grantPower(k), kind);
  await page.waitForTimeout(400);
  await shot(`artifacts/powerup-shots/${kind}-active.png`);
  const hud = await page.evaluate(() => (document.getElementById("power-label") || {}).textContent || "");
  const snap = await page.evaluate(() => window.__tms.snapshot());
  rows.push({ kind, markerHead: marker, hud, power: snap.power, magnetT: snap.magnetT });
}
console.log(JSON.stringify({ rows, errors }, null, 2));
await client.send("Emulation.clearDeviceMetricsOverride");
await page.close();
await browser.close();
