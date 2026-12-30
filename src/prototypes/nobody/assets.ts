import type {
  HairStrandsAsset,
  HeadMeshAsset,
  HeadMeta,
  MouthMeshAsset,
  NobodyAssets,
  ShirtMeshAsset,
} from "./types";

const ASSET_BASE = "/prototypes/nobody";

function computeSmoothNormals(
  positions: Float32Array,
  indices: Uint32Array,
  vertexCount: number,
): Float32Array<ArrayBuffer> {
  const normals = new Float32Array(new ArrayBuffer(vertexCount * 12));
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const abx = positions[ib] - positions[ia];
    const aby = positions[ib + 1] - positions[ia + 1];
    const abz = positions[ib + 2] - positions[ia + 2];

    const acx = positions[ic] - positions[ia];
    const acy = positions[ic + 1] - positions[ia + 1];
    const acz = positions[ic + 2] - positions[ia + 2];

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;
    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;
    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
  }

  for (let i = 0; i < vertexCount; i++) {
    const o = i * 3;
    const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
    if (len > 1e-8) {
      normals[o] /= len;
      normals[o + 1] /= len;
      normals[o + 2] /= len;
    } else {
      normals[o] = 0;
      normals[o + 1] = 0;
      normals[o + 2] = 1;
    }
  }
  return normals;
}

function computeSmoothTangents(
  positions: Float32Array,
  normals: Float32Array,
  uvs: Float32Array,
  indices: Uint32Array,
  vertexCount: number,
): Float32Array<ArrayBuffer> {
  const tan1 = new Float32Array(vertexCount * 3);
  const tan2 = new Float32Array(vertexCount * 3);

  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i];
    const i1 = indices[i + 1];
    const i2 = indices[i + 2];

    const x1 = positions[i1 * 3] - positions[i0 * 3];
    const y1 = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
    const z1 = positions[i1 * 3 + 2] - positions[i0 * 3 + 2];
    const x2 = positions[i2 * 3] - positions[i0 * 3];
    const y2 = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
    const z2 = positions[i2 * 3 + 2] - positions[i0 * 3 + 2];

    const s1 = uvs[i1 * 2] - uvs[i0 * 2];
    const t1 = uvs[i1 * 2 + 1] - uvs[i0 * 2 + 1];
    const s2 = uvs[i2 * 2] - uvs[i0 * 2];
    const t2 = uvs[i2 * 2 + 1] - uvs[i0 * 2 + 1];

    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-11) continue;
    const inv = 1 / det;

    const sx = (t2 * x1 - t1 * x2) * inv;
    const sy = (t2 * y1 - t1 * y2) * inv;
    const sz = (t2 * z1 - t1 * z2) * inv;
    const tx = (s1 * x2 - s2 * x1) * inv;
    const ty = (s1 * y2 - s2 * y1) * inv;
    const tz = (s1 * z2 - s2 * z1) * inv;

    const o0 = i0 * 3;
    const o1 = i1 * 3;
    const o2 = i2 * 3;
    tan1[o0] += sx;
    tan1[o0 + 1] += sy;
    tan1[o0 + 2] += sz;
    tan2[o0] += tx;
    tan2[o0 + 1] += ty;
    tan2[o0 + 2] += tz;
    tan1[o1] += sx;
    tan1[o1 + 1] += sy;
    tan1[o1 + 2] += sz;
    tan2[o1] += tx;
    tan2[o1 + 1] += ty;
    tan2[o1 + 2] += tz;
    tan1[o2] += sx;
    tan1[o2 + 1] += sy;
    tan1[o2 + 2] += sz;
    tan2[o2] += tx;
    tan2[o2 + 1] += ty;
    tan2[o2 + 2] += tz;
  }

  const out = new Float32Array(new ArrayBuffer(vertexCount * 16));
  for (let i = 0; i < vertexCount; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    const nx = normals[o3];
    const ny = normals[o3 + 1];
    const nz = normals[o3 + 2];
    const tx = tan1[o3];
    const ty = tan1[o3 + 1];
    const tz = tan1[o3 + 2];
    const ndt = nx * tx + ny * ty + nz * tz;
    let ox = tx - nx * ndt;
    let oy = ty - ny * ndt;
    let oz = tz - nz * ndt;
    const len = Math.hypot(ox, oy, oz);
    if (len > 1e-7) {
      ox /= len;
      oy /= len;
      oz /= len;
    } else {
      ox = 1;
      oy = 0;
      oz = 0;
    }
    const cx = ny * tz - nz * ty;
    const cy = nz * tx - nx * tz;
    const cz = nx * ty - ny * tx;
    const w =
      cx * tan2[o3] + cy * tan2[o3 + 1] + cz * tan2[o3 + 2] < 0 ? -1 : 1;
    out[o4] = ox;
    out[o4 + 1] = oy;
    out[o4 + 2] = oz;
    out[o4 + 3] = w;
  }
  return out;
}

function parseHeadBin(buffer: ArrayBuffer): HeadMeshAsset {
  const dv = new DataView(buffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x44414548) {
    throw new Error("Invalid head.bin header");
  }
  const metaLen = dv.getUint32(4, true);
  const metaText = new TextDecoder().decode(new Uint8Array(buffer, 8, metaLen));
  const meta = JSON.parse(metaText) as HeadMeta;
  const nv = meta.vertexCount;
  const ni = meta.indexCount;
  const metaPadded = Math.ceil(metaLen / 4) * 4;

  const pos58 = new Float32Array(new ArrayBuffer(nv * 12));
  const delta8 = new Float32Array(new ArrayBuffer(nv * 12));
  const delta24 = new Float32Array(new ArrayBuffer(nv * 12));
  const delta90 = new Float32Array(new ArrayBuffer(nv * 12));
  const deltaBlink = new Float32Array(new ArrayBuffer(nv * 12));
  const uvs = new Float32Array(new ArrayBuffer(nv * 8));
  const metaAttrs = new Float32Array(new ArrayBuffer(nv * 16));

  const pos8 = new Float32Array(nv * 3);
  const pos24 = new Float32Array(nv * 3);
  const pos90 = new Float32Array(nv * 3);

  let off = 8 + metaPadded;
  const SCALE = 1e-5;
  for (let i = 0; i < nv; i++) {
    const o3 = i * 3;
    const x = dv.getFloat32(off, true);
    const y = dv.getFloat32(off + 4, true);
    const z = dv.getFloat32(off + 8, true);
    pos58[o3] = x;
    pos58[o3 + 1] = y;
    pos58[o3 + 2] = z;

    const d8x = dv.getInt16(off + 12, true) * SCALE;
    const d8y = dv.getInt16(off + 14, true) * SCALE;
    const d8z = dv.getInt16(off + 16, true) * SCALE;
    delta8[o3] = d8x;
    delta8[o3 + 1] = d8y;
    delta8[o3 + 2] = d8z;
    pos8[o3] = x + d8x;
    pos8[o3 + 1] = y + d8y;
    pos8[o3 + 2] = z + d8z;

    const d24x = dv.getInt16(off + 18, true) * SCALE;
    const d24y = dv.getInt16(off + 20, true) * SCALE;
    const d24z = dv.getInt16(off + 22, true) * SCALE;
    delta24[o3] = d24x;
    delta24[o3 + 1] = d24y;
    delta24[o3 + 2] = d24z;
    pos24[o3] = x + d24x;
    pos24[o3 + 1] = y + d24y;
    pos24[o3 + 2] = z + d24z;

    const d90x = dv.getInt16(off + 24, true) * SCALE;
    const d90y = dv.getInt16(off + 26, true) * SCALE;
    const d90z = dv.getInt16(off + 28, true) * SCALE;
    delta90[o3] = d90x;
    delta90[o3 + 1] = d90y;
    delta90[o3 + 2] = d90z;
    pos90[o3] = x + d90x;
    pos90[o3 + 1] = y + d90y;
    pos90[o3 + 2] = z + d90z;

    deltaBlink[o3] = dv.getInt16(off + 30, true) * SCALE;
    deltaBlink[o3 + 1] = dv.getInt16(off + 32, true) * SCALE;
    deltaBlink[o3 + 2] = dv.getInt16(off + 34, true) * SCALE;

    uvs[i * 2] = dv.getUint16(off + 36, true) / 65535;
    uvs[i * 2 + 1] = dv.getUint16(off + 38, true) / 65535;

    const o4 = i * 4;
    metaAttrs[o4] = dv.getUint8(off + 40);
    metaAttrs[o4 + 1] = dv.getUint8(off + 41) / 255;
    metaAttrs[o4 + 2] = dv.getUint8(off + 42) / 255;
    metaAttrs[o4 + 3] = dv.getUint8(off + 43) / 255;
    off += 44;
  }

  const indices = new Uint32Array(new ArrayBuffer(ni * 4));
  for (let i = 0; i < ni; i++) {
    indices[i] = dv.getUint16(off, true);
    off += 2;
  }

  const norm58 = computeSmoothNormals(pos58, indices, nv);
  const norm8 = computeSmoothNormals(pos8, indices, nv);
  const norm24 = computeSmoothNormals(pos24, indices, nv);
  const norm90 = computeSmoothNormals(pos90, indices, nv);
  const tan58 = computeSmoothTangents(pos58, norm58, uvs, indices, nv);

  const normDelta8 = new Float32Array(new ArrayBuffer(nv * 12));
  const normDelta24 = new Float32Array(new ArrayBuffer(nv * 12));
  const normDelta90 = new Float32Array(new ArrayBuffer(nv * 12));
  for (let i = 0; i < nv * 3; i++) {
    normDelta8[i] = norm8[i] - norm58[i];
    normDelta24[i] = norm24[i] - norm58[i];
    normDelta90[i] = norm90[i] - norm58[i];
  }

  const gpuBaseData = new Float32Array(new ArrayBuffer(nv * 40 * 4));
  for (let i = 0; i < nv; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    const g = i * 40;
    gpuBaseData[g] = pos58[o3];
    gpuBaseData[g + 1] = pos58[o3 + 1];
    gpuBaseData[g + 2] = pos58[o3 + 2];
    gpuBaseData[g + 3] = uvs[i * 2];

    gpuBaseData[g + 4] = norm58[o3];
    gpuBaseData[g + 5] = norm58[o3 + 1];
    gpuBaseData[g + 6] = norm58[o3 + 2];
    gpuBaseData[g + 7] = uvs[i * 2 + 1];

    gpuBaseData[g + 8] = delta8[o3];
    gpuBaseData[g + 9] = delta8[o3 + 1];
    gpuBaseData[g + 10] = delta8[o3 + 2];
    gpuBaseData[g + 11] = metaAttrs[o4];

    gpuBaseData[g + 12] = delta24[o3];
    gpuBaseData[g + 13] = delta24[o3 + 1];
    gpuBaseData[g + 14] = delta24[o3 + 2];
    gpuBaseData[g + 15] = metaAttrs[o4 + 1];

    gpuBaseData[g + 16] = delta90[o3];
    gpuBaseData[g + 17] = delta90[o3 + 1];
    gpuBaseData[g + 18] = delta90[o3 + 2];
    gpuBaseData[g + 19] = metaAttrs[o4 + 2];

    gpuBaseData[g + 20] = deltaBlink[o3];
    gpuBaseData[g + 21] = deltaBlink[o3 + 1];
    gpuBaseData[g + 22] = deltaBlink[o3 + 2];
    gpuBaseData[g + 23] = metaAttrs[o4 + 3];

    gpuBaseData[g + 24] = normDelta8[o3];
    gpuBaseData[g + 25] = normDelta8[o3 + 1];
    gpuBaseData[g + 26] = normDelta8[o3 + 2];
    gpuBaseData[g + 27] = 0;

    gpuBaseData[g + 28] = normDelta24[o3];
    gpuBaseData[g + 29] = normDelta24[o3 + 1];
    gpuBaseData[g + 30] = normDelta24[o3 + 2];
    gpuBaseData[g + 31] = 0;

    gpuBaseData[g + 32] = normDelta90[o3];
    gpuBaseData[g + 33] = normDelta90[o3 + 1];
    gpuBaseData[g + 34] = normDelta90[o3 + 2];
    gpuBaseData[g + 35] = 0;

    gpuBaseData[g + 36] = tan58[o4];
    gpuBaseData[g + 37] = tan58[o4 + 1];
    gpuBaseData[g + 38] = tan58[o4 + 2];
    gpuBaseData[g + 39] = tan58[o4 + 3];
  }

  return {
    meta,
    vertexCount: nv,
    indexCount: ni,
    indices,
    gpuBaseData,
    pos58,
    delta8,
    delta24,
    delta90,
    deltaBlink,
    norm58,
    normDelta8,
    normDelta24,
    normDelta90,
    uvs,
    metaAttrs,
  };
}

function parseShirtBin(buffer: ArrayBuffer): ShirtMeshAsset {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x54524853) {
    throw new Error("Invalid shirt.bin header");
  }
  const nv = dv.getUint32(4, true);
  const ni = dv.getUint32(8, true);
  const gpuData = new Float32Array(new ArrayBuffer(nv * 12 * 4));
  let off = 12;
  const SCALE = 1e-5;
  for (let i = 0; i < nv; i++) {
    const g = i * 12;
    gpuData[g] = dv.getFloat32(off, true);
    gpuData[g + 1] = dv.getFloat32(off + 4, true);
    gpuData[g + 2] = dv.getFloat32(off + 8, true);
    gpuData[g + 3] = dv.getFloat32(off + 12, true);
    gpuData[g + 4] = dv.getFloat32(off + 16, true);
    gpuData[g + 5] = dv.getFloat32(off + 20, true);
    gpuData[g + 6] = dv.getFloat32(off + 24, true);
    gpuData[g + 7] = dv.getFloat32(off + 28, true);
    gpuData[g + 8] = dv.getInt16(off + 32, true) * SCALE;
    gpuData[g + 9] = dv.getInt16(off + 34, true) * SCALE;
    gpuData[g + 10] = dv.getInt16(off + 36, true) * SCALE;
    gpuData[g + 11] = dv.getUint8(off + 38);
    off += 40;
  }
  const indices = new Uint32Array(new ArrayBuffer(ni * 4));
  for (let i = 0; i < ni; i++) {
    indices[i] = dv.getUint16(off, true);
    off += 2;
  }
  return { vertexCount: nv, indexCount: ni, gpuData, indices };
}

function parseMouthBin(buffer: ArrayBuffer): MouthMeshAsset {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x4854554d) {
    throw new Error("Invalid mouth.bin header");
  }
  const nv = dv.getUint32(4, true);
  const ni = dv.getUint32(8, true);
  const gpuData = new Float32Array(new ArrayBuffer(nv * 7 * 4));
  let off = 12;
  for (let i = 0; i < nv; i++) {
    const g = i * 7;
    gpuData[g] = dv.getFloat32(off, true);
    gpuData[g + 1] = dv.getFloat32(off + 4, true);
    gpuData[g + 2] = dv.getFloat32(off + 8, true);
    gpuData[g + 3] = dv.getFloat32(off + 12, true);
    gpuData[g + 4] = dv.getFloat32(off + 16, true);
    gpuData[g + 5] = dv.getFloat32(off + 20, true);
    gpuData[g + 6] = dv.getUint32(off + 24, true);
    off += 28;
  }
  const indices = new Uint32Array(new ArrayBuffer(ni * 4));
  for (let i = 0; i < ni; i++) {
    indices[i] = dv.getUint16(off, true);
    off += 2;
  }
  return { vertexCount: nv, indexCount: ni, gpuData, indices };
}

function parseHairBin(buffer: ArrayBuffer): HairStrandsAsset {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x52494148) {
    throw new Error("Invalid hair.bin header");
  }
  const count = dv.getUint32(4, true);
  const gpuData = new Float32Array(new ArrayBuffer(count * 12 * 4));
  let off = 8;
  const SCALE = 1e-5;
  for (let i = 0; i < count; i++) {
    const vIdx = dv.getUint16(off, true);
    const flags = dv.getUint8(off + 2);
    const radM = (dv.getUint8(off + 3) / 1.5) * 1e-6;
    const rx = dv.getInt16(off + 4, true) * SCALE;
    const ry = dv.getInt16(off + 6, true) * SCALE;
    const rz = dv.getInt16(off + 8, true) * SCALE;
    const mx = dv.getInt16(off + 10, true) * SCALE;
    const my = dv.getInt16(off + 12, true) * SCALE;
    const mz = dv.getInt16(off + 14, true) * SCALE;
    const tx = dv.getInt16(off + 16, true) * SCALE;
    const ty = dv.getInt16(off + 18, true) * SCALE;
    const tz = dv.getInt16(off + 20, true) * SCALE;
    const seed = dv.getUint8(off + 22) / 255;
    const melanin = (dv.getUint8(off + 23) / 255) * 2.5;
    const packedInfo = flags + seed * 0.95;

    const g = i * 12;
    gpuData[g] = rx;
    gpuData[g + 1] = ry;
    gpuData[g + 2] = rz;
    gpuData[g + 3] = vIdx;

    gpuData[g + 4] = mx;
    gpuData[g + 5] = my;
    gpuData[g + 6] = mz;
    gpuData[g + 7] = radM;

    gpuData[g + 8] = tx;
    gpuData[g + 9] = ty;
    gpuData[g + 10] = tz;
    gpuData[g + 11] = packedInfo + Math.round(melanin * 40) * 1024;
    off += 28;
  }
  return { strandCount: count, gpuData };
}

async function fetchBinary(name: string): Promise<ArrayBuffer> {
  const res = await fetch(`${ASSET_BASE}/${name}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${name}: ${res.status}`);
  }
  return res.arrayBuffer();
}

async function fetchBitmap(name: string): Promise<ImageBitmap> {
  const res = await fetch(`${ASSET_BASE}/${name}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${name}: ${res.status}`);
  }
  const blob = await res.blob();
  return createImageBitmap(blob, {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
}

let cachedPromise: Promise<NobodyAssets> | null = null;

export function loadNobodyAssets(): Promise<NobodyAssets> {
  if (cachedPromise) return cachedPromise;
  const binNames = ["head.bin", "shirt.bin", "mouth.bin", "hair.bin"] as const;
  const imgNames = [
    "skin-albedo-8.webp",
    "skin-albedo-24.webp",
    "skin-albedo-58.webp",
    "skin-albedo-90.webp",
    "skin-detail-8.webp",
    "skin-detail-24.webp",
    "skin-detail-58.webp",
    "skin-detail-90.webp",
    "hair-tau-58.webp",
    "hair-tau-young.webp",
    "hair-kok-58.webp",
    "eye-iris-l.webp",
    "eye-iris-r.webp",
    "eye-iris-height.webp",
    "eye-sclera.webp",
    "eye-caustic.webp",
  ] as const;

  cachedPromise = (async () => {
    const settled = await Promise.allSettled([
      ...binNames.map((n) => fetchBinary(n)),
      ...imgNames.map((n) => fetchBitmap(n)),
    ]);

    const firstRejected = settled.find(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    if (firstRejected) {
      for (let i = binNames.length; i < settled.length; i++) {
        const entry = settled[i];
        if (entry && entry.status === "fulfilled") {
          (entry.value as ImageBitmap).close();
        }
      }
      throw firstRejected.reason;
    }

    const bins = settled
      .slice(0, binNames.length)
      .map((r) => (r as PromiseFulfilledResult<ArrayBuffer>).value);
    const imgs = settled
      .slice(binNames.length)
      .map((r) => (r as PromiseFulfilledResult<ImageBitmap>).value);

    try {
      return {
        head: parseHeadBin(bins[0]),
        shirt: parseShirtBin(bins[1]),
        mouth: parseMouthBin(bins[2]),
        hair: parseHairBin(bins[3]),
        skinAlbedo: [imgs[0], imgs[1], imgs[2], imgs[3]] as const,
        skinDetail: [imgs[4], imgs[5], imgs[6], imgs[7]] as const,
        hairTau58: imgs[8],
        hairTauYoung: imgs[9],
        hairKok58: imgs[10],
        eyeIrisLeft: imgs[11],
        eyeIrisRight: imgs[12],
        eyeIrisHeight: imgs[13],
        eyeSclera: imgs[14],
        eyeCaustic: imgs[15],
      };
    } catch (err: unknown) {
      for (const bmp of imgs) {
        bmp.close();
      }
      throw err;
    }
  })().catch((err: unknown) => {
    cachedPromise = null;
    throw err;
  });
  return cachedPromise;
}
