/**
 * Extract authentic 3D foliage clump prefabs and per-clump instance data from
 * the original Blender-exported foliage.glb (via git HEAD or --source <path>).
 *
 * The 5 dense foliage materials (Bushes, Plant1, Tree Leaves,
 * Tombstone Leaves (Field), Tombstone Plants/Sticks) become GPU-instanced
 * 3D prefabs at full original density; the 4 tiny materials (Plant2, Plant3,
 * Tombstone Leaves_N, mat_66.002) remain verbatim meshes inside foliage.glb.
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

const PREFABS_PER_MAT = 2;

// Freeform ground clumps (Bushes, Plant1) and field leaf sprigs
// (Tombstone Leaves (Field)) are GPU-instanced. Tree Leaves and climbing
// tombstone ivy (Tombstone Plants/Sticks) stay in their exact sculpted
// branch/cross positions so canopies never detach from twigs.
const INSTANCED_CONFIG: Record<
  string,
  { cell: number; minTris: number; maxTris: number; maxCopies: number }
> = {
  Bushes: { cell: 0.62, minTris: 40, maxTris: 160, maxCopies: 2 },
  Plant1: { cell: 0.68, minTris: 60, maxTris: 260, maxCopies: 2 },
  "Tombstone Leaves (Field)": {
    cell: 0.52,
    minTris: 30,
    maxTris: 120,
    maxCopies: 1,
  },
};

const THIN_KEEP_RATIO: Record<string, number> = {
  "Tombstone Plants/Sticks": 0.55,
};

type Vert = {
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
};

type Island = {
  verts: Vert[];
  tris: number[];
  cx: number;
  cy: number;
  cz: number;
};

type Cell3D = {
  islands: Island[];
  tris: number;
  cx: number;
  cy: number;
  cz: number;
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

function extractMaterialCells(
  doc: Document,
  matName: string,
  cellSize: number,
) {
  const cellMap = new Map<string, Island[]>();

  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const tr = node.getTranslation();
    const sc = node.getScale();

    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial()?.getName() !== matName) continue;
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
        const verts: Vert[] = [];
        let sumX = 0,
          sumY = 0,
          sumZ = 0;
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
          verts.push({
            x: wx,
            y: wy,
            z: wz,
            nx,
            ny,
            nz,
            u,
            v,
            r: col[i * 4],
            g: col[i * 4 + 1],
            b: col[i * 4 + 2],
            a: col[i * 4 + 3],
          });
          sumX += wx;
          sumY += wy;
          sumZ += wz;
        }
        const cx = sumX / vs.length;
        const cy = sumY / vs.length;
        const cz = sumZ / vs.length;
        const gx = Math.floor(cx / cellSize);
        const gy = Math.floor(cy / cellSize);
        const gz = Math.floor(cz / cellSize);
        const key = `${gx},${gy},${gz}`;
        let list = cellMap.get(key);
        if (!list) cellMap.set(key, (list = []));
        list.push({
          verts,
          tris: ts.map((idx) => remap.get(idx)!),
          cx,
          cy,
          cz,
        });
      }
    }
  }

  const cells: Cell3D[] = [];
  for (const islands of cellMap.values()) {
    let tris = 0,
      sumX = 0,
      sumY = 0,
      sumZ = 0,
      sumR = 0,
      sumG = 0,
      sumB = 0,
      sumA = 0,
      vTotal = 0;
    for (const isl of islands) {
      tris += isl.tris.length / 3;
      for (const v of isl.verts) {
        sumX += v.x;
        sumY += v.y;
        sumZ += v.z;
        sumR += v.r;
        sumG += v.g;
        sumB += v.b;
        sumA += v.a;
        vTotal++;
      }
    }
    if (tris < 1 || vTotal === 0) continue;
    cells.push({
      islands,
      tris,
      cx: sumX / vTotal,
      cy: sumY / vTotal,
      cz: sumZ / vTotal,
      r: Math.round(sumR / vTotal),
      g: Math.round(sumG / vTotal),
      b: Math.round(sumB / vTotal),
      a: Math.round(sumA / vTotal),
    });
  }
  return cells;
}

function pickPrefabs(
  cells: Cell3D[],
  minTris: number,
  maxTris: number,
  count: number,
) {
  let pool = cells
    .filter((c) => c.tris >= minTris && c.tris <= maxTris)
    .sort((a, b) => a.tris - b.tris);
  if (pool.length < count) {
    pool = cells.slice().sort((a, b) => a.tris - b.tris);
  }
  const chosen: Cell3D[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const idx = Math.min(
      pool.length - 1,
      Math.floor((0.2 + 0.65 * t) * pool.length),
    );
    chosen.push(pool[idx]);
  }
  return chosen;
}

function buildCenteredPrefab(cell: Cell3D) {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let vOff = 0;
  for (const isl of cell.islands) {
    for (const v of isl.verts) {
      pos.push(v.x - cell.cx, v.y - cell.cy, v.z - cell.cz);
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
        ["show", "HEAD:public/prototypes/hunters-dream/foliage.glb"],
        { maxBuffer: 64 * 1024 * 1024 },
      );

  const doc = await io.readBinary(new Uint8Array(rawBytes));
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));

  const instancedNames = Object.keys(INSTANCED_CONFIG);
  const instancedSet = new Set(instancedNames);

  // Extract cells & prefabs BEFORE removing original dense nodes from doc.
  type InstRecord = {
    x: number;
    y: number;
    z: number;
    prefab: number;
    yaw: number;
    scale: number;
    r: number;
    g: number;
    b: number;
    a: number;
  };

  const prefabSpecs: Array<{
    prefabId: number;
    matName: string;
    data: ReturnType<typeof buildCenteredPrefab>;
  }> = [];
  const allInstances: InstRecord[] = [];
  let nextPrefabId = 0;

  for (const matName of instancedNames) {
    const cfg = INSTANCED_CONFIG[matName];
    const cells = extractMaterialCells(doc, matName, cfg.cell);
    const prefabs = pickPrefabs(
      cells,
      cfg.minTris,
      cfg.maxTris,
      PREFABS_PER_MAT,
    );
    const avgTris =
      prefabs.reduce((s, c) => s + c.tris, 0) / Math.max(1, prefabs.length);
    const basePrefabId = nextPrefabId;
    for (let i = 0; i < prefabs.length; i++) {
      prefabSpecs.push({
        prefabId: nextPrefabId++,
        matName,
        data: buildCenteredPrefab(prefabs[i]),
      });
    }

    let matInstances = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const ratio = c.tris / avgTris;
      const copies = cfg.maxCopies > 1 && ratio > 1.85 ? 2 : 1;
      for (let k = 0; k < copies; k++) {
        const seed = basePrefabId * 100003 + i * 31 + k * 997;
        const angle = hash(seed + 1) * Math.PI * 2;
        const jitter = copies === 2 ? cfg.cell * 0.18 : 0;
        const scale = clamp(
          Math.cbrt(ratio / copies) * (0.88 + 0.24 * hash(seed + 2)),
          0.55,
          1.35,
        );
        allInstances.push({
          x: c.cx + Math.cos(angle) * jitter,
          y: c.cy + (hash(seed + 5) - 0.5) * jitter * 0.5,
          z: c.cz + Math.sin(angle) * jitter,
          prefab:
            basePrefabId +
            (Math.floor(hash(seed + 3) * prefabs.length) % prefabs.length),
          yaw: hash(seed + 4) * Math.PI * 2,
          scale,
          r: c.r,
          g: c.g,
          b: c.b,
          a: c.a,
        });
        matInstances++;
      }
    }
    console.log(
      `${matName.padEnd(26)} cells=${cells.length} instances=${matInstances} avgPrefabTris=${Math.round(avgTris)}`,
    );
  }

  // Remove the original dense nodes for the 3 instanced materials, and gently
  // island-thin sculpted tombstone ivy so crosses retain their exact silhouette.
  const matByName = new Map(
    doc
      .getRoot()
      .listMaterials()
      .map((m) => [m.getName(), m]),
  );
  for (const node of doc.getRoot().listNodes().slice()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prims = mesh.listPrimitives();
    const allInstanced =
      prims.length > 0 &&
      prims.every((p) => instancedSet.has(p.getMaterial()?.getName() ?? ""));
    if (allInstanced) {
      node.dispose();
      mesh.dispose();
      continue;
    }
    for (const prim of prims) {
      const keep = THIN_KEEP_RATIO[prim.getMaterial()?.getName() ?? ""];
      if (!keep) continue;
      const idxAttr = prim.getIndices();
      const posAttr = prim.getAttribute("POSITION");
      if (!idxAttr || !posAttr) continue;
      const rawIdx = idxAttr.getArray()!;
      const vCount = posAttr.getCount();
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
      for (let i = 0; i < rawIdx.length; i += 3) {
        const ra = find(rawIdx[i]);
        const rb = find(rawIdx[i + 1]);
        if (ra !== rb) parent[rb] = ra;
        const rc = find(rawIdx[i + 2]);
        if (ra !== rc) parent[rc] = ra;
      }
      const keepIsland = new Map<number, boolean>();
      let seed = 17;
      for (let i = 0; i < node.getName().length; i++)
        seed = Math.imul(seed, 31) + node.getName().charCodeAt(i);
      const keptTris: number[] = [];
      for (let i = 0; i < rawIdx.length; i += 3) {
        const root = find(rawIdx[i]);
        let ok = keepIsland.get(root);
        if (ok === undefined) {
          ok = hash((seed ^ root) >>> 0) < keep;
          keepIsland.set(root, ok);
        }
        if (ok) keptTris.push(rawIdx[i], rawIdx[i + 1], rawIdx[i + 2]);
      }
      if (keptTris.length < 3 || keptTris.length >= rawIdx.length) continue;
      const remap = new Int32Array(vCount).fill(-1);
      const used: number[] = [];
      const remapped = new Uint32Array(keptTris.length);
      for (let i = 0; i < keptTris.length; i++) {
        const old = keptTris[i];
        let next = remap[old];
        if (next < 0) {
          next = used.length;
          remap[old] = next;
          used.push(old);
        }
        remapped[i] = next;
      }
      for (const sem of prim.listSemantics()) {
        const a = prim.getAttribute(sem)!;
        const src = a.getArray()!;
        const itemSize = a.getElementSize();
        const Ctor = src.constructor as new (n: number) => typeof src;
        const dst = new Ctor(used.length * itemSize);
        for (let i = 0; i < used.length; i++) {
          const sBase = used[i] * itemSize;
          const dBase = i * itemSize;
          for (let c = 0; c < itemSize; c++) dst[dBase + c] = src[sBase + c];
        }
        a.setArray(dst);
      }
      idxAttr.setArray(
        used.length <= 65535 ? new Uint16Array(remapped) : remapped,
      );
    }
  }

  // Add the 20 compact real prefabs into the scene with exact original materials.
  const scene = doc.getRoot().listScenes()[0];
  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  for (const spec of prefabSpecs) {
    const mat = matByName.get(spec.matName);
    if (!mat) continue;
    const d = spec.data;
    const prim = doc
      .createPrimitive()
      .setMaterial(mat)
      .setAttribute(
        "POSITION",
        doc
          .createAccessor()
          .setType("VEC3")
          .setArray(d.positions)
          .setBuffer(buf),
      )
      .setAttribute(
        "NORMAL",
        doc.createAccessor().setType("VEC3").setArray(d.normals).setBuffer(buf),
      )
      .setAttribute(
        "TEXCOORD_0",
        doc.createAccessor().setType("VEC2").setArray(d.uvs).setBuffer(buf),
      )
      .setAttribute(
        "COLOR_0",
        doc
          .createAccessor()
          .setType("VEC4")
          .setNormalized(true)
          .setArray(d.colors)
          .setBuffer(buf),
      )
      .setIndices(
        doc
          .createAccessor()
          .setType("SCALAR")
          .setArray(d.indices)
          .setBuffer(buf),
      );
    const mesh = doc
      .createMesh(`inst_prefab_${spec.prefabId}`)
      .addPrimitive(prim);
    const node = doc.createNode(`inst_prefab_${spec.prefabId}`).setMesh(mesh);
    scene.addChild(node);
  }

  // Recompress embedded foliage WebP previews cleanly.
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    const encoded = await sharp(img)
      .webp({ quality: 78, effort: 6, alphaQuality: 90 })
      .toBuffer();
    if (encoded.byteLength < img.byteLength) {
      tex.setImage(new Uint8Array(encoded));
      tex.setMimeType("image/webp");
    }
  }

  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.FILTER,
    });
  await doc.transform(prune({ keepAttributes: true, keepIndices: true }));

  mkdirSync(outDir, { recursive: true });
  const glbPath = join(outDir, "foliage.glb");
  await io.write(glbPath, doc);

  // Same compact FLW1 24-byte instance record format (with slopeX = slopeZ = 0).
  const recordBytes = 24;
  const bin = Buffer.alloc(8 + allInstances.length * recordBytes);
  bin.write("FLW1", 0, "ascii");
  bin.writeUInt32LE(allInstances.length, 4);
  for (let i = 0; i < allInstances.length; i++) {
    const inst = allInstances[i];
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
    bin.writeInt8(0, o + 16);
    bin.writeInt8(0, o + 17);
    bin.writeUInt8(0, o + 18);
    bin.writeUInt8(0, o + 19);
    bin.writeUInt8(inst.r, o + 20);
    bin.writeUInt8(inst.g, o + 21);
    bin.writeUInt8(inst.b, o + 22);
    bin.writeUInt8(inst.a, o + 23);
  }
  const instPath = join(outDir, "foliage-instances.bin");
  writeFileSync(instPath, gzipSync(bin, { level: 9 }));

  console.log(
    `\nWrote foliage.glb (${(statSync(glbPath).size / 1e6).toFixed(3)} MB) + foliage-instances.bin (${(statSync(instPath).size / 1e6).toFixed(3)} MB, ${allInstances.length} instances)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
