/**
 * One-off visual review: captures every overlay at desktop and phone size
 * from the running dev server (127.0.0.1:5173).
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { existsSync, mkdirSync } from "node:fs";

const ROOT = process.cwd();
const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
const { chromium } = createRequire(path.join(globalRoot, "index.js"))("playwright");
const ARTIFACTS = path.join(ROOT, "artifacts");
mkdirSync(ARTIFACTS, { recursive: true });

const errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("http://127.0.0.1:5173/?test=1", { waitUntil: "load" });
  await page.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await wait(500);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-01-title-desktop.png") });

  await page.evaluate(() => window.__tms.start());
  await wait(500);
  await page.evaluate(() => document.getElementById("clear").classList.remove("hidden"));
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-02-clear-desktop.png") });

  await page.evaluate(() => {
    document.getElementById("clear").classList.add("hidden");
    document.getElementById("dead").classList.remove("hidden");
    document.getElementById("dead-distance").textContent = "42";
    document.getElementById("dead-nuts").textContent = "3";
  });
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-03-dead-desktop.png") });

  await page.evaluate(() => {
    document.getElementById("dead").classList.add("hidden");
    const ad = document.getElementById("ad-overlay");
    ad.classList.remove("hidden");
    document.getElementById("ad-count").textContent = "2";
    const ring = document.querySelector("#ad-overlay .ring");
    if (ring) ring.style.background = "conic-gradient(#f5c518 140deg, rgba(255,255,255,0.08) 0deg)";
  });
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-04-ad-desktop.png") });

  await page.setViewportSize({ width: 393, height: 852 });
  await wait(300);
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => window.__TMS_READY === true, undefined, { timeout: 20000 });
  await wait(600);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-05-title-mobile.png") });

  await page.evaluate(() => window.__tms.start());
  await wait(500);
  await page.evaluate(() => document.getElementById("clear").classList.remove("hidden"));
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-06-clear-mobile.png") });

  await page.evaluate(() => {
    document.getElementById("clear").classList.add("hidden");
    document.getElementById("dead").classList.remove("hidden");
    document.getElementById("dead-distance").textContent = "42";
    document.getElementById("dead-nuts").textContent = "3";
  });
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-07-dead-mobile.png") });

  await page.evaluate(() => {
    document.getElementById("dead").classList.add("hidden");
    const ad = document.getElementById("ad-overlay");
    ad.classList.remove("hidden");
    document.getElementById("ad-count").textContent = "2";
    const ring = document.querySelector("#ad-overlay .ring");
    if (ring) ring.style.background = "conic-gradient(#f5c518 140deg, rgba(255,255,255,0.08) 0deg)";
  });
  await wait(350);
  await page.screenshot({ path: path.join(ARTIFACTS, "review-08-ad-mobile.png") });

  await page.evaluate(() => {
    document.getElementById("ad-overlay").classList.add("hidden");
  });
  console.log(errors.length ? `ERRORS: ${errors.join(" | ")}` : "VISUAL REVIEW OK: 8 captures, 0 errors");
} finally {
  await browser.close();
}
