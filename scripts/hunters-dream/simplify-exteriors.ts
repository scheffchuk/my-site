#!/usr/bin/env -S node --experimental-strip-types
/**
 * Surgical, border-locked geometry simplification for exterior repeating/distant
 * meshes (Tombstone, Metal Fence, Stone Patch (Grassy), horizon Island/Ground),
 * followed by a full lod.bin rebuild across all GLBs so LOD indices match the
 * updated vertex buffers exactly.
 *
 * Keeps Workshop exterior, Workshop interior, Doll, Messenger Bath, Moon, and
 * all Tree canopies 100% untouched.
 */
import { statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import {
  type Accessor,
  Document,
  Logger,
  NodeIO,
  type Primitive,
  type TypedArray,
} from "@gltf-transform/core";
import {
  EXTMeshoptCompression,
  EXTTextureWebP,
  KHRMeshQuantization,
} from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import {
  MeshoptDecoder,
  MeshoptEncoder,
  MeshoptSimplifier,
} from "meshoptimizer";

const DIR = resolve("public/prototypes/hunters-dream");

const SIMPLIFY_RULES: Record<string, { ratio: number; error: number }> = {
  Tombstone: { ratio: 0.68, error: 0.0045 },
  "Metal Fence": { ratio: 0.68, error: 0.0045 },
  "Metal Fence Middle": { ratio: 0.68, error: 0.0045 },
  "Stone Patch (Grassy)": { ratio: 0.62, error: 0.006 },
  Island: { ratio: 0.42, error: 0.009 },
  Ground: { ratio: 0.55, error: 0.007 },
};

const NO_LOD_MATERIALS = new Set([
  "Tree Branches",
  "Large Tree",
  "Medium Tree Top",
  "Tree Small",
  "Tree Thin",
  "Tree Branch (Solo)",
  "Tree Leaves",
]);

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

    const matName = prim.getMaterial()?.getName() ?? "";
    if (NO_LOD_MATERIALS.has(matName)) continue;

    const rawIdx = idxAttr.getArray() as Uint16Array | Uint32Array;
    const indices =
      rawIdx instanceof Uint32Array ? rawIdx : new Uint32Array(rawIdx);
    const vertCount = posAttr.getCount();
    const floatPos = toFloatPositions(posAttr);
    const targetCount = Math.max(
      9,
      Math.floor((indices.length * 0.42) / 3) * 3,
    );
    const [low] = MeshoptSimplifier.simplify(
      indices,
      floatPos,
      3,
      targetCount,
      0.015,
      ["LockBorder"],
    );
    if (low.length < 9 || low.length >= count * 0.85) continue;

    const stride = rawIdx.BYTES_PER_ELEMENT === 4 ? 4 : 2;
    const lowBytes =
      stride === 4
        ? new Uint8Array(new Uint32Array(low).buffer)
        : new Uint8Array(new Uint16Array(low).buffer);
    const encoded = MeshoptEncoder.encodeIndexBuffer(
      lowBytes,
      low.length,
      stride,
    );
    if (encoded.byteLength > 0 && low.length <= vertCount * 12) {
      out.push({ id, count: low.length, blob: encoded });
    }
  }
}

await Promise.all([
  MeshoptDecoder.ready,
  MeshoptEncoder.ready,
  MeshoptSimplifier.ready,
]);

const io = new NodeIO()
  .setLogger(new Logger(Logger.Verbosity.WARN))
  .registerExtensions([
    KHRMeshQuantization,
    EXTTextureWebP,
    EXTMeshoptCompression,
  ])
  .registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });

for (const file of ["garden.glb", "horizon.glb"]) {
  const filePath = join(DIR, file);
  const beforeBytes = statSync(filePath).size;
  const doc = await io.read(filePath);
  let trisBefore = 0;
  let trisAfter = 0;
  let simplifiedPrims = 0;

  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const isHinged = typeof node.getExtras()?.openAngle === "number";
    for (const prim of mesh.listPrimitives()) {
      const idxAttr = prim.getIndices();
      const posAttr = prim.getAttribute("POSITION");
      if (!idxAttr || !posAttr) continue;
      const rawIdx = idxAttr.getArray() as Uint16Array | Uint32Array;
      trisBefore += rawIdx.length / 3;
      const matName = prim.getMaterial()?.getName() ?? "";
      const rule = !isHinged ? SIMPLIFY_RULES[matName] : undefined;
      if (rule && rawIdx.length >= 180) {
        const indices =
          rawIdx instanceof Uint32Array ? rawIdx : new Uint32Array(rawIdx);
        const floatPos = toFloatPositions(posAttr);
        const targetCount = Math.max(
          9,
          Math.floor((indices.length * rule.ratio) / 3) * 3,
        );
        const [next] = MeshoptSimplifier.simplify(
          indices,
          floatPos,
          3,
          targetCount,
          rule.error,
          ["LockBorder"],
        );
        if (next.length >= 9 && next.length < indices.length * 0.96) {
          compactPrimitive(prim, next);
          trisAfter += next.length / 3;
          simplifiedPrims++;
          continue;
        }
      }
      trisAfter += rawIdx.length / 3;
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
  await io.write(filePath, doc);
  const afterBytes = statSync(filePath).size;
  console.log(
    `${file.padEnd(14)} ${(beforeBytes / 1e6).toFixed(2)} MB -> ${(afterBytes / 1e6).toFixed(2)} MB | tris ${Math.round(trisBefore).toLocaleString()} -> ${Math.round(trisAfter).toLocaleString()} (${simplifiedPrims} prims simplified)`,
  );
}

// Rebuild lod.bin across all 5 GLBs so LOD indices match updated vertex counts.
const lodEntries: Array<{ id: number; count: number; blob: Uint8Array }> = [];
for (const part of [
  "horizon.glb",
  "workshop.glb",
  "workshop-interior.glb",
  "garden.glb",
  "foliage.glb",
]) {
  const doc = await io.read(join(DIR, part));
  buildLodEntries(doc, lodEntries);
}
lodEntries.sort((a, b) => a.id - b.id);
let totalLodBytes = 0;
for (const e of lodEntries) totalLodBytes += 12 + e.blob.byteLength;
const lodBuf = Buffer.alloc(totalLodBytes);
let off = 0;
for (const e of lodEntries) {
  lodBuf.writeUInt32LE(e.id, off);
  lodBuf.writeUInt32LE(e.count, off + 4);
  lodBuf.writeUInt32LE(e.blob.byteLength, off + 8);
  lodBuf.set(e.blob, off + 12);
  off += 12 + e.blob.byteLength;
}
const lodGz = gzipSync(lodBuf, { level: 9 });
writeFileSync(join(DIR, "lod.bin"), lodGz);
console.log(
  `Rebuilt lod.bin (${lodEntries.length} sectors, ${(lodGz.byteLength / 1024).toFixed(0)} KB gz)`,
);
