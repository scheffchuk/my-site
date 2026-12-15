/**
 * Pure-TS asset optimizer for Hunter's Dream.
 * Operates directly on the exported assets in public/prototypes/hunters-dream/
 * (or a staging copy via --in / --out) without requiring Python or Blender.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  Logger,
  NodeIO,
  type Accessor,
  type Document,
  type Primitive,
  type TypedArray,
} from "@gltf-transform/core";
import {
  EXTMeshoptCompression,
  EXTTextureWebP,
  KHRMeshQuantization,
} from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { read as readKtx, write as writeKtx } from "ktx-parse";
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from "meshoptimizer";
import sharp from "sharp";

const WORLD_PARTS = ["horizon", "workshop", "garden", "foliage", "flowers"];
const LOD_PARTS = [
  "horizon",
  "workshop",
  "workshop-interior",
  "garden",
  "foliage",
  "flowers",
];

// Workshop building exterior architecture (facade, roof, spires, gables, doors, lamps, Doll, bath).
// Kept at 100% original geometry, full preview resolution, and full-res HD KTX2 streaming.
const WORKSHOP_BUILDING_EXTERIOR = new Set([
  "mat_50.001",
  "mat_37.001",
  "mat_39.001",
  "mat_38.001",
  "mat_35.001",
  "mat_217",
  "mat_36.001",
  "mat_142.001",
  "mat_212",
  "mat_219",
  "mat_213",
  "mat_218",
  "mat_144.001",
  "mat_145.001",
  "mat_143.001",
  "mat_239",
  "Doors 1",
  "Doors 2",
  "Glass",
  "Lamp",
  "Stone Wall",
  "House Brick Wall",
  "Stairs House",
  "mat_172.001",
  "mat_148.001",
  "Doll Stand Face",
  "Doll Stand Cloak",
  "Doll Stand Hair",
  "Doll Stand Hat",
  "Doll Stand Gloves",
  "Doll Stand Skirt",
  "Creature Bath",
  "CREATURE",
]);

// Materials kept in the upfront exterior workshop.glb shell.
const WORKSHOP_SHELL_MATS = new Set([
  ...WORKSHOP_BUILDING_EXTERIOR,
  "Stone Path Main",
  "Stone Path Small",
  "Medium Tree Top",
  "Medium Tree Bottom",
  "Tree Small",
  "Large Tree",
  'Metal "Sticks"',
  "Wooden Cross",
]);

// Hero interior workshop surfaces whose textures stay at full preview resolution.
const HERO_INTERIOR_MATS = new Set([
  "House Carpet",
  "House Flooring",
  "House Statue",
  "House Stairs",
  "House Paper Wall",
  "House Paper (Floor)",
  "House Pillers",
  "mat_52.001",
  "mat_53.001",
  "mat_54.001",
]);

// Materials kept at full geometry fidelity (Workshop exterior, trees/branches, hero focal points, sky, terrain, stairs, tombstones).
const HERO_PROTECTED_GEOM = new Set([
  ...WORKSHOP_BUILDING_EXTERIOR,
  "mat_52.001",
  "mat_53.001",
  "mat_54.001",
  "Tree Branches",
  "Large Tree",
  "Large Tree Roots",
  "Medium Tree Top",
  "Medium Tree Bottom",
  "Tree Small",
  "Tree Thin",
  "Tree Branch (Solo)",
  "Tree Stump",
  "Tree Leaves",
  "Doll",
  "Candles",
  "Metal Fence Bottom",
  "Tombstone",
  "Island",
  "Island Muddy",
  "House Stairs",
  "Stone Path Main",
  "Stone Path Small",
  "Skybox",
  "Moon",
  "Clouds",
  "Ground",
]);

// Thin tree twigs & branch-aligned leaves skip distance LOD so branches never collapse into stumps.
const NO_LOD_MATERIALS = new Set([
  "Tree Branches",
  "Large Tree",
  "Medium Tree Top",
  "Tree Small",
  "Tree Thin",
  "Tree Branch (Solo)",
  "Tree Leaves",
]);

// Wrought-iron fences simplified only with ultra-tight error bound to keep spear tips crisp.
const FENCE_MATERIALS = new Set(["Metal Fence", "Metal Fence Middle"]);

// Materials whose KTX2 HD textures are kept (Workshop exterior flagship + hero ground/Doll/stone).
const HERO_DETAIL_MATERIALS = new Set([
  ...WORKSHOP_BUILDING_EXTERIOR,
  "Stone Path Main",
  "Stone Path Small",
  "Stone Patch",
  "Tombstone",
]);

// Keep full unstripped source resolution (1024x1024 / 2048x2048) on the Workshop building exterior & Stone Wall.
// (Doll Stand Cloak is 4096x2048 -> 1 mip strip keeps it ultra-sharp at 2048x1024.)
const UNSTRIPPED_KTX2_MATERIALS = new Set(
  [...WORKSHOP_BUILDING_EXTERIOR].filter((m) => m !== "Doll Stand Cloak"),
);

// Disconnected card vegetation thinned by whole connected islands (zero UV stretch).
const VEGETATION_KEEP_RATIO: Record<string, number> = {
  Flowers: 0.24,
  mat_7: 0.24,
  Bushes: 0.3,
  Plant1: 0.32,
  Plant2: 0.32,
  Plant3: 0.32,
  "Tombstone Leaves (Field)": 0.3,
  "Tombstone Plants/Sticks": 0.32,
  "Tombstone Leaves_N": 0.32,
  "mat_66.002": 0.32,
};

// Solid background/terrain materials simplified more strongly.
const AGGRESSIVE_SOLID = new Set([
  "Rocks",
  "Rocks Small",
  "Stone Patch",
  "Stone Patch (Grassy)",
  "Island",
  "Island Muddy",
]);

function hashInt(seed: number, x: number) {
  let h = (seed ^ Math.imul(x, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

// Island-preserving subsampling via Union-Find on triangle vertex indices.
function thinConnectedIslands(
  indices: Uint32Array,
  vertexCount: number,
  keepRatio: number,
  seed: number,
): Uint32Array {
  const parent = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) parent[i] = i;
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
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3];
    const b = indices[t * 3 + 1];
    const c = indices[t * 3 + 2];
    union(a, b);
    union(b, c);
  }
  const islandKeep = new Map<number, boolean>();
  for (let t = 0; t < triCount; t++) {
    const root = find(indices[t * 3]);
    if (!islandKeep.has(root)) {
      islandKeep.set(root, hashInt(seed, root) < keepRatio);
    }
  }
  if (islandKeep.size < 10) return indices;
  const kept: number[] = [];
  for (let t = 0; t < triCount; t++) {
    if (islandKeep.get(find(indices[t * 3]))) {
      kept.push(indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]);
    }
  }
  return kept.length >= 3 ? new Uint32Array(kept) : indices;
}

function toFloatPositions(posAttr: Accessor): Float32Array {
  const arr = posAttr.getArray()!;
  if (arr instanceof Float32Array) return arr;
  const out = new Float32Array(arr.length);
  const scale = posAttr.getNormalized()
    ? arr instanceof Uint16Array
      ? 1 / 65535
      : arr instanceof Int16Array
        ? 1 / 32767
        : arr instanceof Uint8Array
          ? 1 / 255
          : 1
    : 1;
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] * scale;
  return out;
}

// Compact primitive attributes in place to only vertices referenced by newIndices,
// preserving the exact quantized TypedArray types and normalized flags.
function compactPrimitive(prim: Primitive, newIndices: Uint32Array) {
  const remap = new Int32Array(prim.getAttribute("POSITION")!.getCount()).fill(
    -1,
  );
  const used: number[] = [];
  const remapped = new Uint32Array(newIndices.length);
  for (let i = 0; i < newIndices.length; i++) {
    const oldIdx = newIndices[i];
    let nextIdx = remap[oldIdx];
    if (nextIdx < 0) {
      nextIdx = used.length;
      remap[oldIdx] = nextIdx;
      used.push(oldIdx);
    }
    remapped[i] = nextIdx;
  }
  const newCount = used.length;
  for (const semantic of prim.listSemantics()) {
    const attr = prim.getAttribute(semantic)!;
    const src = attr.getArray() as TypedArray;
    const itemSize = attr.getElementSize();
    const Ctor = src.constructor as new (n: number) => TypedArray;
    const dst = new Ctor(newCount * itemSize);
    for (let i = 0; i < newCount; i++) {
      const sBase = used[i] * itemSize;
      const dBase = i * itemSize;
      for (let c = 0; c < itemSize; c++) dst[dBase + c] = src[sBase + c];
    }
    attr.setArray(dst);
  }
  const idxAccessor = prim.getIndices()!;
  idxAccessor.setArray(
    newCount <= 65535 ? new Uint16Array(remapped) : remapped,
  );
}

function optimizePrimitiveGeometry(
  prim: Primitive,
  partName: string,
  matName: string,
  nodeName: string,
  isHinged: boolean,
) {
  const idxAccessor = prim.getIndices();
  const posAccessor = prim.getAttribute("POSITION");
  if (!idxAccessor || !posAccessor) return;
  const rawIdx = idxAccessor.getArray() as Uint16Array | Uint32Array;
  const indices =
    rawIdx instanceof Uint32Array ? rawIdx : new Uint32Array(rawIdx);
  const vertCount = posAccessor.getCount();
  if (indices.length < 180 || isHinged || HERO_PROTECTED_GEOM.has(matName))
    return;

  let next: Uint32Array = indices;
  const vegKeep = VEGETATION_KEEP_RATIO[matName];
  if (vegKeep !== undefined) {
    let seed = 17;
    for (let i = 0; i < nodeName.length; i++)
      seed = Math.imul(seed, 31) + nodeName.charCodeAt(i);
    next = thinConnectedIslands(indices, vertCount, vegKeep, seed >>> 0);
  } else if (FENCE_MATERIALS.has(matName)) {
    const targetCount = Math.max(9, Math.floor((indices.length * 0.6) / 3) * 3);
    const floatPos = toFloatPositions(posAccessor);
    const [simplified] = MeshoptSimplifier.simplify(
      indices,
      floatPos,
      3,
      targetCount,
      0.0025,
      ["LockBorder"],
    );
    if (simplified.length >= 9 && simplified.length < indices.length * 0.94) {
      next = simplified;
    }
  } else {
    const aggressive = partName === "horizon" || AGGRESSIVE_SOLID.has(matName);
    const ratio = aggressive ? 0.45 : 0.6;
    const targetError = aggressive ? 0.007 : 0.004;
    const targetCount = Math.max(
      9,
      Math.floor((indices.length * ratio) / 3) * 3,
    );
    const floatPos = toFloatPositions(posAccessor);
    const [simplified] = MeshoptSimplifier.simplify(
      indices,
      floatPos,
      3,
      targetCount,
      targetError,
      ["LockBorder"],
    );
    if (simplified.length >= 9 && simplified.length < indices.length * 0.94) {
      next = simplified;
    }
  }

  if (next !== indices && next.length < indices.length) {
    compactPrimitive(prim, next);
  }
}

async function optimizeDocumentTextures(
  doc: Document,
  previewDims: Map<string, { c?: [number, number]; n?: [number, number] }>,
  capClutter = false,
) {
  const textureRoles = new Map<
    ReturnType<Document["getRoot"]>["listTextures"] extends () => (infer T)[]
      ? T
      : never,
    {
      hero: boolean;
      flagship: boolean;
      isNormal: boolean;
      mats: Array<{ name: string; ch: "c" | "n" }>;
    }
  >();

  for (const mat of doc.getRoot().listMaterials()) {
    const name = mat.getName();
    const flagship = WORKSHOP_BUILDING_EXTERIOR.has(name);
    const hero =
      !capClutter ||
      flagship ||
      HERO_DETAIL_MATERIALS.has(name) ||
      HERO_PROTECTED_GEOM.has(name) ||
      HERO_INTERIOR_MATS.has(name) ||
      WORKSHOP_SHELL_MATS.has(name);
    const pairs: Array<
      ["c" | "n", ReturnType<typeof mat.getBaseColorTexture>]
    > = [
      ["c", mat.getBaseColorTexture()],
      ["n", mat.getNormalTexture()],
    ];
    for (const [ch, tex] of pairs) {
      if (!tex) continue;
      let role = textureRoles.get(tex);
      if (!role) {
        role = { hero: false, flagship: false, isNormal: false, mats: [] };
        textureRoles.set(tex, role);
      }
      if (hero) role.hero = true;
      if (flagship) role.flagship = true;
      if (ch === "n") role.isNormal = true;
      role.mats.push({ name, ch });
    }
  }

  for (const [tex, role] of textureRoles) {
    const img = tex.getImage();
    if (!img) continue;
    const meta = await sharp(img).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (!w || !h) continue;

    // Keep all exterior shell, hero, and flagship surfaces at full original preview resolution;
    // cap only small interior clutter props (when capClutter=true) to 256px color / 128px normal.
    const maxDim = role.hero ? Math.max(w, h) : role.isNormal ? 128 : 256;
    let pipe = sharp(img);
    let outW = w;
    let outH = h;
    if (Math.max(w, h) > maxDim) {
      pipe = pipe.resize({
        width: maxDim,
        height: maxDim,
        fit: "inside",
        withoutEnlargement: true,
      });
      const scale = maxDim / Math.max(w, h);
      outW = Math.max(1, Math.round(w * scale));
      outH = Math.max(1, Math.round(h * scale));
    }
    const encoded = await pipe
      .webp({
        quality: role.flagship
          ? role.isNormal
            ? 90
            : 88
          : role.isNormal
            ? 80
            : 74,
        effort: 6,
        alphaQuality: 92,
      })
      .toBuffer();

    if (encoded.byteLength < img.byteLength || outW !== w || outH !== h) {
      tex.setImage(new Uint8Array(encoded));
      tex.setMimeType("image/webp");
    }
    const finalMeta = await sharp(tex.getImage()!).metadata();
    const fw = finalMeta.width ?? outW;
    const fh = finalMeta.height ?? outH;
    for (const { name, ch } of role.mats) {
      let entry = previewDims.get(name);
      if (!entry) previewDims.set(name, (entry = {}));
      entry[ch] = [fw, fh];
    }
  }
}

function buildLodEntries(
  doc: Document,
  out: Array<{ id: number; count: number; blob: Uint8Array }>,
) {
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName();
    if (!name.startsWith("main_")) continue;
    const id = Number(name.slice(5));
    if (!Number.isInteger(id)) continue;
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prim = mesh.listPrimitives()[0];
    if (!prim) continue;
    const idxAttr = prim.getIndices();
    const posAttr = prim.getAttribute("POSITION");
    if (!idxAttr || !posAttr) continue;
    const count = idxAttr.getCount();
    if (count < 900) continue;

    const rawIdx = idxAttr.getArray() as Uint16Array | Uint32Array;
    const indices =
      rawIdx instanceof Uint32Array ? rawIdx : new Uint32Array(rawIdx);
    const vertCount = posAttr.getCount();
    const matName = prim.getMaterial()?.getName() ?? "";
    if (NO_LOD_MATERIALS.has(matName)) continue;

    let low: Uint32Array;
    if (VEGETATION_KEEP_RATIO[matName] !== undefined) {
      low = thinConnectedIslands(
        indices,
        vertCount,
        matName === "Flowers" || matName === "mat_7" ? 0.36 : 0.48,
        id,
      );
    } else {
      const floatPos = toFloatPositions(posAttr);
      const target = Math.max(9, Math.floor((count * 0.34) / 3) * 3);
      const [dest] = MeshoptSimplifier.simplify(
        indices,
        floatPos,
        3,
        target,
        0.006,
        ["LockBorder"],
      );
      low = dest;
    }

    if (low.length < 9 || low.length > count * 0.82) continue;
    // Reject any LOD that stretches a triangle edge far beyond the source mesh.
    const pos = toFloatPositions(posAttr);
    const maxEdge = (arr: Uint32Array) => {
      let m = 0;
      for (let i = 0; i < arr.length; i += 3) {
        const a = arr[i] * 3,
          b = arr[i + 1] * 3,
          c = arr[i + 2] * 3;
        const d1 = Math.hypot(
          pos[a] - pos[b],
          pos[a + 1] - pos[b + 1],
          pos[a + 2] - pos[b + 2],
        );
        const d2 = Math.hypot(
          pos[b] - pos[c],
          pos[b + 1] - pos[c + 1],
          pos[b + 2] - pos[c + 2],
        );
        const d3 = Math.hypot(
          pos[c] - pos[a],
          pos[c + 1] - pos[a + 1],
          pos[c + 2] - pos[a + 2],
        );
        if (d1 > m) m = d1;
        if (d2 > m) m = d2;
        if (d3 > m) m = d3;
      }
      return m;
    };
    const origMax = maxEdge(indices);
    if (maxEdge(low) > Math.max(origMax * 1.8, 0.08)) continue;
    const lowBytes = new Uint8Array(low.buffer, low.byteOffset, low.byteLength);
    const blob = MeshoptEncoder.encodeIndexBuffer(lowBytes, low.length, 4);
    out.push({ id, count: low.length, blob });
  }
}

async function optimizeFinishBin(srcPath: string, dstPath: string) {
  const raw = gunzipSync(readFileSync(srcPath));
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const headerLen = dv.getUint32(0, true);
  const entries = JSON.parse(
    new TextDecoder().decode(raw.subarray(4, 4 + headerLen)),
  ) as Array<{
    names: string[];
    width: number;
    height: number;
    center: number;
    depth: number;
    byteLength?: number;
    format?: string;
  }>;

  if (entries[0]?.format === "webp") {
    writeFileSync(dstPath, readFileSync(srcPath));
    return {
      maps: entries.length,
      heightMaps: entries.filter((e) => e.depth > 0).length,
    };
  }

  let offset = 4 + headerLen;
  const outHeader: Array<{
    names: string[];
    width: number;
    height: number;
    center: number;
    depth: number;
    byteLength: number;
    format: "webp";
  }> = [];
  const chunks: Buffer[] = [];

  for (const e of entries) {
    const ch = e.depth ? 2 : 1;
    const len = e.width * e.height * ch;
    const pixels = raw.subarray(offset, offset + len);
    offset += len;

    // Pack into RGB so VP8L nearLossless keeps R (mask) and G (height) independent.
    const rgb = Buffer.allocUnsafe(e.width * e.height * 3);
    if (ch === 2) {
      for (
        let i = 0, p = 0, o = 0;
        i < e.width * e.height;
        i++, p += 2, o += 3
      ) {
        rgb[o] = pixels[p];
        rgb[o + 1] = pixels[p + 1];
        rgb[o + 2] = 0;
      }
    } else {
      for (let i = 0, o = 0; i < e.width * e.height; i++, o += 3) {
        const v = pixels[i];
        rgb[o] = v;
        rgb[o + 1] = v;
        rgb[o + 2] = v;
      }
    }

    const maxDim = e.depth ? 512 : 256;
    let pipe = sharp(rgb, {
      raw: { width: e.width, height: e.height, channels: 3 },
    });
    let outW = e.width;
    let outH = e.height;
    if (Math.max(e.width, e.height) > maxDim) {
      pipe = pipe.resize({
        width: maxDim,
        height: maxDim,
        fit: "inside",
        withoutEnlargement: true,
      });
      const scale = maxDim / Math.max(e.width, e.height);
      outW = Math.max(1, Math.round(e.width * scale));
      outH = Math.max(1, Math.round(e.height * scale));
    }

    const webp = await pipe
      .webp({
        nearLossless: true,
        quality: e.depth ? 68 : 50,
        effort: 6,
      })
      .toBuffer();

    outHeader.push({
      names: e.names,
      width: outW,
      height: outH,
      center: e.center,
      depth: e.depth,
      byteLength: webp.byteLength,
      format: "webp",
    });
    chunks.push(webp);
  }

  const headerBytes = Buffer.from(JSON.stringify(outHeader));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32LE(headerBytes.byteLength, 0);
  const payload = Buffer.concat([prefix, headerBytes, ...chunks]);
  writeFileSync(dstPath, gzipSync(payload, { level: 6 }));
  return {
    maps: outHeader.length,
    heightMaps: outHeader.filter((e) => e.depth > 0).length,
  };
}

function optimizeDetailKtx2(
  srcDir: string,
  dstDir: string,
  previewDims: Map<string, { c?: [number, number]; n?: [number, number] }>,
) {
  const srcDetail = join(srcDir, "detail");
  const dstDetail = join(dstDir, "detail");
  mkdirSync(dstDetail, { recursive: true });
  const srcIndex = JSON.parse(
    readFileSync(join(srcDetail, "index.json"), "utf8"),
  ) as Record<string, { c?: number; n?: number }>;

  // Map each KTX2 file id to the hero materials that reference it.
  const idUsage = new Map<
    number,
    { channel: "c" | "n"; mats: string[]; keepFullRes: boolean }
  >();
  for (const [mat, channels] of Object.entries(srcIndex)) {
    if (!HERO_DETAIL_MATERIALS.has(mat)) continue;
    for (const ch of ["c", "n"] as const) {
      const id = channels[ch];
      if (id === undefined) continue;
      let entry = idUsage.get(id);
      if (!entry) {
        entry = { channel: ch, mats: [], keepFullRes: false };
        idUsage.set(id, entry);
      }
      entry.mats.push(mat);
      if (UNSTRIPPED_KTX2_MATERIALS.has(mat)) entry.keepFullRes = true;
    }
  }

  const keptIds = new Map<number, number>();
  let totalBytes = 0;

  for (const [oldId, usage] of idUsage) {
    const filePath = join(srcDetail, `${oldId}.ktx2`);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath);
    const ktx = readKtx(raw);

    // Strip top mip level on >1024px maps unless explicitly preserved.
    let targetW = ktx.pixelWidth;
    let targetH = ktx.pixelHeight;
    let stripTop = false;
    if (
      !usage.keepFullRes &&
      Math.max(targetW, targetH) > 1024 &&
      ktx.levels.length > 1
    ) {
      targetW = Math.max(1, targetW >> 1);
      targetH = Math.max(1, targetH >> 1);
      stripTop = true;
    }

    // Only keep this KTX2 if it is strictly sharper than at least one hero material's preview.
    const beatsPreview = usage.mats.some((mat) => {
      const prev = previewDims.get(mat)?.[usage.channel];
      if (!prev) return true;
      return targetW > prev[0] || targetH > prev[1];
    });
    if (!beatsPreview) continue;

    let outBytes: Uint8Array;
    if (stripTop) {
      ktx.levels.shift();
      // ktx-parse writes the header count separately from the level index.
      ktx.levelCount = ktx.levels.length;
      ktx.pixelWidth = targetW;
      ktx.pixelHeight = targetH;
      outBytes = writeKtx(ktx);
    } else {
      outBytes = raw;
    }

    const newId = keptIds.size;
    keptIds.set(oldId, newId);
    writeFileSync(join(dstDetail, `${newId}.ktx2`), outBytes);
    totalBytes += outBytes.byteLength;
  }

  const nextIndex: Record<string, { c?: number; n?: number }> = {};
  for (const [mat, channels] of Object.entries(srcIndex)) {
    const next: { c?: number; n?: number } = {};
    for (const ch of ["c", "n"] as const) {
      const oldId = channels[ch];
      if (oldId !== undefined && keptIds.has(oldId)) {
        next[ch] = keptIds.get(oldId);
      }
    }
    if (next.c !== undefined || next.n !== undefined) nextIndex[mat] = next;
  }

  writeFileSync(join(dstDetail, "index.json"), JSON.stringify(nextIndex));
  return { count: keptIds.size, bytes: totalBytes };
}

async function optimizeBootGlb(io: NodeIO, srcPath: string, dstPath: string) {
  const doc = await io.read(srcPath);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute("POSITION");
      if (!idx || !pos) continue;
      const raw = idx.getArray() as Uint16Array | Uint32Array;
      const u32 = raw instanceof Uint32Array ? raw : new Uint32Array(raw);
      const target = Math.max(300, Math.floor((u32.length * 0.28) / 3) * 3);
      const [simplified] = MeshoptSimplifier.simplify(
        u32,
        toFloatPositions(pos),
        3,
        target,
        0.008,
      );
      if (simplified.length >= 300 && simplified.length < u32.length) {
        compactPrimitive(prim, simplified);
      }
    }
  }
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    const isNormal = tex.getName().toLowerCase().includes("normal");
    const webp = await sharp(img)
      .resize({
        width: 512,
        height: 512,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: isNormal ? 84 : 78, effort: 6 })
      .toBuffer();
    tex.setImage(new Uint8Array(webp));
    tex.setMimeType("image/webp");
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.FILTER,
    });
  await doc.transform(prune());
  mkdirSync(resolve(dstPath, ".."), { recursive: true });
  await io.write(dstPath, doc);
}

function dirSize(dir: string): number {
  let sum = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    sum += entry.isDirectory() ? dirSize(p) : statSync(p).size;
  }
  return sum;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const lodOnly = args.includes("--lod-only");
  const srcDir = resolve(flag("--in") ?? "public/prototypes/hunters-dream");
  const outArg = flag("--out");
  const inPlace = !outArg || resolve(outArg) === srcDir;
  const stageDir = inPlace
    ? resolve(srcDir, "..", `.hunters-dream-opt-${process.pid}`)
    : resolve(outArg);

  await Promise.all([
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
    MeshoptSimplifier.ready,
  ]);
  const io = new NodeIO()
    .registerExtensions([
      EXTMeshoptCompression,
      KHRMeshQuantization,
      EXTTextureWebP,
    ])
    .registerDependencies({
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder,
    });

  if (lodOnly) {
    const lodEntries: Array<{ id: number; count: number; blob: Uint8Array }> =
      [];
    for (const part of LOD_PARTS) {
      const glbPath = join(srcDir, `${part}.glb`);
      if (!existsSync(glbPath)) continue;
      const doc = await io.read(glbPath);
      buildLodEntries(doc, lodEntries);
    }
    lodEntries.sort((a, b) => a.id - b.id);
    const lodChunks: Buffer[] = [];
    for (const entry of lodEntries) {
      const head = Buffer.alloc(12);
      head.writeUInt32LE(entry.id, 0);
      head.writeUInt32LE(entry.count, 4);
      head.writeUInt32LE(entry.blob.byteLength, 8);
      lodChunks.push(head, Buffer.from(entry.blob));
    }
    const lodBuf = gzipSync(Buffer.concat(lodChunks), { level: 6 });
    writeFileSync(join(srcDir, "lod.bin"), lodBuf);
    console.log(
      `Rebuilt lod.bin (${(lodBuf.byteLength / 1e6).toFixed(2)}MB, ${lodEntries.length} sectors matched to current GLBs)`,
    );
    return;
  }

  const beforeTotal = dirSize(srcDir);
  mkdirSync(stageDir, { recursive: true });

  // Copy untouched binary/static support files.
  for (const keep of [
    "basis",
    "grain.bin",
    "ground.bin",
    "radiance.bin",
    "surface.bin",
  ]) {
    const src = join(srcDir, keep);
    if (existsSync(src)) cpSync(src, join(stageDir, keep), { recursive: true });
  }
  for (const thumb of ["dark.png", "light.png"]) {
    const src = join(srcDir, thumb);
    if (!existsSync(src)) continue;
    const compressed = await sharp(src)
      .png({ palette: true, quality: 85, compressionLevel: 9 })
      .toBuffer();
    writeFileSync(join(stageDir, thumb), compressed);
  }

  const previewDims = new Map<
    string,
    { c?: [number, number]; n?: [number, number] }
  >();
  const lodEntries: Array<{ id: number; count: number; blob: Uint8Array }> = [];

  for (const part of WORLD_PARTS) {
    const srcGlb = join(srcDir, `${part}.glb`);
    const dstGlb = join(stageDir, `${part}.glb`);
    const beforeSize = statSync(srcGlb).size;
    const doc = await io.read(srcGlb);
    doc.setLogger(new Logger(Logger.Verbosity.ERROR));

    const hingedMeshes = new Set<object>();
    for (const node of doc.getRoot().listNodes()) {
      if (typeof node.getExtras().openAngle === "number") {
        const mark = (n: typeof node) => {
          const m = n.getMesh();
          if (m) hingedMeshes.add(m);
          for (const c of n.listChildren()) mark(c);
        };
        mark(node);
      }
    }

    let beforeTris = 0;
    let afterTris = 0;
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const isHinged = hingedMeshes.has(mesh);
      for (const prim of mesh.listPrimitives()) {
        const idx = prim.getIndices();
        if (idx) beforeTris += idx.getCount() / 3;
        optimizePrimitiveGeometry(
          prim,
          part,
          prim.getMaterial()?.getName() ?? "",
          node.getName(),
          isHinged,
        );
        if (idx) afterTris += idx.getCount() / 3;
      }
    }

    // Keep original KHR_mesh_quantization node transforms intact (do not double-quantize).
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTTextureWebP).setRequired(true);
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({
        method: EXTMeshoptCompression.EncoderMethod.FILTER,
      });
    if (part === "workshop") {
      // Split workshop FIRST into exterior shell (full texture res) + interior props (clutter capped, loaded on demand).
      const isInteriorNode = (
        node: ReturnType<
          Document["getRoot"]
        >["listNodes"] extends () => (infer N)[]
          ? N
          : never,
      ) => {
        const mesh = node.getMesh();
        if (!mesh) return false;
        const prim = mesh.listPrimitives()[0];
        if (!prim) return false;
        const matName = prim.getMaterial()?.getName() ?? "";
        if (WORKSHOP_SHELL_MATS.has(matName)) return false;
        const pos = prim.getAttribute("POSITION");
        if (!pos) return false;
        const arr = pos.getArray()!;
        const norm = pos.getNormalized();
        const t = node.getTranslation();
        const s = node.getScale();
        let x0 = Infinity,
          x1 = -Infinity,
          y0 = Infinity,
          y1 = -Infinity,
          z0 = Infinity,
          z1 = -Infinity;
        for (let i = 0; i < arr.length; i += 3) {
          const wx = t[0] + (norm ? arr[i] / 65535 : arr[i]) * s[0];
          const wy = t[1] + (norm ? arr[i + 1] / 65535 : arr[i + 1]) * s[1];
          const wz = t[2] + (norm ? arr[i + 2] / 65535 : arr[i + 2]) * s[2];
          if (wx < x0) x0 = wx;
          if (wx > x1) x1 = wx;
          if (wy < y0) y0 = wy;
          if (wy > y1) y1 = wy;
          if (wz < z0) z0 = wz;
          if (wz > z1) z1 = wz;
        }
        return (
          x0 >= -6.5 &&
          x1 <= 7.5 &&
          y0 >= 42.5 &&
          y1 <= 52.5 &&
          z0 >= -29.5 &&
          z1 <= -7.5
        );
      };
      const combinedBytes = await io.writeBinary(doc);
      const interiorDoc = await io.readBinary(combinedBytes);
      interiorDoc.setLogger(new Logger(Logger.Verbosity.ERROR));

      for (const n of doc.getRoot().listNodes().slice()) {
        if (isInteriorNode(n)) {
          const m = n.getMesh();
          n.dispose();
          m?.dispose();
        }
      }
      for (const n of interiorDoc.getRoot().listNodes().slice()) {
        if (!isInteriorNode(n)) {
          const m = n.getMesh();
          n.dispose();
          m?.dispose();
        }
      }
      await doc.transform(prune({ keepAttributes: true, keepIndices: true }));
      await interiorDoc.transform(
        prune({ keepAttributes: true, keepIndices: true }),
      );
      await optimizeDocumentTextures(doc, previewDims, false);
      await optimizeDocumentTextures(interiorDoc, previewDims, true);
      for (const target of [doc, interiorDoc]) {
        target.createExtension(KHRMeshQuantization).setRequired(true);
        target.createExtension(EXTTextureWebP).setRequired(true);
        target
          .createExtension(EXTMeshoptCompression)
          .setRequired(true)
          .setEncoderOptions({
            method: EXTMeshoptCompression.EncoderMethod.FILTER,
          });
        await target.transform(
          prune({ keepAttributes: true, keepIndices: true }),
        );
      }
      const dstInterior = join(stageDir, "workshop-interior.glb");
      await io.write(dstGlb, doc);
      await io.write(dstInterior, interiorDoc);
      buildLodEntries(await io.read(dstGlb), lodEntries);
      buildLodEntries(await io.read(dstInterior), lodEntries);
      const shellMB = (statSync(dstGlb).size / 1e6).toFixed(2);
      const intMB = (statSync(dstInterior).size / 1e6).toFixed(2);
      console.log(
        `${"workshop.glb".padEnd(14)} ${(beforeSize / 1e6).toFixed(2)}MB -> ${shellMB}MB (shell) + ${intMB}MB (interior)  tris: ${Math.round(beforeTris).toLocaleString()} -> ${Math.round(afterTris).toLocaleString()}`,
      );
      continue;
    }
    await optimizeDocumentTextures(doc, previewDims, false);
    await doc.transform(prune({ keepAttributes: true, keepIndices: true }));
    await io.write(dstGlb, doc);
    // Build lod.bin from the final written GLB vertex order so indices match 1:1.
    const writtenDoc = await io.read(dstGlb);
    buildLodEntries(writtenDoc, lodEntries);
    const afterSize = statSync(dstGlb).size;
    console.log(
      `${(part + ".glb").padEnd(14)} ${(beforeSize / 1e6).toFixed(2)}MB -> ${(afterSize / 1e6).toFixed(2)}MB  tris: ${Math.round(beforeTris).toLocaleString()} -> ${Math.round(afterTris).toLocaleString()}`,
    );
  }

  // Write regenerated lod.bin matched to optimized vertex buffers.
  lodEntries.sort((a, b) => a.id - b.id);
  const lodChunks: Buffer[] = [];
  for (const entry of lodEntries) {
    const head = Buffer.alloc(12);
    head.writeUInt32LE(entry.id, 0);
    head.writeUInt32LE(entry.count, 4);
    head.writeUInt32LE(entry.blob.byteLength, 8);
    lodChunks.push(head, Buffer.from(entry.blob));
  }
  const lodBuf = gzipSync(Buffer.concat(lodChunks), { level: 6 });
  writeFileSync(join(stageDir, "lod.bin"), lodBuf);
  console.log(
    `lod.bin        ${(statSync(join(srcDir, "lod.bin")).size / 1e6).toFixed(2)}MB -> ${(lodBuf.byteLength / 1e6).toFixed(2)}MB  (${lodEntries.length} sectors)`,
  );

  // Optimize detail/*.ktx2 (hero-only, mip-stripped, strictly sharper than previews).
  const ktxResult = optimizeDetailKtx2(srcDir, stageDir, previewDims);
  console.log(
    `detail/*.ktx2  ${(dirSize(join(srcDir, "detail")) / 1e6).toFixed(2)}MB -> ${(ktxResult.bytes / 1e6).toFixed(2)}MB  (${ktxResult.count} hero maps)`,
  );

  // Re-encode finish.bin as near-lossless WebP frames.
  const finishInfo = await optimizeFinishBin(
    join(srcDir, "finish.bin"),
    join(stageDir, "finish.bin"),
  );
  console.log(
    `finish.bin     ${(statSync(join(srcDir, "finish.bin")).size / 1e6).toFixed(2)}MB -> ${(statSync(join(stageDir, "finish.bin")).size / 1e6).toFixed(2)}MB  (${finishInfo.maps} maps, ${finishInfo.heightMaps} height)`,
  );

  // Optimize bodycam/boot.glb.
  const srcBoot = join(srcDir, "bodycam", "boot.glb");
  const dstBoot = join(stageDir, "bodycam", "boot.glb");
  if (existsSync(srcBoot)) {
    await optimizeBootGlb(io, srcBoot, dstBoot);
    console.log(
      `boot.glb       ${(statSync(srcBoot).size / 1e6).toFixed(2)}MB -> ${(statSync(dstBoot).size / 1e6).toFixed(2)}MB`,
    );
  }

  const afterTotal = dirSize(stageDir);
  console.log(
    `\nTOTAL (${basename(srcDir)}): ${(beforeTotal / 1e6).toFixed(2)}MB -> ${(afterTotal / 1e6).toFixed(2)}MB (-${((1 - afterTotal / beforeTotal) * 100).toFixed(1)}%)`,
  );

  if (inPlace) {
    rmSync(srcDir, { recursive: true, force: true });
    cpSync(stageDir, srcDir, { recursive: true });
    rmSync(stageDir, { recursive: true, force: true });
    console.log(`Updated ${srcDir} in place.`);
  } else {
    console.log(`Staged output in ${stageDir}.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
