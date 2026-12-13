import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const npmRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
const req = createRequire(import.meta.url);
const { chromium } = req(path.join(npmRoot, "playwright"));

const outDir = "artifacts/audit-final";
fs.mkdirSync(outDir, { recursive: true });

const preview = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"], {
  stdio: "ignore",
  shell: true,
});

async function waitUp(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("preview never booted");
}

try {
  await waitUp("http://127.0.0.1:4173/");
  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: ["--enable-webgl", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"],
  });

  const errors = [];
  const page = await browser.newPage({ viewport: { width: 411, height: 813 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  await page.goto("http://127.0.0.1:4173/?test=1", { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__TMS_READY === true, { timeout: 10000 });

  const perf = {};
  for (const m of [0, 60, 180, 340]) {
    perf[m] = await page.evaluate((metres) => window.__tms.perfAt(metres), m);
  }

  await page.click("#start-btn");
  await page.waitForTimeout(200);

  // Run 3 real jumps cleanly
  const jumps = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: 205, clientY: 600, buttons: 1 }));
    });
    await page.waitForFunction(() => window.__tms.snapshot().latchable, { timeout: 5000 });
    await page.evaluate(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: 205, clientY: 600, buttons: 0 }));
    });
    await page.waitForFunction(() => window.__tms.snapshot().phase === "idle" || window.__tms.snapshot().phase === "dead", { timeout: 6000 });
    const s = await page.evaluate(() => window.__tms.snapshot());
    jumps.push({ d: Math.round(s.distance), hooks: s.hooks, nuts: s.nuts, phase: s.phase });
  }

  // Trigger results screen and capture updated clean overlay
  await page.evaluate(() => window.__tms.forceDeath("coffee"));
  await page.waitForFunction(() => !document.getElementById("dead").classList.contains("hidden"), { timeout: 3000 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/05-results.png` });

  console.log(JSON.stringify({ perf, jumps, errors }));
  await browser.close();
} finally {
  try {
    execSync(`taskkill /PID ${preview.pid} /T /F`, { stdio: "ignore" });
  } catch {}
}
