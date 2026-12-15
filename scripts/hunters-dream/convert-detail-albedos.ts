#!/usr/bin/env -S node --experimental-strip-types
/**
 * Converts albedo (`c`) textures in public/prototypes/hunters-dream/detail/
 * from UASTC KTX2 to full-resolution WebP (q=90), while keeping all normal
 * maps (`n`) in GPU-compressed KTX2.
 *
 * Updates detail/index.json entries for albedo slots to "<id>.webp".
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const ROOT = path.resolve("public/prototypes/hunters-dream");
const DETAIL = path.join(ROOT, "detail");
const INDEX_PATH = path.join(DETAIL, "index.json");

type IndexEntry = { c?: number | string; n?: number | string };
const index: Record<string, IndexEntry> = JSON.parse(
  fs.readFileSync(INDEX_PATH, "utf8"),
);

const normalIds = new Set<number>();
const albedoIds = new Set<number>();
for (const entry of Object.values(index)) {
  if (typeof entry.n === "number") normalIds.add(entry.n);
  if (typeof entry.c === "number") albedoIds.add(entry.c);
}

for (const id of albedoIds) {
  if (normalIds.has(id)) {
    throw new Error(
      `Texture ID ${id} is shared between albedo (c) and normal (n)`,
    );
  }
}

const BASIS = require(path.join(ROOT, "basis/basis_transcoder.js"));
const wasmBin = fs.readFileSync(path.join(ROOT, "basis/basis_transcoder.wasm"));
const mod = await BASIS({ wasmBinary: wasmBin });
mod.initializeBasis();

let beforeBytes = 0;
let afterBytes = 0;
let converted = 0;

for (const id of [...albedoIds].sort((a, b) => a - b)) {
  const ktxPath = path.join(DETAIL, `${id}.ktx2`);
  const webpPath = path.join(DETAIL, `${id}.webp`);
  if (!fs.existsSync(ktxPath)) {
    if (fs.existsSync(webpPath)) {
      afterBytes += fs.statSync(webpPath).size;
      converted++;
      continue;
    }
    throw new Error(`Missing source KTX2: ${ktxPath}`);
  }
  const ktxBuf = new Uint8Array(fs.readFileSync(ktxPath));
  const dv = new DataView(ktxBuf.buffer);
  const hdrW = dv.getUint32(20, true);
  const hdrH = dv.getUint32(24, true);
  const expectedLevels = Math.floor(Math.log2(Math.max(hdrW, hdrH))) + 1;
  if (dv.getUint32(40, true) > expectedLevels) {
    dv.setUint32(40, expectedLevels, true);
  }
  const ktx = new mod.KTX2File(ktxBuf);
  if (!ktx.isValid()) {
    ktx.close();
    ktx.delete();
    throw new Error(`Invalid KTX2: ${ktxPath}`);
  }
  const w = ktx.getWidth();
  const h = ktx.getHeight();
  const hasAlpha = Boolean(ktx.getHasAlpha());
  ktx.startTranscoding();
  // cTFRGBA32 = 13
  const size = ktx.getImageTranscodedSizeInBytes(0, 0, 0, 13);
  const rgba = new Uint8Array(size);
  const ok = ktx.transcodeImage(rgba, 0, 0, 0, 13, 0, -1, -1);
  ktx.close();
  ktx.delete();
  if (!ok) throw new Error(`Failed to transcode ${ktxPath}`);

  let pipeline = sharp(Buffer.from(rgba), {
    raw: { width: w, height: h, channels: 4 },
  });
  if (!hasAlpha) pipeline = pipeline.removeAlpha();
  const webp = await pipeline
    .webp({ quality: 90, alphaQuality: 95, effort: 6 })
    .toBuffer();

  fs.writeFileSync(webpPath, webp);
  fs.unlinkSync(ktxPath);

  beforeBytes += ktxBuf.length;
  afterBytes += webp.length;
  converted++;
  console.log(
    `  ${String(id).padStart(2)}.ktx2 (${w}x${h}${hasAlpha ? " RGBA" : " RGB"}) ${(ktxBuf.length / 1e6).toFixed(2)} MB -> ${id}.webp ${(webp.length / 1e6).toFixed(2)} MB`,
  );
}

// Sanitize any remaining normal-map KTX2 files whose header levelCount exceeds mip chain depth.
for (const id of [...normalIds].sort((a, b) => a - b)) {
  const ktxPath = path.join(DETAIL, `${id}.ktx2`);
  if (!fs.existsSync(ktxPath)) continue;
  const buf = fs.readFileSync(ktxPath);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const w = dv.getUint32(20, true);
  const h = dv.getUint32(24, true);
  const lv = dv.getUint32(40, true);
  const expected = Math.floor(Math.log2(Math.max(w, h))) + 1;
  if (lv > expected) {
    dv.setUint32(40, expected, true);
    fs.writeFileSync(ktxPath, buf);
    console.log(`  Fixed ${id}.ktx2 header levelCount ${lv} -> ${expected}`);
  }
}

for (const entry of Object.values(index)) {
  if (typeof entry.c === "number" && albedoIds.has(entry.c)) {
    entry.c = `${entry.c}.webp`;
  }
}

fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2) + "\n");
console.log(
  `\nConverted ${converted} albedo maps: ${(beforeBytes / 1e6).toFixed(2)} MB -> ${(afterBytes / 1e6).toFixed(2)} MB (saved ${((beforeBytes - afterBytes) / 1e6).toFixed(2)} MB)`,
);
