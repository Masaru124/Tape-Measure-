/**
 * Authored asset loading.
 *
 * Every model comes from an `artifacts/sculta/*.sculta` script and is a small
 * watertight GLB. They are merged here by material class and drawn as
 * instanced meshes, so a whole shelf kit costs two or three draw calls no
 * matter how many copies sit in the room.
 *
 * The load is best-effort: a missing file or a slow network leaves `hdr` null
 * and `parts` empty, and the procedural kitchen keeps working.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Bucket = "matte" | "metal" | "glass";

export interface KitPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface AssetKit {
  hdr: THREE.Texture | null;
  textures: Partial<Record<"wood" | "tile" | "wall", THREE.Texture>>;
  /** Model name to its parts, one per material class. */
  parts: Record<string, Partial<Record<Bucket, KitPart>>>;
}

interface Manifest {
  hdr: string;
  textures: Record<string, string>;
}

const MODELS = [] as const;
const BASE = "/assets";
const TIMEOUT = 15_000;

function bucketOf(material: THREE.Material): Bucket {
  const standard = material as THREE.MeshStandardMaterial;
  if (standard.transparent && standard.opacity < 0.9) return "glass";
  if (typeof standard.metalness === "number" && standard.metalness > 0.5) return "metal";
  return "matte";
}

/** Copy a material's colour into a vertex colour attribute so parts merge into one draw. */
function bakeColor(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = color.r;
    data[i * 3 + 1] = color.g;
    data[i * 3 + 2] = color.b;
  }
  const out = geometry.index ? geometry.toNonIndexed() : geometry;
  out.setAttribute("color", new THREE.BufferAttribute(data, 3));
  if (!out.getAttribute("normal")) out.computeVertexNormals();
  return out;
}

function bucketMaterials(): Record<Bucket, THREE.Material> {
  return {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.02 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  };
}

async function loadModel(name: string, bucketMaterial: Record<Bucket, THREE.Material>) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(`${BASE}/models/${name}.glb`);
  gltf.scene.updateMatrixWorld(true);

  const byBucket: Record<Bucket, THREE.BufferGeometry[]> = { matte: [], metal: [], glass: [] };
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const color = (material as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1);
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    byBucket[bucketOf(material)].push(bakeColor(geometry, color));
  });

  const parts: Partial<Record<Bucket, KitPart>> = {};
  for (const key of Object.keys(byBucket) as Bucket[]) {
    const list = byBucket[key];
    if (list.length === 0) continue;
    const merged = mergeGeometries(list, false);
    for (const geometry of list) geometry.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    parts[key] = { geometry: merged, material: bucketMaterial[key] };
  }
  return parts;
}

async function loadTexture(url: string, maxAnisotropy = 4): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader();
  const texture = await loader.loadAsync(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export async function loadKit(): Promise<AssetKit> {
  const empty: AssetKit = { hdr: null, textures: {}, parts: {} };
  const manifestRes = await fetch(`${BASE}/manifest.json`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!manifestRes.ok) throw new Error(`assets: manifest ${manifestRes.status}`);
  const manifest = (await manifestRes.json()) as Manifest;

  const bucketMaterial = bucketMaterials();
  const parts: AssetKit["parts"] = {};
  for (const name of MODELS) {
    try {
      parts[name] = await loadModel(name, bucketMaterial);
    } catch (error) {
      console.warn(`assets: ${name} unavailable`, error);
    }
  }

  const textures: AssetKit["textures"] = {};
  for (const key of ["wood", "tile", "wall"] as const) {
    const rel = manifest.textures?.[key];
    if (!rel) continue;
    try {
      textures[key] = await loadTexture(`${BASE}/${rel}`);
    } catch (error) {
      console.warn(`assets: tex/${key} unavailable`, error);
    }
  }

  let hdr: THREE.Texture | null = null;
  try {
    hdr = await new HDRLoader().loadAsync(`${BASE}/${manifest.hdr}`);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
  } catch (error) {
    console.warn("assets: hdr unavailable", error);
  }

  const loaded = Object.keys(parts).length + Object.keys(textures).length;
  if (loaded === 0 && !hdr) return empty;
  return { hdr, textures, parts };
}
