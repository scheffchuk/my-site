import {
  cross3,
  lookAtMatrix,
  multiplyMat4,
  normalize3,
  orthoMatrix,
} from "./math";
import type { NobodyKnobs, Vec3 } from "./types";

const LTC_TABLE_BASE64 =
  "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";

let cachedLtcTable: Float32Array<ArrayBuffer> | null = null;

export function getLtcTableRgba32f(): Float32Array<ArrayBuffer> {
  if (cachedLtcTable) return cachedLtcTable;
  const bin = atob(LTC_TABLE_BASE64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const src = new Float32Array(bytes.buffer);
  const dst = new Float32Array(new ArrayBuffer(16 * 16 * 4 * 4));
  dst.set(src.subarray(0, 16 * 16 * 4));
  cachedLtcTable = dst;
  return dst;
}

const STUDIO_TARGET: Vec3 = [0, -0.01, 0.05];

function add3(a: Vec3, b: Vec3, scale = 1): Vec3 {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
}

function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function rectFaceFormFactor(w: number, h: number, dist: number): number {
  const x = w / (2 * dist);
  const y = h / (2 * dist);
  const p = Math.sqrt(1 + x * x);
  const q = Math.sqrt(1 + y * y);
  return 2 * ((x / p) * Math.atan(y / p) + (y / q) * Math.atan(x / q));
}

function kelvinTint(tempK: number): Vec3 {
  if (tempK >= 5550) return [0.992, 0.998, 1.018];
  if (tempK <= 5470) return [1.008, 0.999, 0.978];
  return [1.0, 1.0, 1.0];
}

export interface StudioSoftbox {
  center: Vec3;
  halfU: Vec3;
  halfV: Vec3;
  radiance: Vec3;
  area: number;
  blockerZ: number;
}

function makeSoftbox(
  width: number,
  height: number,
  dist: number,
  yawDeg: number,
  pitchDeg: number,
  irradiance: number,
  tempK: number,
  blockerZ = 0,
): StudioSoftbox {
  const y = (yawDeg * Math.PI) / 180;
  const e = (pitchDeg * Math.PI) / 180;
  const d: Vec3 = [
    Math.sin(y) * Math.cos(e),
    Math.sin(e),
    Math.cos(y) * Math.cos(e),
  ];
  const center = add3(STUDIO_TARGET, d, dist);
  const uDir = normalize3(cross3([0, 1, 0], d));
  const vDir = cross3(d, uDir);
  const tint = kelvinTint(tempK);
  const form =
    0.65 * rectFaceFormFactor(width, height, dist) +
    0.35 * rectFaceFormFactor(0.55 * width, 0.55 * height, dist);
  const radScale = irradiance / Math.max(form, 1e-4);
  return {
    center,
    halfU: scale3(uDir, width * 0.5),
    halfV: scale3(vDir, height * 0.5),
    radiance: scale3(tint, radScale),
    area: width * height,
    blockerZ,
  };
}

function rotateSoftbox(
  box: StudioSoftbox,
  yawDeg: number,
  pitchDeg: number,
): StudioSoftbox {
  const yr = (yawDeg * Math.PI) / 180;
  const pr = (pitchDeg * Math.PI) / 180;
  const c = Math.cos(pr);
  const s = Math.sin(pr);
  const C = Math.cos(yr);
  const S = Math.sin(yr);
  const rot = (v: Vec3): Vec3 => {
    const q = v[2] * c - v[1] * s;
    return [v[0] * C + q * S, v[1] * c + v[2] * s, q * C - v[0] * S];
  };
  const rel = add3(box.center, STUDIO_TARGET, -1);
  return {
    ...box,
    center: add3(STUDIO_TARGET, rot(rel)),
    halfU: rot(box.halfU),
    halfV: rot(box.halfV),
  };
}

export function computeStudioSoftboxes(
  camYawRad: number,
  camPitchRad: number,
  knobs: NobodyKnobs,
  flashlightActive: number,
): readonly [StudioSoftbox, StudioSoftbox, StudioSoftbox] {
  const yawDeg = (camYawRad * 180) / Math.PI;
  const pitchDeg = (camPitchRad * 180) / Math.PI;
  const studioDim = 1 - 0.84 * flashlightActive;

  const keyBase = makeSoftbox(
    1.25,
    2.1,
    1.3,
    -44,
    43,
    Math.PI * knobs.keyIntensity * studioDim,
    5600,
    0,
  );
  const fillBase = makeSoftbox(
    3.6,
    2.4,
    1.7,
    87,
    15,
    Math.PI * knobs.fillIntensity * studioDim,
    5600,
    0,
  );
  const rimBlocker = 0.052 + 0.0008 * Math.max(0, -yawDeg);
  const rimBase = makeSoftbox(
    0.3,
    1.4,
    1.4,
    129,
    27,
    Math.PI * knobs.rimIntensity * studioDim,
    5450,
    rimBlocker,
  );

  const rimYaw =
    yawDeg > 0
      ? yawDeg - 20 * Math.min(1, yawDeg / 30)
      : 0.825 * yawDeg + 0.35 * Math.min(0, yawDeg + 60);

  return [
    rotateSoftbox(keyBase, 0.8 * yawDeg, 0.2 * pitchDeg),
    rotateSoftbox(fillBase, 0.85 * yawDeg, 0.5 * pitchDeg),
    rotateSoftbox(rimBase, rimYaw, 1.0 * pitchDeg),
  ];
}

export interface ShadowAtlasData {
  viewProj: Float32Array<ArrayBuffer>[];
  lightOrigin: Float32Array<ArrayBuffer>[];
  lightFwd: Float32Array<ArrayBuffer>[];
}

export function createShadowAtlasData(): ShadowAtlasData {
  return {
    viewProj: Array.from(
      { length: 16 },
      () => new Float32Array(new ArrayBuffer(16 * 4)),
    ),
    lightOrigin: Array.from(
      { length: 16 },
      () => new Float32Array(new ArrayBuffer(4 * 4)),
    ),
    lightFwd: Array.from(
      { length: 16 },
      () => new Float32Array(new ArrayBuffer(4 * 4)),
    ),
  };
}

const SHADOW_FOCUS: Vec3 = [0, -0.02, 0.02];

export function fillShadowAtlasData(
  keyBox: StudioSoftbox,
  rimBox: StudioSoftbox,
  out: ShadowAtlasData,
): void {
  const lightProj = orthoMatrix(-0.24, 0.24, -0.28, 0.2, 0.5, 2.35);

  const writeView = (tileIdx: number, origin: Vec3, box: StudioSoftbox) => {
    const view = lookAtMatrix(origin, SHADOW_FOCUS, [0, 1, 0]);
    const vp = multiplyMat4(lightProj, view);
    out.viewProj[tileIdx].set(vp);
    const lo = out.lightOrigin[tileIdx];
    lo[0] = origin[0];
    lo[1] = origin[1];
    lo[2] = origin[2];
    lo[3] = 1;
    const fwd = normalize3(cross3(box.halfV, box.halfU));
    const lf = out.lightFwd[tileIdx];
    lf[0] = fwd[0];
    lf[1] = fwd[1];
    lf[2] = fwd[2];
    lf[3] = 0;
  };

  let tile = 0;
  for (let row = 0; row < 3; row++) {
    const tv = ((row + 0.5) / 3) * 2 - 1;
    for (let col = 0; col < 4; col++) {
      const tu = ((col + 0.5) / 4) * 2 - 1;
      const origin: Vec3 = [
        keyBox.center[0] + keyBox.halfU[0] * tu * 0.85 + keyBox.halfV[0] * tv * 0.85,
        keyBox.center[1] + keyBox.halfU[1] * tu * 0.85 + keyBox.halfV[1] * tv * 0.85,
        keyBox.center[2] + keyBox.halfU[2] * tu * 0.85 + keyBox.halfV[2] * tv * 0.85,
      ];
      writeView(tile++, origin, keyBox);
    }
  }

  for (let row = 0; row < 2; row++) {
    const tv = ((row + 0.5) / 2) * 2 - 1;
    for (let col = 0; col < 2; col++) {
      const tu = ((col + 0.5) / 2) * 2 - 1;
      const origin: Vec3 = [
        rimBox.center[0] + rimBox.halfU[0] * tu * 0.8 + rimBox.halfV[0] * tv * 0.8,
        rimBox.center[1] + rimBox.halfU[1] * tu * 0.8 + rimBox.halfV[1] * tv * 0.8,
        rimBox.center[2] + rimBox.halfU[2] * tu * 0.8 + rimBox.halfV[2] * tv * 0.8,
      ];
      writeView(tile++, origin, rimBox);
    }
  }
}
