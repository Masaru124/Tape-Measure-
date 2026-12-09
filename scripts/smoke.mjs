#!/usr/bin/env node
/**
 * Headless smoke test for Tape Measure Snap.
 *
 * Serves the production build, drives real pointer and touch input, and checks:
 *  - zero console / page / network errors
 *  - zero external network requests
 *  - a non-blank WebGL canvas
 *  - pointer hold extends the blade and release hooks the anchor (a real jump)
 *  - holding past standout buckles the blade and kills the run
 *  - restart works, touch input works on a mobile viewport
 *  - gzipped production bundle stays under 3 MB
 *
 * Writes artifacts/smoke-report.json and screenshots in artifacts/.
 */
import { createRequire } from "node:module";
import { execSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const ROOT = process.cwd();
const BASE = "http://127.0.0.1:4173";
const ARTIFACTS = path.join(ROOT, "artifacts");
const LIMITED = 3 * 1024 * 1024;

mkdirSync(ARTIFACTS, { recursive: true });

function resolvePlaywright() {
  try {
    return createRequire(path.join(ROOT, "package.json"))("playwright");
  } catch {
    const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    return createRequire(path.join(globalRoot, "index.js"))("playwright");
  }
}

function collect(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collect(full));
    else files.push(full);
  }
  return files;
}

function buildBundleReport() {
  const dist = path.join(ROOT, "dist");
  if (!existsSync(dist)) return null;
  let jsGzip = 0;
  let totalGzip = 0;
  let totalRaw = 0;
  const files = [];
  for (const file of collect(dist)) {
    const buffer = readFileSync(file);
    const gz = gzipSync(buffer, { level: 9 }).length;
    totalGzip += gz;
    totalRaw += buffer.length;
    if (file.endsWith(".js")) jsGzip += gz;
    files.push({ file: path.relative(ROOT, file).replaceAll("\\", "/"), raw: buffer.length, gzip: gz });
  }
  return { jsGzip, totalGzip, totalRaw, files };
}

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function killTree(child) {
  if (!child || child.killed) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const result = {
  startedAt: new Date().toISOString(),
  bundle: null,
  errors: [],
  externalRequests: [],
  requests: [],
  checks,
  snapshots: {},
  screenshots: [],
};

let server = null;
let browser = null;

try {
  const bundleBefore = buildBundleReport();
  if (!bundleBefore) {
    console.log("No dist/ found, building…");
    execSync("npm run build", { cwd: ROOT, stdio: "inherit" });
  }

  server = spawn("npx vite preview --port 4173 --strictPort", {
    cwd: ROOT,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr?.on("data", (chunk) => process.stderr.write(`[preview] ${chunk}`));

  const up = await waitForServer(`${BASE}/`);
  if (!up) throw new Error("Preview server did not start on port 4173");

  const { chromium } = resolvePlaywright();
  const launch = {
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
  };
  // The global Playwright install may not have its bundled Chromium; prefer Chrome.
  const chromeCandidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const chrome = chromeCandidates.find((candidate) => existsSync(candidate));
  if (chrome) launch.executablePath = chrome;
  browser = await chromium.launch(launch);

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();

  page.on("console", (message) => {
    if (message.type() === "error") result.errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => result.errors.push(`pageerror: ${String(error)}`));
  page.on("requestfailed", (request) => result.errors.push(`requestfailed: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) result.errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  page.on("request", (request) => {
    const url = request.url();
    result.requests.push(url);
    try {
      const parsed = new URL(url);
      const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
      if (!local && parsed.protocol !== "data:" && parsed.protocol !== "blob:") {
        result.externalRequests.push(url);
      }
    } catch {
      /* ignore malformed request URLs */
    }
  });

  await page.goto(`${BASE}/?test=1`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await page.waitForTimeout(500);

  const title = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.title = title;
  check("title state is interactive", title.state === "title");
  check("test hooks available with ?test=1", typeof title.blade.length === "number");

  const pixels = await page.evaluate(() => window.__tms.pixels());
  result.snapshots.pixels = pixels;
  check("canvas renders non-blank pixels", pixels.nonBlank, `variance ${pixels.variance.toFixed(1)}, ${pixels.distinct} colour buckets`);

  await page.screenshot({ path: path.join(ARTIFACTS, "01-title.png") });
  result.screenshots.push("artifacts/01-title.png");

  await page.click("#start-btn");
  await page.waitForFunction(() => window.__tms.snapshot().state === "playing", undefined, { timeout: 5000 });
  await page.waitForTimeout(350);

  const box = await page.locator("#scene").boundingBox();
  if (!box) throw new Error("Canvas has no bounding box");
  const cx = box.x + box.width * 0.52;
  const cy = box.y + box.height * 0.56;

  const started = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.started = started;
  check("run starts at the counter edge", started.state === "playing" && started.jumps === 0, `x ${started.playerX.toFixed(2)}`);

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(650);
  const probe = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.probe = probe;
  console.log(`      probe: state=${probe.state} holding=${probe.holding} len=${probe.blade.length.toFixed(2)} mode=${probe.blade.mode} anchorDist=${probe.anchorDistance.toFixed(2)}`);
  await page.waitForFunction(() => window.__tms.snapshot().latchable === true, undefined, { timeout: 5000 });
  const extended = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.extended = extended;
  check("pointer hold unspools the blade", extended.blade.length > 0.8 && extended.holding, `${extended.blade.length.toFixed(2)} m`);
  check("blade stays inside the anchor ring before release", extended.latchable, `${extended.anchorDistance.toFixed(3)} m from anchor`);
  check("U-channel is still stiff inside standout", extended.blade.buckle === 0, `buckle ${extended.blade.buckle}`);

  await page.screenshot({ path: path.join(ARTIFACTS, "02-blade-extended.png") });
  result.screenshots.push("artifacts/02-blade-extended.png");

  await page.mouse.up();
  await page.waitForFunction(
    () => {
      const s = window.__tms.snapshot();
      return s.state === "flying" || s.jumps > 0;
    },
    undefined,
    { timeout: 3000 },
  );
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(ARTIFACTS, "03-flight.png") });
  result.screenshots.push("artifacts/03-flight.png");

  await page.waitForFunction(
    () => {
      const s = window.__tms.snapshot();
      return s.state === "playing" && s.jumps === 1;
    },
    undefined,
    { timeout: 4000 },
  );
  const landed = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.landed = landed;
  check("release on the anchor slingshots the case", landed.jumps === 1 && landed.playerX > extended.playerX + 2, `jump ${landed.playerX.toFixed(2)} m, distance ${landed.distance.toFixed(0)} m`);
  check("distance score advances", landed.distance > 10, `${landed.distance.toFixed(0)} m`);

  await page.screenshot({ path: path.join(ARTIFACTS, "04-landed.png") });
  result.screenshots.push("artifacts/04-landed.png");

  // Hold past standout: the blade must flatten, buckle and fail into the puddle.
  await page.mouse.down();
  await page.waitForTimeout(400);
  result.snapshots.rehold = await page.evaluate(() => window.__tms.snapshot());
  await page.waitForFunction(() => window.__tms.snapshot().blade.buckle > 0.35, undefined, { timeout: 12000 });
  const buckling = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.buckling = buckling;
  check("blade flattens and buckles past standout", buckling.blade.buckle > 0.35 && buckling.blade.length > 1.8, `buckle ${buckling.blade.buckle.toFixed(2)} at ${buckling.blade.length.toFixed(2)} m`);
  await page.screenshot({ path: path.join(ARTIFACTS, "05-buckling.png") });
  result.screenshots.push("artifacts/05-buckling.png");

  await page.waitForFunction(() => window.__tms.snapshot().state === "dead", undefined, { timeout: 12000 });
  await page.mouse.up();
  const dead = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.dead = dead;
  check("over-extension ends the run in the coffee hazard", dead.state === "dead", `tip y ${dead.blade.tipY.toFixed(2)}`);

  const deadOverlayVisible = await page
    .waitForFunction(() => !document.getElementById("dead").classList.contains("hidden"), undefined, { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  check("death overlay appears", deadOverlayVisible);
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(ARTIFACTS, "06-death.png") });
  result.screenshots.push("artifacts/06-death.png");

  await page.click("#restart-btn");
  await page.waitForFunction(() => window.__tms.snapshot().state === "playing", undefined, { timeout: 5000 });
  const restarted = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.restarted = restarted;
  check("restart returns to a fresh run", restarted.state === "playing" && restarted.jumps === 0);

  // Mobile viewport + real CDP touch hold.
  const mobile = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const mpage = await mobile.newPage();
  const mobileErrors = [];
  mpage.on("pageerror", (error) => mobileErrors.push(String(error)));
  mpage.on("console", (message) => {
    if (message.type() === "error") mobileErrors.push(message.text());
  });
  await mpage.goto(`${BASE}/?test=1`, { waitUntil: "load" });
  await mpage.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await mpage.waitForTimeout(400);
  await mpage.tap("#start-btn");
  await mpage.waitForFunction(() => window.__tms.snapshot().state === "playing", undefined, { timeout: 5000 });

  const cdp = await mobile.newCDPSession(mpage);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 196, y: 520, radiusX: 9, radiusY: 9, force: 1 }],
  });
  await mpage.waitForFunction(() => window.__tms.snapshot().blade.length > 0.2, undefined, { timeout: 10000 });
  const touchHeld = await mpage.evaluate(() => window.__tms.snapshot());
  result.snapshots.touchHeld = touchHeld;
  check(
    "touch hold unspools the blade",
    touchHeld.holding && touchHeld.blade.length > 0.2,
    `${touchHeld.blade.length.toFixed(2)} m`,
  );
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await mpage.waitForTimeout(500);
  const touchReleased = await mpage.evaluate(() => window.__tms.snapshot());
  check("touch release is received", !touchReleased.holding, `mode ${touchReleased.blade.mode}`);

  const mobilePixels = await mpage.evaluate(() => window.__tms.pixels());
  result.snapshots.mobilePixels = mobilePixels;
  check("mobile canvas renders non-blank pixels", mobilePixels.nonBlank, `variance ${mobilePixels.variance.toFixed(1)}`);
  await mpage.screenshot({ path: path.join(ARTIFACTS, "07-mobile.png") });
  result.screenshots.push("artifacts/07-mobile.png");
  check("mobile viewport has no runtime errors", mobileErrors.length === 0, mobileErrors.join(" | ") || "none");

  const bundle = buildBundleReport();
  result.bundle = bundle;
  check("production bundle exists", Boolean(bundle));
  if (bundle) {
    check(
      "gzipped initial bundle under 3 MB",
      bundle.totalGzip <= LIMITED,
      `${(bundle.totalGzip / 1024).toFixed(1)} KB gzip (${(bundle.jsGzip / 1024).toFixed(1)} KB JS), ${(bundle.totalRaw / 1024 / 1024).toFixed(2)} MB raw`,
    );
  }

  const html = readFileSync(path.join(ROOT, "dist/index.html"), "utf8");
  check("no external script or font tags", !/(src|href)="https?:\/\//i.test(html));

  check("zero external network requests", result.externalRequests.length === 0, result.externalRequests.join(" | ") || "none");
  check("zero console / page / network errors", mobileErrors.length === 0 && result.errors.length === 0, result.errors.join(" | ") || "none");

  const inputOk = checks.every((c) => c.ok);
  result.ok = inputOk;
  writeFileSync(path.join(ARTIFACTS, "smoke-report.json"), JSON.stringify(result, null, 2));
  console.log(`\n${inputOk ? "SMOKE PASS" : "SMOKE FAIL"} — report: artifacts/smoke-report.json`);
  if (bundle) {
    console.log(`Bundle: ${(bundle.totalGzip / 1024).toFixed(1)} KB gzip total, ${(bundle.jsGzip / 1024).toFixed(1)} KB JS`);
  }
  console.log(`Checks: ${checks.filter((c) => c.ok).length}/${checks.length}`);
  process.exitCode = inputOk ? 0 : 1;
} catch (error) {
  console.error("SMOKE ERROR", error);
  result.ok = false;
  result.fatal = String(error);
  writeFileSync(path.join(ARTIFACTS, "smoke-report.json"), JSON.stringify(result, null, 2));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => undefined);
  killTree(server);
}
