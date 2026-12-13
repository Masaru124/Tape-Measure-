/**
 * Build every authored GLB from its Sculpta-Pipe script.
 *
 * Each script must export watertight geometry: a missing `WT=ok` or a
 * non-zero `NM` count fails the build, because a non-manifold prop shows up
 * as a hole under the HDRI.
 *
 *   node scripts/build-models.mjs
 */
import { readdir, mkdir, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const run = promisify(execFile);
const SRC = path.resolve("artifacts/sculta");
const OUT = path.resolve("public/assets/models");

async function main() {
  await mkdir(OUT, { recursive: true });
  const names = (await readdir(SRC)).filter((f) => f.endsWith(".sculta")).sort();
  if (names.length === 0) throw new Error(`no .sculta files in ${SRC}`);

  let failed = 0;
  let total = 0;
  for (const name of names) {
    const id = name.replace(/\.sculta$/, "");
    const out = path.join(OUT, `${id}.glb`);
    try {
      const { stdout } = await run(
        "npx",
        ["-y", "sculta-3d", "eval", "--strict", "--out", out, path.join(SRC, name)],
        { maxBuffer: 8 * 1024 * 1024, shell: process.platform === "win32" },
      );
      const lines = stdout.split("\n").filter((l) => l.includes("WT="));
      const bad = lines.find((l) => !l.includes("WT=ok") || !/\bNM=0\b/.test(l));
      if (lines.length === 0 || bad) throw new Error(`not watertight: ${bad ?? "no report"}`);
      const size = (await stat(out)).size;
      total += size;
      console.log(`${id.padEnd(12)}${(size / 1024).toFixed(1)} KB`);
    } catch (error) {
      failed += 1;
      console.error(`${id.padEnd(12)}FAILED: ${String(error.message).split("\n")[0]}`);
    }
  }
  console.log(`total ${(total / 1024).toFixed(1)} KB in ${names.length - failed} files`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error("build-models failed:", error.message);
  process.exit(1);
});
