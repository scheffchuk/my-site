import { clamp } from "./data";
import { LEFT_EYE_CENTER_M, RIGHT_EYE_CENTER_M } from "./geometry";

export type Vec3 = [number, number, number];

export function normalize3(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

export function eulerYxzMatrix(
  yaw: number,
  pitch: number,
  roll: number,
  tx: number,
  ty: number,
  tz: number,
  scale: number,
  out: Float32Array,
): Float32Array {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  const cz = Math.cos(roll);
  const sz = Math.sin(roll);

  const m00 = (cy * cz + sy * sx * sz) * scale;
  const m01 = sz * cx * scale;
  const m02 = (-sy * cz + cy * sx * sz) * scale;

  const m10 = (-cy * sz + sy * sx * cz) * scale;
  const m11 = cz * cx * scale;
  const m12 = (sy * sz + cy * sx * cz) * scale;

  const m20 = sy * cx * scale;
  const m21 = -sx * scale;
  const m22 = cy * cx * scale;

  out[0] = m00;
  out[1] = m01;
  out[2] = m02;
  out[3] = 0;

  out[4] = m10;
  out[5] = m11;
  out[6] = m12;
  out[7] = 0;

  out[8] = m20;
  out[9] = m21;
  out[10] = m22;
  out[11] = 0;

  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function mulMat4(
  a: Float32Array,
  b: Float32Array,
  out: Float32Array,
): Float32Array {
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function computeStudioLightDirs(
  camYaw: number,
  camPitch: number,
): {
  key: Vec3;
  fill: Vec3;
  rim: Vec3;
} {
  const dirFromDeg = (azDeg: number, elDeg: number): Vec3 => {
    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    return [
      Math.sin(az) * Math.cos(el),
      Math.sin(el),
      Math.cos(az) * Math.cos(el),
    ];
  };

  const yawDeg = (camYaw * 180) / Math.PI;
  const pitchDeg = (camPitch * 180) / Math.PI;

  return {
    key: dirFromDeg(-44 + yawDeg * 0.72, 41 + pitchDeg * 0.25),
    fill: dirFromDeg(87 + yawDeg * 0.82, 16 + pitchDeg * 0.45),
    rim: dirFromDeg(131 + yawDeg * 0.76, 28 + pitchDeg * 0.8),
  };
}

export function computeEyeTransform(
  side: 1 | -1,
  headModel: Float32Array,
  headNormalMat: Float32Array,
  gazeYaw: number,
  gazePitch: number,
  interpupillaryM: number,
  headScale: number,
  outModel: Float32Array,
  outNormal: Float32Array,
): void {
  const base = side > 0 ? LEFT_EYE_CENTER_M : RIGHT_EYE_CENTER_M;
  const halfIpd = interpupillaryM * 0.5;
  const cx = side * halfIpd * (headScale / 1.0);
  const cy = base[1] * headScale;
  const cz = base[2] * headScale;

  const kappaYaw = side * 0.045;
  const localEye = new Float32Array(16);
  const localNormal = new Float32Array(16);

  eulerYxzMatrix(
    clamp(gazeYaw * 0.78 + kappaYaw, -0.5, 0.5),
    clamp(-gazePitch * 0.78, -0.35, 0.35),
    0,
    cx,
    cy,
    cz,
    headScale,
    localEye,
  );
  eulerYxzMatrix(
    clamp(gazeYaw * 0.78 + kappaYaw, -0.5, 0.5),
    clamp(-gazePitch * 0.78, -0.35, 0.35),
    0,
    0,
    0,
    0,
    1,
    localNormal,
  );

  mulMat4(headModel, localEye, outModel);
  mulMat4(headNormalMat, localNormal, outNormal);
}

export function intersectHeadEllipsoid(
  rayOrigin: Vec3,
  rayDir: Vec3,
  headScale = 1,
): { point: Vec3; distance: number; isFace: boolean } | null {
  const cx = 0;
  const cy = 0.008 * headScale;
  const cz = 0.012 * headScale;
  const rx = 0.082 * headScale;
  const ry = 0.116 * headScale;
  const rz = 0.104 * headScale;

  const ox = (rayOrigin[0] - cx) / rx;
  const oy = (rayOrigin[1] - cy) / ry;
  const oz = (rayOrigin[2] - cz) / rz;

  const dx = rayDir[0] / rx;
  const dy = rayDir[1] / ry;
  const dz = rayDir[2] / rz;

  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t <= 0) return null;

  const px = rayOrigin[0] + rayDir[0] * t;
  const py = rayOrigin[1] + rayDir[1] * t;
  const pz = rayOrigin[2] + rayDir[2] * t;

  const isFace = pz > 0.025 && py > -0.105 && py < 0.095;
  return { point: [px, py, pz], distance: t, isFace };
}
