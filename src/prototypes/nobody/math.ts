import type { HeadMeta, Vec3 } from "./types";

export type { Vec3 };

export function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function eulerYxzMatrix(
  yaw: number,
  pitch: number,
  roll: number,
): Float32Array<ArrayBuffer> {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  const cz = Math.cos(roll);
  const sz = Math.sin(roll);

  const m00 = cy * cz + sy * sx * sz;
  const m01 = cz * sy * sx - cy * sz;
  const m02 = cx * sy;

  const m10 = cx * sz;
  const m11 = cx * cz;
  const m12 = -sx;

  const m20 = cy * sx * sz - cz * sy;
  const m21 = cy * cz * sx + sy * sz;
  const m22 = cy * cx;

  return new Float32Array([
    m00,
    m10,
    m20,
    0,
    m01,
    m11,
    m21,
    0,
    m02,
    m12,
    m22,
    0,
    0,
    0,
    0,
    1,
  ]);
}

export function multiplyMat4(
  a: Float32Array,
  b: Float32Array,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(64));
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

export function lookAtMatrix(
  eye: Vec3,
  target: Vec3,
  up: Vec3,
): Float32Array<ArrayBuffer> {
  const f = normalize3([
    target[0] - eye[0],
    target[1] - eye[1],
    target[2] - eye[2],
  ]);
  const s = normalize3(cross3(f, up));
  const u = cross3(s, f);
  return new Float32Array([
    s[0],
    u[0],
    -f[0],
    0,
    s[1],
    u[1],
    -f[1],
    0,
    s[2],
    u[2],
    -f[2],
    0,
    -dot3(s, eye),
    -dot3(u, eye),
    dot3(f, eye),
    1,
  ]);
}

export function perspectiveMatrix(
  fovYRad: number,
  aspect: number,
  near: number,
  far: number,
): Float32Array<ArrayBuffer> {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    far * nf,
    -1,
    0,
    0,
    near * far * nf,
    0,
  ]);
}

export function orthoMatrix(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): Float32Array<ArrayBuffer> {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  return new Float32Array([
    -2 * lr,
    0,
    0,
    0,
    0,
    -2 * bt,
    0,
    0,
    0,
    0,
    nf,
    0,
    (left + right) * lr,
    (top + bottom) * bt,
    near * nf,
    1,
  ]);
}

function transformPoint3(m: Float32Array, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function interpolateEyeCenter(
  meta: HeadMeta,
  weights: readonly [number, number, number, number],
  side: 0 | 1,
): Vec3 {
  const e8 = meta.eyes["8"][side];
  const e24 = meta.eyes["24"][side];
  const e58 = meta.eyes["58"][side];
  const e90 = meta.eyes["90"][side];
  return [
    weights[0] * e8[0] +
      weights[1] * e24[0] +
      weights[2] * e58[0] +
      weights[3] * e90[0],
    weights[0] * e8[1] +
      weights[1] * e24[1] +
      weights[2] * e58[1] +
      weights[3] * e90[1],
    weights[0] * e8[2] +
      weights[1] * e24[2] +
      weights[2] * e58[2] +
      weights[3] * e90[2],
  ];
}

export function computeEyeTransform(
  headMatrix: Float32Array,
  eyeCenter: Vec3,
  gazeYaw: number,
  gazePitch: number,
): Float32Array<ArrayBuffer> {
  const worldCenter = transformPoint3(headMatrix, eyeCenter);
  const gazeRot = eulerYxzMatrix(gazeYaw, -gazePitch, 0);
  const rot = multiplyMat4(headMatrix, gazeRot);
  rot[12] = worldCenter[0];
  rot[13] = worldCenter[1];
  rot[14] = worldCenter[2];
  return rot;
}

export interface EllipsoidHit {
  point: Vec3;
  normal: Vec3;
  distance: number;
  isFace: boolean;
}

export function intersectHeadEllipsoid(
  rayOrigin: Vec3,
  rayDir: Vec3,
): EllipsoidHit | null {
  const center: Vec3 = [0, 0.0, 0.008];
  const radii: Vec3 = [0.088, 0.118, 0.104];
  const ox = (rayOrigin[0] - center[0]) / radii[0];
  const oy = (rayOrigin[1] - center[1]) / radii[1];
  const oz = (rayOrigin[2] - center[2]) / radii[2];
  const dx = rayDir[0] / radii[0];
  const dy = rayDir[1] / radii[1];
  const dz = rayDir[2] / radii[2];

  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const sqrtD = Math.sqrt(disc);
  const t0 = (-b - sqrtD) / (2 * a);
  const t1 = (-b + sqrtD) / (2 * a);
  const t = t0 > 0.01 ? t0 : t1 > 0.01 ? t1 : -1;
  if (t < 0) return null;

  const px = rayOrigin[0] + rayDir[0] * t;
  const py = rayOrigin[1] + rayDir[1] * t;
  const pz = rayOrigin[2] + rayDir[2] * t;

  const normal = normalize3([
    (px - center[0]) / (radii[0] * radii[0]),
    (py - center[1]) / (radii[1] * radii[1]),
    (pz - center[2]) / (radii[2] * radii[2]),
  ]);

  const isFace = pz > 0.032 && py > -0.1 && py < 0.068 && Math.abs(px) < 0.082;
  return {
    point: [px, py, pz],
    normal,
    distance: t,
    isFace,
  };
}
