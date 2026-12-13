#!/usr/bin/env node
/**
 * Headless certification smoke test.
 *
 * Serves the production build, injects a fake ytgame wrapper, and checks:
 *  - firstFrameReady before gameReady; gameReady once; loadData before saveData
 *  - pause/resume freezes and resumes the fixed-step run
 *  - pointer and touch input extend, latch, fly and land
 *  - a fold recovers on a safe counter; a forced hazard death shows diagnostics
 *  - rewarded revive is opt-in, has a visible No thanks, and only runs on click
 *  - interstitial is requested only at a results-to-next-run transition
 *  - responsive title/results at 32:9 and 9:32
 *  - zero external requests, zero console/page errors
 *  - initial bundle < 15 MiB, every file < 30 MiB, under 8000 files
 */
import { createRequire } from "node:module";
import { execSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const ROOT = process.cwd();
const BASE = "http://127.0.0.1:4173";
const ARTIFACTS = path.join(ROOT, "artifacts");
// YouTube Playables limits (Stability and performance requirements).
// MUST: initial bundle < 30 MiB, every file < 30 MiB, at most 8000 files.
// SHOULD: initial bundle < 15 MiB, files < 512 KiB, save data < 3 MiB.
const BUNDLE_MUST = 30 * 1024 * 1024;
const BUNDLE_SHOULD = 15 * 1024 * 1024;
const FILE_MUST = 30 * 1024 * 1024;
const FILE_SHOULD = 512 * 1024;
const FILE_COUNT_MAX = 8000;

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
  let maxRaw = 0;
  let maxFile = "";
  const files = [];
  for (const file of collect(dist)) {
    const buffer = readFileSync(file);
    const gz = gzipSync(buffer, { level: 9 }).length;
    totalGzip += gz;
    totalRaw += buffer.length;
    if (buffer.length > maxRaw) {
      maxRaw = buffer.length;
      maxFile = path.relative(ROOT, file).replaceAll("\\", "/");
    }
    if (file.endsWith(".js")) jsGzip += gz;
    files.push({ file: path.relative(ROOT, file).replaceAll("\\", "/"), raw: buffer.length, gzip: gz });
  }
  return { jsGzip, totalGzip, totalRaw, maxRaw, maxFile, files };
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
  sdk: {},
  screenshots: [],
};

const fakeYtgame = () => {
  const calls = [];
  window.__ytCalls = calls;
  window.ytgame = {
    IN_PLAYABLES_ENV: true,
    game: {
      firstFrameReady: () => calls.push("firstFrameReady"),
      gameReady: () => calls.push("gameReady"),
      loadData: async () => {
        calls.push("loadData");
        await new Promise((resolve) => setTimeout(resolve, 80));
        return JSON.stringify({
          v: 1,
          best: 42,
          nuts: 7,
          runs: 3,
          up: [0, 0, 0],
          skin: 0,
          skins: [1],
          daily: { d: "", best: 0 },
          stats: { runs: 3 },
          seen: { tut: 0 },
        });
      },
      saveData: async (data) => {
        calls.push("saveData");
        window.__lastSave = new TextDecoder().decode(data);
      },
      sendScore: (score) => calls.push(`sendScore:${score}`),
    },
    system: {
      onPause: (callback) => {
        window.__ytPause = callback;
        calls.push("onPause");
      },
      onResume: (callback) => {
        window.__ytResume = callback;
        calls.push("onResume");
      },
      onAudioEnabledChange: (callback) => {
        window.__ytAudio = callback;
        calls.push("onAudio");
      },
      isAudioEnabled: true,
    },
    ads: {
      requestInterstitialAd: async () => {
        calls.push("interstitial");
        return true;
      },
      requestRewardedAd: async (id) => {
        calls.push(`rewarded:${id}`);
        return true;
      },
    },
  };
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
  if (!(await waitForServer(`${BASE}/`))) throw new Error("Preview server did not start on port 4173");

  const { chromium } = resolvePlaywright();
  const launch = {
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
  };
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
  await context.addInitScript(fakeYtgame);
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
      if (!local && parsed.protocol !== "data:" && parsed.protocol !== "blob:") result.externalRequests.push(url);
    } catch {
      /* ignore */
    }
  });

  await page.goto(`${BASE}/?test=1`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await page.waitForFunction(() => window.__tms.snapshot().best === 42, undefined, { timeout: 5000 });
  await page.waitForTimeout(250);

  const title = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.title = title;
  const sdkCalls = await page.evaluate(() => window.__ytCalls.slice());
  result.sdk.calls = sdkCalls;
  check("title is interactive", title.gameState === "title" && title.phase === "idle");
  check("loaded best and nuts reach the title", title.best === 42 && title.bankedNuts === 7);
  check("firstFrameReady before gameReady", sdkCalls.indexOf("firstFrameReady") >= 0 && sdkCalls.indexOf("firstFrameReady") < sdkCalls.indexOf("gameReady"));
  check("gameReady called once", sdkCalls.filter((call) => call === "gameReady").length === 1);
  check("loadData awaited at boot", sdkCalls.includes("loadData"));
  check("pause, resume and audio callbacks bound", ["onPause", "onResume", "onAudio"].every((call) => sdkCalls.includes(call)));

  const pixels = await page.evaluate(() => window.__tms.pixels());
  result.snapshots.pixels = pixels;
  check("canvas renders non-blank pixels", pixels.nonBlank, `variance ${pixels.variance.toFixed(1)}`);
  check("no legacy gauge or ad overlay", (await page.locator("#gauge, #ad-overlay").count()) === 0);
  check("no mute, exit or share buttons", (await page.evaluate(() => [...document.querySelectorAll("button")].every((button) => !/mute|exit|share|quit/i.test(button.textContent ?? "")))));
  check("combo HUD exists", (await page.locator("#combo").count()) === 1);
  await page.screenshot({ path: path.join(ARTIFACTS, "01-title.png") });
  result.screenshots.push("artifacts/01-title.png");

  await page.click("#start-btn");
  await page.waitForFunction(() => window.__tms.snapshot().gameState === "run", undefined, { timeout: 5000 });
  check("start hides the title and shows the HUD", await page.evaluate(() => document.getElementById("title").classList.contains("hidden") && document.getElementById("hud").classList.contains("on")));

  const box = await page.locator("#scene").boundingBox();
  if (!box) throw new Error("Canvas has no bounding box");
  const cx = box.x + box.width * 0.52;
  const cy = box.y + box.height * 0.56;
  await page.mouse.move(cx, cy);

  // Safe fold: hold past standout on the teach chunk, which has no hazard.
  await page.mouse.down();
  await page.waitForFunction(() => window.__tms.snapshot().phase === "recovering", undefined, { timeout: 6000 });
  const fold = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.fold = fold;
  check("moment fold starts at stability 1", fold.stability === 1 && fold.phase === "recovering", `foldT ${fold.foldT.toFixed(2)}`);
  check("safe fold recovers instead of dying", fold.gameState === "run" && fold.death === null);
  await page.screenshot({ path: path.join(ARTIFACTS, "02-fold.png") });
  result.screenshots.push("artifacts/02-fold.png");
  await page.mouse.up();
  await page.waitForFunction(() => window.__tms.snapshot().phase === "idle", undefined, { timeout: 5000 });

  // Real hook: hold, release in the latch radius, fly and land.
  await page.mouse.down();
  await page.waitForFunction(() => window.__tms.snapshot().latchable === true, undefined, { timeout: 6000 });
  const extended = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.extended = extended;
  check("hold unspools the blade", extended.phase === "extending" && extended.length > 0.4, `${extended.length.toFixed(2)} m`);
  check("blade is inside the latch radius", extended.latchable, `${extended.anchorDistance.toFixed(3)} m`);
  await page.screenshot({ path: path.join(ARTIFACTS, "03-extended.png") });
  result.screenshots.push("artifacts/03-extended.png");

  await page.mouse.up();
  await page.waitForFunction(() => window.__tms.snapshot().phase === "flying", undefined, { timeout: 3000 });
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(ARTIFACTS, "04-flight.png") });
  result.screenshots.push("artifacts/04-flight.png");
  await page.waitForFunction(() => window.__tms.snapshot().phase === "idle", undefined, { timeout: 8000 });
  const landed = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.landed = landed;
  check("release slingshots and lands", landed.distance > 10 && landed.hooks === 1, `${landed.distance.toFixed(0)} m, ${landed.hooks} hook`);
  await page.screenshot({ path: path.join(ARTIFACTS, "05-landed.png") });
  result.screenshots.push("artifacts/05-landed.png");

  // Forced hazard death: diagnostics, opt-in revive, visible decline.
  await page.evaluate(() => window.__tms.forceDeath("coffee"));
  await page.waitForFunction(() => window.__tms.snapshot().gameState === "dead", undefined, { timeout: 3000 });
  await page.waitForFunction(() => !document.getElementById("dead").classList.contains("hidden"), undefined, { timeout: 5000 });
  const dead = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.dead = dead;
  const diagnostic = await page.locator("#death-line").textContent();
  const stamp = await page.locator("#dead-stamp").textContent();
  check("results show exact fold diagnostics", /coffee/i.test(diagnostic ?? "") && /coffee/i.test(stamp ?? ""), diagnostic ?? "");
  check("results show distance, nuts, hooks and score", await page.evaluate(() => ["dead-distance", "dead-nuts", "dead-hooks", "dead-score"].every((id) => document.getElementById(id)?.textContent !== "")));
  check("revive is opt-in with a visible No thanks", await page.evaluate(() => {
    const revive = document.getElementById("revive-btn");
    const no = document.getElementById("no-thanks-btn");
    if (!revive || !no) return false;
    const a = revive.getBoundingClientRect();
    const b = no.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && Math.abs(a.height - b.height) < 2;
  }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(ARTIFACTS, "06-death.png") });
  result.screenshots.push("artifacts/06-death.png");

  await page.waitForTimeout(250);
  const saveText = await page.evaluate(() => window.__lastSave ?? "");
  const save = saveText ? JSON.parse(saveText) : null;
  result.sdk.save = save;
  const callsAfterDeath = await page.evaluate(() => window.__ytCalls.slice());
  result.sdk.callsAfterDeath = callsAfterDeath;
  check("save schema is v1", save?.v === 1, saveText.slice(0, 80));
  check("loadData precedes saveData", callsAfterDeath.indexOf("loadData") >= 0 && callsAfterDeath.indexOf("loadData") < callsAfterDeath.indexOf("saveData"));
  check("best score sent to the platform", callsAfterDeath.some((call) => call === "sendScore:42"));
  check("rewarded ad not auto-triggered", !callsAfterDeath.some((call) => call.startsWith("rewarded:")));

  await page.click("#revive-btn");
  await page.waitForFunction(() => window.__tms.snapshot().gameState === "run", undefined, { timeout: 5000 });
  const revived = await page.evaluate(() => window.__tms.snapshot());
  result.snapshots.revived = revived;
  const callsAfterRevive = await page.evaluate(() => window.__ytCalls.slice());
  check("revive only after the opt-in click", callsAfterRevive.includes("rewarded:rw_revive"));
  check("revive resumes the run", revived.gameState === "run" && revived.death === null);

  // Second death: decline, then restart. Interstitial only at this transition.
  await page.evaluate(() => window.__tms.forceDeath("saw"));
  await page.waitForFunction(() => window.__tms.snapshot().gameState === "dead", undefined, { timeout: 3000 });
  await page.waitForFunction(() => !document.getElementById("dead").classList.contains("hidden"), undefined, { timeout: 5000 });
  await page.click("#no-thanks-btn");
  check("No thanks hides the revive choices", await page.evaluate(() => document.getElementById("revive-row").classList.contains("hidden")));
  await page.click("#restart-btn");
  await page.waitForFunction(() => window.__tms.snapshot().gameState === "run", undefined, { timeout: 5000 });
  const callsAfterRestart = await page.evaluate(() => window.__ytCalls.slice());
  check("interstitial only at results-to-next-run", callsAfterRestart.includes("interstitial"));
  check("restart begins a fresh run", (await page.evaluate(() => window.__tms.snapshot())).hooks === 0);

  // Pause/resume freezes the fixed-step run.
  const beforePause = await page.evaluate(() => {
    window.__ytPause?.();
    return window.__tms.snapshot().time;
  });
  await page.waitForTimeout(350);
  const duringPause = await page.evaluate(() => window.__tms.snapshot().time);
  await page.evaluate(() => window.__ytResume?.());
  await page.waitForTimeout(350);
  const afterResume = await page.evaluate(() => window.__tms.snapshot().time);
  result.snapshots.pause = { beforePause, duringPause, afterResume };
  check("pause freezes the simulation", Math.abs(duringPause - beforePause) < 0.01, `${beforePause.toFixed(2)} → ${duringPause.toFixed(2)}`);
  check("resume advances the simulation", afterResume > duringPause + 0.05, `${duringPause.toFixed(2)} → ${afterResume.toFixed(2)}`);
  await page.evaluate(() => {
    window.__ytAudio?.(false);
    window.__ytAudio?.(true);
  });
  check("audio-enabled callback is safe", result.errors.length === 0);

  // Mobile touch.
  const mobile = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await mobile.addInitScript(fakeYtgame);
  const mpage = await mobile.newPage();
  const mobileErrors = [];
  mpage.on("pageerror", (error) => mobileErrors.push(String(error)));
  mpage.on("console", (message) => {
    if (message.type() === "error") mobileErrors.push(message.text());
  });
  await mpage.goto(`${BASE}/?test=1`, { waitUntil: "load" });
  await mpage.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await mpage.tap("#start-btn");
  await mpage.waitForFunction(() => window.__tms.snapshot().gameState === "run", undefined, { timeout: 5000 });
  const cdp = await mobile.newCDPSession(mpage);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 196, y: 520, radiusX: 9, radiusY: 9, force: 1 }],
  });
  await mpage.waitForFunction(() => window.__tms.snapshot().length > 0.2, undefined, { timeout: 10000 });
  const touchHeld = await mpage.evaluate(() => window.__tms.snapshot());
  result.snapshots.touchHeld = touchHeld;
  check("touch hold unspools the blade", touchHeld.phase === "extending" && touchHeld.length > 0.2, `${touchHeld.length.toFixed(2)} m`);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await mpage.waitForTimeout(400);
  const touchReleased = await mpage.evaluate(() => window.__tms.snapshot());
  check("touch release is received", touchReleased.phase !== "extending");
  const mobilePixels = await mpage.evaluate(() => window.__tms.pixels());
  result.snapshots.mobilePixels = mobilePixels;
  check("mobile canvas renders non-blank pixels", mobilePixels.nonBlank, `variance ${mobilePixels.variance.toFixed(1)}`);
  await mpage.screenshot({ path: path.join(ARTIFACTS, "07-mobile.png") });
  result.screenshots.push("artifacts/07-mobile.png");
  check("mobile viewport has no runtime errors", mobileErrors.length === 0, mobileErrors.join(" | ") || "none");

  // Extreme aspect ratios: title and results must stay reachable.
  for (const [name, width, height] of [["wide", 1280, 400], ["narrow", 360, 640]]) {
    const layout = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    await layout.addInitScript(() => {
      window.ytgame = {
        IN_PLAYABLES_ENV: true,
        game: { firstFrameReady() {}, gameReady() {}, loadData: async () => null, saveData: async () => {}, sendScore() {} },
        system: { onPause() {}, onResume() {}, onAudioEnabledChange() {}, isAudioEnabled: true },
        ads: { requestInterstitialAd: async () => true, requestRewardedAd: async () => true },
      };
    });
    const lpage = await layout.newPage();
    lpage.on("pageerror", (error) => result.errors.push(`layout ${name}: ${String(error)}`));
    lpage.on("console", (message) => {
      if (message.type() === "error") result.errors.push(`layout ${name} console: ${message.text()}`);
    });
    await lpage.bringToFront();
    await lpage.goto(`${BASE}/?test=1`, { waitUntil: "load" });
    await lpage.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
    const startBox = await lpage.locator("#start-btn").boundingBox();
    const startOk = Boolean(startBox && startBox.y >= 0 && startBox.y + startBox.height <= height);
    await lpage.click("#start-btn");
    await lpage.waitForFunction(() => window.__tms.snapshot().gameState === "run", undefined, { timeout: 5000 });
    await lpage.evaluate(() => window.__tms.forceDeath("gap"));
    await lpage.waitForTimeout(1500);
    const layoutState = await lpage.evaluate(() => ({
      snapshot: window.__tms.snapshot(),
      deadClass: document.getElementById("dead").className,
      visibility: document.visibilityState,
    }));
    check(`${name} results reachable`, layoutState.snapshot.resultsShown, `${name} ${layoutState.deadClass} deathDelay ${layoutState.snapshot.deathDelay} visibility ${layoutState.visibility}`);
    const restartBox = await lpage.locator("#restart-btn").boundingBox();
    const restartOk = Boolean(restartBox && restartBox.y >= 0 && restartBox.y + restartBox.height <= height);
    check(`${name} layout keeps start and restart on screen`, startOk && restartOk, `${width}x${height}`);
    await lpage.screenshot({ path: path.join(ARTIFACTS, `08-${name}.png`) });
    result.screenshots.push(`artifacts/08-${name}.png`);
    await layout.close();
  }

  const bundle = buildBundleReport();
  result.bundle = bundle;
  check("production bundle exists", Boolean(bundle));
  if (bundle) {
    check("initial bundle under 15 MiB", bundle.totalGzip <= BUNDLE_SHOULD, `${(bundle.totalGzip / 1024).toFixed(1)} KB gzip (${(bundle.jsGzip / 1024).toFixed(1)} KB JS), must limit ${(BUNDLE_MUST / 1024 / 1024).toFixed(0)} MiB`);
    check("every file under 30 MiB", bundle.maxRaw <= FILE_MUST, `largest ${bundle.maxFile} ${(bundle.maxRaw / 1024).toFixed(1)} KiB, recommended ${(FILE_SHOULD / 1024).toFixed(0)} KiB`);
    check("file count under 8000", bundle.files.length <= FILE_COUNT_MAX, `${bundle.files.length} files`);
  }

  const html = readFileSync(path.join(ROOT, "dist/index.html"), "utf8");
  check("no external script or font tags", !/(src|href)="https?:\/\//i.test(html));
  check("zero external network requests", result.externalRequests.length === 0, result.externalRequests.join(" | ") || "none");
  check("zero console / page / network errors", mobileErrors.length === 0 && result.errors.length === 0, result.errors.join(" | ") || "none");

  const ok = checks.every((entry) => entry.ok);
  result.ok = ok;
  writeFileSync(path.join(ARTIFACTS, "smoke-report.json"), JSON.stringify(result, null, 2));
  console.log(`\n${ok ? "SMOKE PASS" : "SMOKE FAIL"} — report: artifacts/smoke-report.json`);
  if (bundle) console.log(`Bundle: ${(bundle.totalGzip / 1024).toFixed(1)} KB gzip total, ${(bundle.jsGzip / 1024).toFixed(1)} KB JS, largest ${(bundle.maxRaw / 1024).toFixed(1)} KiB`);
  console.log(`Checks: ${checks.filter((entry) => entry.ok).length}/${checks.length}`);
  process.exitCode = ok ? 0 : 1;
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
