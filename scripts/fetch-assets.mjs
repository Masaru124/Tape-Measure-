/**
 * Fetch the CC0 art inputs from Poly Haven.
 *
 * Writes the HDRI and the three surface textures into public/assets and a
 * manifest the runtime reads. Idempotent: an existing file of the right size
 * is kept, so a second run is cheap.
 *
 *   node scripts/fetch-assets.mjs
 */
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";

const API = "https://api.polyhaven.com/files";
const ROOT = path.resolve("public/assets");

const HDRI = { id: "studio_small_03", file: "hdr/studio_small_03_1k.hdr" };
const TEXTURES = {
  wood: "american_walnut_veneer",
  tile: "interior_tiles",
  wall: "beige_wall_001",
};

const LIMIT = 512 * 1024;

async function existing(file) {
  try {
    return (await stat(path.join(ROOT, file))).size;
  } catch {
    return 0;
  }
}

async function json(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function download(url, file) {
  const size = await existing(file);
  if (size > 0) return size;
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const out = path.join(ROOT, file);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, bytes);
  return bytes.length;
}

/** Smallest HDRI the API offers at 1k. */
function pickHdr(files) {
  const entry = files.hdri?.["1k"]?.hdr;
  if (!entry?.url) throw new Error("no 1k hdr in the Poly Haven response");
  return entry.url;
}

/** The 1k colour map, whatever Poly Haven calls it on this asset. */
function pickDiffuse(files) {
  for (const map of Object.keys(files)) {
    if (!/diff|color|albedo/i.test(map)) continue;
    const one = files[map]["1k"] ?? {};
    const entry = one.jpg ?? one.png;
    if (entry?.url) return entry.url;
  }
  throw new Error("no 1k diffuse map");
}

async function main() {
  const sizes = {};
  const hdrFiles = await json(`${API}/${HDRI.id}`);
  const hdrUrl = pickHdr(hdrFiles);
  sizes[HDRI.file] = await download(hdrUrl, HDRI.file);
  console.log(`hdr  ${(sizes[HDRI.file] / 1024).toFixed(0)} KB  ${HDRI.file}`);

  const textures = {};
  for (const [role, id] of Object.entries(TEXTURES)) {
    const files = await json(`${API}/${id}`);
    const url = pickDiffuse(files);
    const file = `tex/${role}_1k.jpg`;
    sizes[file] = await download(url, file);
    textures[role] = file;
    console.log(`${role.padEnd(5)}${(sizes[file] / 1024).toFixed(0)} KB  ${file}`);
    if (sizes[file] > LIMIT) console.warn(`  warning: ${file} is over the 512 KiB target`);
  }

  const manifest = { hdr: HDRI.file, textures, sizes };
  await writeFile(path.join(ROOT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB in ${Object.keys(sizes).length} files`);
}

main().catch((error) => {
  console.error("fetch-assets failed:", error.message);
  process.exit(1);
});
