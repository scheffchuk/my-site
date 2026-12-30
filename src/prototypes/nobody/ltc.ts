import { cross3, normalize3 } from "./math";
import type { NobodyKnobs, Vec3 } from "./types";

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

interface StudioSoftbox {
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
