/**
 * Extract authentic flower clump prefabs and per-clump instance data from the
 * original Blender-exported flowers.glb (via git HEAD or --source <path>).
 *
 * Outputs:
 *   - <out>/flowers.glb            (8 real flower clump prefabs + Flowers material/WebP + mat_7)
 *   - <out>/flowers-instances.bin  (gzipped compact instance table with position, slope, yaw, scale, baked light)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import {
  EXTMeshoptCompression,
  EXTTextureWebP,
  KHRMeshQuantization,
} from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const CELL_SIZE = 0.42;
const PREFAB_COUNT = 4;

type Island = {
  verts: Array<{
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    u: number;
    v: number;
    r: number;
    g: number;
    b: number;
    a: number;
  }>;
  tris: number[];
  cx: number;
  baseY: number;
  cz: number;
  span: number;
};

type CellData = {
  key: string;
  islands: Island[];
  tris: number;
  cx: number;
  baseY: number;
  cz: number;
  slopeX: number;
  slopeZ: number;
  r: number;
  g: number;
  b: number;
  a: number;
};

function hash(n: number) {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function extractCells(doc: Document) {
  const cellMap = new Map<string, Island[]>();

  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const tr = node.getTranslation();
    const sc = node.getScale();

    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial()?.getName() !== "Flowers") continue;
      const idxArr = prim.getIndices()!.getArray()!;
      const posAttr = prim.getAttribute("POSITION")!;
      const nrmAttr = prim.getAttribute("NORMAL")!;
      const uvAttr = prim.getAttribute("TEXCOORD_0")!;
      const colAttr = prim.getAttribute("COLOR_0")!;

      const pos = posAttr.getArray()!;
      const nrm = nrmAttr.getArray()!;
      const uv = uvAttr.getArray()!;
      const col = colAttr.getArray()!;
      const posNorm = posAttr.getNormalized();
      const nrmNorm = nrmAttr.getNormalized();
      const uvNorm = uvAttr.getNormalized();
      const vCount = posAttr.getCount();

      // Union-Find connected UV/mesh islands.
      const parent = new Int32Array(vCount);
      for (let i = 0; i < vCount; i++) parent[i] = i;
      const find = (x: number) => {
        let r = x;
        while (parent[r] !== r) r = parent[r];
        while (parent[x] !== r) {
          const nxt = parent[x];
          parent[x] = r;
          x = nxt;
        }
        return r;
      };
      const union = (a: number, b: number) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[rb] = ra;
      };
      for (let i = 0; i < idxArr.length; i += 3) {
        union(idxArr[i], idxArr[i + 1]);
        union(idxArr[i + 1], idxArr[i + 2]);
      }

      const compVerts = new Map<number, number[]>();
      const compTris = new Map<number, number[]>();
      for (let i = 0; i < vCount; i++) {
        const r = find(i);
        let arr = compVerts.get(r);
        if (!arr) compVerts.set(r, (arr = []));
        arr.push(i);
      }
      for (let i = 0; i < idxArr.length; i += 3) {
        const r = find(idxArr[i]);
        let arr = compTris.get(r);
        if (!arr) compTris.set(r, (arr = []));
        arr.push(idxArr[i], idxArr[i + 1], idxArr[i + 2]);
      }

      for (const [root, vs] of compVerts) {
        const ts = compTris.get(root);
        if (!ts || ts.length < 3) continue;
        const remap = new Map<number, number>();
        const verts: Island["verts"] = [];
        let sumX = 0,
          sumZ = 0,
          minY = Infinity,
          x0 = Infinity,
          x1 = -Infinity,
          z0 = Infinity,
          z1 = -Infinity;

        for (let k = 0; k < vs.length; k++) {
          const i = vs[k];
          remap.set(i, k);
          const px = posNorm ? pos[i * 3] / 65535 : pos[i * 3];
          const py = posNorm ? pos[i * 3 + 1] / 65535 : pos[i * 3 + 1];
          const pz = posNorm ? pos[i * 3 + 2] / 65535 : pos[i * 3 + 2];
          const wx = tr[0] + px * sc[0];
          const wy = tr[1] + py * sc[1];
          const wz = tr[2] + pz * sc[2];
          const nx = nrmNorm ? nrm[i * 3] / 127 : nrm[i * 3];
          const ny = nrmNorm ? nrm[i * 3 + 1] / 127 : nrm[i * 3 + 1];
          const nz = nrmNorm ? nrm[i * 3 + 2] / 127 : nrm[i * 3 + 2];
          const u = uvNorm ? uv[i * 2] / 65535 : uv[i * 2];
          const v = uvNorm ? uv[i * 2 + 1] / 65535 : uv[i * 2 + 1];
          const r = col[i * 4];
          const g = col[i * 4 + 1];
          const b = col[i * 4 + 2];
          const a = col[i * 4 + 3];
          verts.push({ x: wx, y: wy, z: wz, nx, ny, nz, u, v, r, g, b, a });
          sumX += wx;
          sumZ += wz;
          if (wy < minY) minY = wy;
          if (wx < x0) x0 = wx;
          if (wx > x1) x1 = wx;
          if (wz < z0) z0 = wz;
          if (wz > z1) z1 = wz;
        }
        const tris = ts.map((idx) => remap.get(idx)!);
        const cx = sumX / vs.length;
        const cz = sumZ / vs.length;
        const gx = Math.floor(cx / CELL_SIZE);
        const gz = Math.floor(cz / CELL_SIZE);
        const key = `${gx},${gz}`;
        let list = cellMap.get(key);
        if (!list) cellMap.set(key, (list = []));
        list.push({
          verts,
          tris,
          cx,
          baseY: minY,
          cz,
          span: Math.max(x1 - x0, z1 - z0),
        });
      }
    }
  }

  const cells: CellData[] = [];
  for (const [key, islands] of cellMap) {
    let tris = 0;
    let sumX = 0,
      sumZ = 0,
      sumR = 0,
      sumG = 0,
      sumB = 0,
      sumA = 0,
      vTotal = 0;
    const ys: number[] = [];

    for (const isl of islands) {
      tris += isl.tris.length / 3;
      ys.push(isl.baseY);
      for (const v of isl.verts) {
        sumX += v.x;
        sumZ += v.z;
        sumR += v.r;
        sumG += v.g;
        sumB += v.b;
        sumA += v.a;
        vTotal++;
      }
    }
    if (tris < 2 || vTotal === 0) continue;
    ys.sort((a, b) => a - b);
    const cx = sumX / vTotal;
    const cz = sumZ / vTotal;
    const baseY = ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.12))];

    // Fit local ground slope across island bases so instanced clumps conform to hills.
    let sxx = 0,
      szz = 0,
      sxy = 0,
      szy = 0;
    for (const isl of islands) {
      const dx = isl.cx - cx;
      const dz = isl.cz - cz;
      const dy = isl.baseY - baseY;
      sxx += dx * dx;
      szz += dz * dz;
      sxy += dx * dy;
      szy += dz * dy;
    }
    const slopeX = sxx > 0.004 ? clamp(sxy / sxx, -0.75, 0.75) : 0;
    const slopeZ = szz > 0.004 ? clamp(szy / szz, -0.75, 0.75) : 0;

    cells.push({
      key,
      islands,
      tris,
      cx,
      baseY,
      cz,
      slopeX,
      slopeZ,
      r: Math.round(sumR / vTotal),
      g: Math.round(sumG / vTotal),
      b: Math.round(sumB / vTotal),
      a: Math.round(sumA / vTotal),
    });
  }
  return cells;
}

function selectPrefabs(cells: CellData[]) {
  // Pick 4 airy, representative flower sprays (real vertical stems + delicate
  // individual star-like blossoms, flat base) matching Bloodborne's sparser
  // Hunter's Dream garden beds instead of dense solid-white clumps.
  const candidates = cells
    .filter((c) => {
      const hasStems = c.islands.some((i) => i.span >= 0.14);
      const hasBlossoms = c.islands.some((i) => i.span < 0.14);
      let minY = Infinity;
      let maxY = -Infinity;
      for (const isl of c.islands) {
        for (const v of isl.verts) {
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
      }
      return (
        hasStems &&
        hasBlossoms &&
        maxY - minY >= 0.45 &&
        maxY - minY <= 1.05 &&
        c.tris >= 38 &&
        c.tris <= 84 &&
        Math.hypot(c.slopeX, c.slopeZ) < 0.22
      );
    })
    .sort((a, b) => a.tris - b.tris);

  const chosen: CellData[] = [];
  for (let i = 0; i < PREFAB_COUNT; i++) {
    const t = (i + 0.5) / PREFAB_COUNT;
    const idx = Math.min(
      candidates.length - 1,
      Math.floor((0.15 + 0.7 * t) * candidates.length),
    );
    chosen.push(candidates[idx]);
  }
  return chosen;
}

function buildPrefabBuffers(cell: CellData) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let vOff = 0;

  for (const isl of cell.islands) {
    for (const v of isl.verts) {
      const lx = v.x - cell.cx;
      const lz = v.z - cell.cz;
      // Remove the source cell's tilt so runtime per-instance slope applies cleanly.
      const ly = v.y - cell.baseY - (cell.slopeX * lx + cell.slopeZ * lz);
      pos.push(lx, ly, lz);
      nrm.push(v.nx, v.ny, v.nz);
      uv.push(v.u, v.v);
      col.push(255, 255, 255, 255);
    }
    for (const tri of isl.tris) idx.push(vOff + tri);
    vOff += isl.verts.length;
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    uvs: new Float32Array(uv),
    colors: new Uint8Array(col),
    indices: new Uint16Array(idx),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const outDir = resolve(flag("--out") ?? "public/prototypes/hunters-dream");
  const sourcePath = flag("--source");

  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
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

  const rawBytes = sourcePath
    ? readFileSync(resolve(sourcePath))
    : execFileSync(
        "git",
        ["show", "HEAD:public/prototypes/hunters-dream/flowers.glb"],
        {
          maxBuffer: 64 * 1024 * 1024,
        },
      );

  const srcDoc = await io.readBinary(new Uint8Array(rawBytes));
  const cells = extractCells(srcDoc);
  const prefabs = selectPrefabs(cells);
  const avgPrefabTris =
    prefabs.reduce((s, c) => s + c.tris, 0) / prefabs.length;

  console.log(
    `Extracted ${cells.length} occupied ${CELL_SIZE}m flower cells; ${prefabs.length} prefabs (avg ${Math.round(avgPrefabTris)} tris each).`,
  );

  // Build compact flowers.glb containing:
  //   - exact Flowers material + recompressed WebP texture
  //   - 8 authentic prefab meshes named flower_prefab_0 .. flower_prefab_7
  //   - original scene.extras (views, lights)
  //   - tiny 2-triangle mat_7 mesh preserved verbatim
  const outDoc = new Document();
  outDoc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const buf = outDoc.createBuffer();
  const srcScene = srcDoc.getRoot().listScenes()[0];
  const outScene = outDoc.createScene(srcScene.getName());
  outScene.setExtras(srcScene.getExtras());

  const srcFlowersMat = srcDoc
    .getRoot()
    .listMaterials()
    .find((m) => m.getName() === "Flowers")!;
  const outFlowersMat = outDoc
    .createMaterial("Flowers")
    .setAlphaMode(srcFlowersMat.getAlphaMode())
    .setAlphaCutoff(srcFlowersMat.getAlphaCutoff())
    .setDoubleSided(true);

  const srcColorTex = srcFlowersMat.getBaseColorTexture();
  if (srcColorTex?.getImage()) {
    const webp = await sharp(srcColorTex.getImage()!)
      .webp({ quality: 82, effort: 6, alphaQuality: 92 })
      .toBuffer();
    const tex = outDoc
      .createTexture("Flowers")
      .setImage(new Uint8Array(webp))
      .setMimeType("image/webp");
    outFlowersMat.setBaseColorTexture(tex);
  }
  const srcNormalTex = srcFlowersMat.getNormalTexture();
  if (srcNormalTex?.getImage()) {
    const webp = await sharp(srcNormalTex.getImage()!)
      .webp({ quality: 84, effort: 6 })
      .toBuffer();
    const tex = outDoc
      .createTexture("Flowers_n")
      .setImage(new Uint8Array(webp))
      .setMimeType("image/webp");
    outFlowersMat.setNormalTexture(tex);
  }

  let prefabTrisTotal = 0;
  for (let i = 0; i < prefabs.length; i++) {
    const data = buildPrefabBuffers(prefabs[i]);
    prefabTrisTotal += data.indices.length / 3;
    const prim = outDoc
      .createPrimitive()
      .setMaterial(outFlowersMat)
      .setAttribute(
        "POSITION",
        outDoc
          .createAccessor()
          .setType("VEC3")
          .setArray(data.positions)
          .setBuffer(buf),
      )
      .setAttribute(
        "NORMAL",
        outDoc
          .createAccessor()
          .setType("VEC3")
          .setArray(data.normals)
          .setBuffer(buf),
      )
      .setAttribute(
        "TEXCOORD_0",
        outDoc
          .createAccessor()
          .setType("VEC2")
          .setArray(data.uvs)
          .setBuffer(buf),
      )
      .setAttribute(
        "COLOR_0",
        outDoc
          .createAccessor()
          .setType("VEC4")
          .setNormalized(true)
          .setArray(data.colors)
          .setBuffer(buf),
      )
      .setIndices(
        outDoc
          .createAccessor()
          .setType("SCALAR")
          .setArray(data.indices)
          .setBuffer(buf),
      );
    const mesh = outDoc.createMesh(`flower_prefab_${i}`).addPrimitive(prim);
    const node = outDoc.createNode(`flower_prefab_${i}`).setMesh(mesh);
    outScene.addChild(node);
  }

  outDoc.createExtension(EXTTextureWebP).setRequired(true);
  outDoc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.FILTER,
    });
  await outDoc.transform(prune({ keepAttributes: true, keepIndices: true }));

  mkdirSync(outDir, { recursive: true });
  const glbPath = join(outDir, "flowers.glb");
  await io.write(glbPath, outDoc);

  // Build compact instance records (24 bytes each before gzip):
  //   f32 x, f32 y, f32 z,
  //   u8 prefab, u8 yaw (0..255 -> 0..2pi), u8 scale (0..255 -> 0.4..1.5), u8 flags,
  //   i8 slopeX (-127..127 -> -1..1), i8 slopeZ (-127..127 -> -1..1), u8 pad, u8 pad,
  //   u8 bakeR, u8 bakeG, u8 bakeB, u8 bakeA
  type Inst = {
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
  const instances: Inst[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const seed = i * 31 + 17;
    // Density-aware deterministic thinning to match the original Bloodborne
    // Hunter's Dream flower distribution: airy starry sprays with dark grass,
    // ferns, and wet stone clearly visible between blossoms.
    const density = Math.min(1.2, c.tris / 140);
    const keepProb = clamp(0.24 + 0.34 * density, 0.24, 0.58);
    if (hash(seed) > keepProb) continue;

    const angle = hash(seed + 1) * Math.PI * 2;
    const offsetR = hash(seed + 5) * 0.09;
    const dx = Math.cos(angle) * offsetR;
    const dz = Math.sin(angle) * offsetR;
    const scale = clamp(
      0.56 + 0.24 * Math.sqrt(density) * (0.85 + 0.3 * hash(seed + 2)),
      0.54,
      0.88,
    );
    instances.push({
      x: c.cx + dx,
      y: c.baseY + c.slopeX * dx + c.slopeZ * dz,
      z: c.cz + dz,
      prefab: Math.floor(hash(seed + 3) * PREFAB_COUNT) % PREFAB_COUNT,
      yaw: hash(seed + 4) * Math.PI * 2,
      scale,
      slopeX: c.slopeX,
      slopeZ: c.slopeZ,
      r: c.r,
      g: c.g,
      b: c.b,
      a: c.a,
    });
  }

  // Binary format: [4-byte magic "FLW1"][u32 count][count * 24-byte records]
  const recordBytes = 24;
  const bin = Buffer.alloc(8 + instances.length * recordBytes);
  bin.write("FLW1", 0, "ascii");
  bin.writeUInt32LE(instances.length, 4);
  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i];
    const o = 8 + i * recordBytes;
    bin.writeFloatLE(inst.x, o);
    bin.writeFloatLE(inst.y, o + 4);
    bin.writeFloatLE(inst.z, o + 8);
    bin.writeUInt8(inst.prefab, o + 12);
    bin.writeUInt8(Math.round((inst.yaw / (Math.PI * 2)) * 255) & 255, o + 13);
    bin.writeUInt8(
      Math.round(clamp((inst.scale - 0.4) / 1.1, 0, 1) * 255),
      o + 14,
    );
    bin.writeUInt8(0, o + 15);
    bin.writeInt8(Math.round(clamp(inst.slopeX, -1, 1) * 127), o + 16);
    bin.writeInt8(Math.round(clamp(inst.slopeZ, -1, 1) * 127), o + 17);
    bin.writeUInt8(0, o + 18);
    bin.writeUInt8(0, o + 19);
    bin.writeUInt8(inst.r, o + 20);
    bin.writeUInt8(inst.g, o + 21);
    bin.writeUInt8(inst.b, o + 22);
    bin.writeUInt8(inst.a, o + 23);
  }

  const instPath = join(outDir, "flowers-instances.bin");
  writeFileSync(instPath, gzipSync(bin, { level: 9 }));

  const glbMB = (statSync(glbPath).size / 1e6).toFixed(3);
  const instMB = (statSync(instPath).size / 1e6).toFixed(3);
  const renderedTris = Math.round(instances.length * avgPrefabTris);
  console.log(
    `Wrote flowers.glb (${glbMB} MB, ${prefabTrisTotal} prefab tris) + flowers-instances.bin (${instMB} MB, ${instances.length} instances ≈ ${renderedTris.toLocaleString()} rendered tris)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
