import * as T from "three";

const ROOT_DEADZONE = 0.25;

function bendWeight(t: number, heightScale: number) {
  const clamped = Math.max(0, Math.min(1, t));
  const u = Math.max(0, (clamped - ROOT_DEADZONE) / (1 - ROOT_DEADZONE));
  // Cubic cantilever curve keeps the base and lower third visibly rooted while
  // letting only the upper stems, petals, and frond tips flex in the breeze.
  return u * u * u * heightScale;
}

function buildComponents(count: number, index: T.BufferAttribute) {
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (x: number) => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) {
      const next = parent[x];
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const idx = index.array;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = find(idx[i]);
    const b = find(idx[i + 1]);
    if (a !== b) parent[a] = b;
    const c = find(idx[i + 2]);
    if (b !== c) parent[b] = c;
  }
  return find;
}

// Compute root-anchored cantilever sway weights for a single-plant prefab
// (flowers, bushes, ferns).
// - Flowers: vertical cantilever anchored across the full bottom quarter so
//   every stalk base stays locked while multi-part petals remain welded to tops.
// - Bushes: per-leaf-card radial anchoring so woody interior/branch joints stay
//   still and only outer leaf tips flutter.
// - Ferns (Plant1): anchored at both ground base and center crown so only
//   outer arching frond tips sway.
export function attachPrefabSwayWeights(
  geometry: T.BufferGeometry,
  materialName = "",
) {
  const pos = geometry.getAttribute("position");
  if (!pos || geometry.getAttribute("swayWeight")) return;
  const count = pos.count;
  const weights = new Float32Array(count);
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumX += pos.getX(i);
    sumZ += pos.getZ(i);
  }
  const cx = sumX / Math.max(1, count);
  const cz = sumZ / Math.max(1, count);
  const span = maxY - minY;
  const index = geometry.getIndex();

  if (materialName === "Bushes" && index) {
    // Anchor each leaf card at its branch-side vertex (closest to bush core)
    // and let only the free outer tip flutter softly.
    const find = buildComponents(count, index);
    const minD = new Float32Array(count).fill(Infinity);
    const maxD = new Float32Array(count).fill(-Infinity);
    const dists = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const dx = pos.getX(i) - cx;
      const dy = pos.getY(i) - minY;
      const dz = pos.getZ(i) - cz;
      const d = Math.hypot(dx, dy * 0.75, dz);
      dists[i] = d;
      const r = find(i);
      if (d < minD[r]) minD[r] = d;
      if (d > maxD[r]) maxD[r] = d;
    }
    for (let i = 0; i < count; i++) {
      const r = find(i);
      const dSpan = maxD[r] - minD[r];
      if (dSpan <= 1e-3) continue;
      const cardT = (dists[i] - minD[r]) / dSpan;
      const heightBias =
        span > 1e-3
          ? 0.35 + 0.65 * Math.max(0, (pos.getY(i) - minY) / span)
          : 1;
      weights[i] = bendWeight(cardT, 0.36 * heightBias);
    }
  } else if (materialName === "Plant1") {
    // Ferns arch outward from a central ground crown: lock both the root height
    // and the inner crown, flexing only the outer tips of each frond.
    let maxR = 0;
    for (let i = 0; i < count; i++) {
      const r = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz);
      if (r > maxR) maxR = r;
    }
    const heightScale = Math.min(0.48, Math.max(0.22, span / 0.85));
    for (let i = 0; i < count; i++) {
      const ty = span > 1e-3 ? (pos.getY(i) - minY) / span : 0;
      const tr =
        maxR > 1e-3
          ? Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz) / maxR
          : ty;
      // Must be both clear of the soil base and out along the frond tip.
      const t = Math.min(1, ty * 0.65 + tr * 0.55) * Math.min(1, ty * 2.4);
      weights[i] = bendWeight(t, heightScale);
    }
  } else if (span > 1e-3) {
    const isStoneIvy = /Tombstone Leaves/.test(materialName);
    const heightScale = isStoneIvy
      ? Math.min(0.3, Math.max(0.18, span / 0.85))
      : Math.min(1, Math.max(0.28, span / 0.72));
    for (let i = 0; i < count; i++) {
      weights[i] = bendWeight((pos.getY(i) - minY) / span, heightScale);
    }
  }
  geometry.setAttribute("swayWeight", new T.BufferAttribute(weights, 1));
}

// Compute per-component root-anchored sway weights for batched or standalone
// foliage sectors (ground ferns, vines, tombstone ivy, tree leaf clusters).
export function attachMeshSwayWeights(
  geometry: T.BufferGeometry,
  scaleY = 1,
  materialName = "",
) {
  const pos = geometry.getAttribute("position");
  if (!pos || geometry.getAttribute("swayWeight")) return;
  const count = pos.count;
  const weights = new Float32Array(count);
  const absScaleY = Math.abs(scaleY) || 1;
  const index = geometry.getIndex();
  const color = geometry.getAttribute("color");

  const isTreeLeaves = materialName === "Tree Leaves";
  const isStoneIvy = /Tombstone Leaves/.test(materialName);
  const maxScale = isTreeLeaves ? 0.24 : isStoneIvy ? 0.3 : 0.55;

  if (!index) {
    attachPrefabSwayWeights(geometry, materialName);
    return;
  }

  const find = buildComponents(count, index);

  const minY = new Float32Array(count).fill(Infinity);
  const maxY = new Float32Array(count).fill(-Infinity);
  for (let i = 0; i < count; i++) {
    const r = find(i);
    const y = pos.getY(i) * absScaleY;
    if (y < minY[r]) minY[r] = y;
    if (y > maxY[r]) maxY[r] = y;
  }

  // Detect hanging wall vines (anchored at the top where AO is darker against stone).
  const lowAo = color ? new Float32Array(count) : null;
  const lowCnt = color ? new Uint32Array(count) : null;
  const highAo = color ? new Float32Array(count) : null;
  const highCnt = color ? new Uint32Array(count) : null;
  if (color && lowAo && lowCnt && highAo && highCnt && !isTreeLeaves) {
    for (let i = 0; i < count; i++) {
      const r = find(i);
      const span = maxY[r] - minY[r];
      if (span <= 0.45) continue;
      const t = (pos.getY(i) * absScaleY - minY[r]) / span;
      const ao = color.getX(i);
      if (t < 0.3) {
        lowAo[r] += ao;
        lowCnt[r]++;
      } else if (t > 0.7) {
        highAo[r] += ao;
        highCnt[r]++;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    const r = find(i);
    const span = maxY[r] - minY[r];
    if (span <= 1e-3) continue;
    const y = pos.getY(i) * absScaleY;
    const hanging =
      !isTreeLeaves &&
      lowAo !== null &&
      lowCnt !== null &&
      highAo !== null &&
      highCnt !== null &&
      span > 0.45 &&
      lowCnt[r] > 0 &&
      highCnt[r] > 0 &&
      highAo[r] / highCnt[r] + 0.08 < lowAo[r] / lowCnt[r];
    const t = hanging ? (maxY[r] - y) / span : (y - minY[r]) / span;
    const heightScale = Math.min(maxScale, Math.max(0.16, span / 0.8));
    weights[i] = bendWeight(t, heightScale);
  }

  geometry.setAttribute("swayWeight", new T.BufferAttribute(weights, 1));
}

const CHUNK_SIZE = 32;
const RECORD_BYTES = 24;

export type FlowerChunk = {
  mesh: T.InstancedMesh;
  maxCount: number;
  bounds: T.Box3;
  old: T.ShaderMaterial;
  next: T.ShaderMaterial;
  isFlower: boolean;
};

type RawInstance = {
  x: number;
  y: number;
  z: number;
  prefab: number;
  yaw: number;
  scale: number;
  slopeX: number;
  slopeZ: number;
  r: number;
  g: number;
  b: number;
  a: number;
};

export function parseFlowerInstances(buffer: ArrayBuffer): RawInstance[] {
  if (buffer.byteLength < 8) throw Error("Malformed flower instances");
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 4));
  if (magic !== "FLW1") throw Error("Unexpected flower instances header");
  const dv = new DataView(buffer);
  const count = dv.getUint32(4, true);
  if (8 + count * RECORD_BYTES !== buffer.byteLength)
    throw Error("Truncated flower instances");
  const out = Array.from<RawInstance>({ length: count });
  for (let i = 0; i < count; i++) {
    const o = 8 + i * RECORD_BYTES;
    out[i] = {
      x: dv.getFloat32(o, true),
      y: dv.getFloat32(o + 4, true),
      z: dv.getFloat32(o + 8, true),
      prefab: dv.getUint8(o + 12),
      yaw: (dv.getUint8(o + 13) / 255) * Math.PI * 2,
      scale: 0.4 + (dv.getUint8(o + 14) / 255) * 1.1,
      slopeX: dv.getInt8(o + 16) / 127,
      slopeZ: dv.getInt8(o + 17) / 127,
      r: dv.getUint8(o + 20),
      g: dv.getUint8(o + 21),
      b: dv.getUint8(o + 22),
      a: dv.getUint8(o + 23),
    };
  }
  return out;
}

function makeInstancedMaterial(base: T.ShaderMaterial) {
  const mat = base.clone();
  mat.name = base.name;
  mat.defines = { ...base.defines, FLOWER_INSTANCED: 1 };
  // Share uniform objects so texture upgrades & lighting updates apply automatically.
  mat.uniforms = base.uniforms;
  return mat;
}

// Expand flower_prefab_* meshes inside a loaded flowers.glb scene into spatially
// chunked InstancedMeshes with per-instance baked lighting and ground slope.
export function expandFlowerInstances(
  root: T.Group,
  buffer: ArrayBuffer,
  createEnhanced: (old: T.ShaderMaterial) => T.ShaderMaterial,
): FlowerChunk[] {
  const prefabs: T.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || !(obj.material instanceof T.ShaderMaterial))
      return;
    const match = /^(?:flower|inst)_prefab_(\d+)$/.exec(obj.name);
    if (!match) return;
    prefabs[Number(match[1])] = obj;
  });
  if (!prefabs.length) return [];

  const instances = parseFlowerInstances(buffer);
  const instancedMats = new Map<
    T.ShaderMaterial,
    { old: T.ShaderMaterial; next: T.ShaderMaterial }
  >();
  function getMaterials(baseOld: T.ShaderMaterial) {
    let pair = instancedMats.get(baseOld);
    if (!pair) {
      const baseNext = createEnhanced(baseOld);
      pair = {
        old: makeInstancedMaterial(baseOld),
        next: makeInstancedMaterial(baseNext),
      };
      instancedMats.set(baseOld, pair);
    }
    return pair;
  }

  // Group instances into spatial chunks × prefab so frustum culling and distance
  // LOD (via mesh.count) stay tight with only a few dozen draw calls.
  const chunkSize = prefabs.length > 4 ? 26 : CHUNK_SIZE;
  const buckets = new Map<string, { prefab: number; items: RawInstance[] }>();
  for (const inst of instances) {
    const prefab = inst.prefab % prefabs.length;
    const cx = Math.floor(inst.x / chunkSize);
    const cz = Math.floor(inst.z / chunkSize);
    const key = `${cx},${cz},${prefab}`;
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { prefab, items: [] }));
    bucket.items.push(inst);
  }

  const dummy = new T.Object3D();
  const chunks: FlowerChunk[] = [];

  for (const prefab of prefabs) {
    if (prefab)
      attachPrefabSwayWeights(
        prefab.geometry,
        (prefab.material as T.ShaderMaterial).name,
      );
  }

  for (const { prefab, items } of buckets.values()) {
    const src = prefabs[prefab];
    if (!src) continue;
    const { old: instOld, next: instNext } = getMaterials(
      src.material as T.ShaderMaterial,
    );

    // Deterministic stride-shuffle so reducing mesh.count for distance LOD thins
    // flowers uniformly across the chunk instead of clipping one edge.
    const n = items.length;
    for (let i = n - 1; i > 0; i--) {
      const j = ((i * 2654435761) >>> 0) % (i + 1);
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }

    const geometry = src.geometry.clone();
    const bakeArray = new Uint8Array(n * 4);
    const slopeArray = new Float32Array(n * 2);
    const bounds = new T.Box3();
    const point = new T.Vector3();

    const mesh = new T.InstancedMesh(geometry, instOld, n);
    mesh.name = `flower_chunk_${prefab}_${chunks.length}`;
    mesh.frustumCulled = false;

    for (let i = 0; i < n; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      bakeArray[i * 4] = it.r;
      bakeArray[i * 4 + 1] = it.g;
      bakeArray[i * 4 + 2] = it.b;
      bakeArray[i * 4 + 3] = it.a;
      slopeArray[i * 2] = it.slopeX;
      slopeArray[i * 2 + 1] = it.slopeZ;

      point.set(it.x, it.y, it.z);
      bounds.expandByPoint(point);
    }
    bounds.expandByVector(new T.Vector3(0.45, 0.75, 0.45));
    mesh.instanceMatrix.needsUpdate = true;

    geometry.setAttribute(
      "instanceBake",
      new T.InstancedBufferAttribute(bakeArray, 4, true),
    );
    geometry.setAttribute(
      "instanceSlope",
      new T.InstancedBufferAttribute(slopeArray, 2, false),
    );

    root.add(mesh);
    const isFlower = instOld.name === "Flowers" || instOld.name === "mat_7";
    chunks.push({
      mesh,
      maxCount: n,
      bounds,
      old: instOld,
      next: instNext,
      isFlower,
    });
  }

  for (const prefab of prefabs) {
    if (!prefab) continue;
    prefab.removeFromParent();
    prefab.geometry.dispose();
  }

  return chunks;
}
