import * as THREE from "three";

export type Vec3 = [number, number, number];

export interface RawMeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
}

function createEmptyMesh(): RawMeshData {
  return { positions: [], normals: [], uvs: [] };
}

function vecSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vecNormalize(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function pushVertex(
  out: RawMeshData,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  u = 0,
  v = 0,
): void {
  out.positions.push(px, py, pz);
  out.normals.push(nx, ny, nz);
  out.uvs.push(u, v);
}

type Vert8 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function pushTri(out: RawMeshData, a: Vert8, b: Vert8, c: Vert8): void {
  pushVertex(out, a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]);
  pushVertex(out, b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]);
  pushVertex(out, c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]);
}

export function buildCylinder(
  rBottom: number,
  rTop: number,
  zBottom: number,
  zTop: number,
  segments = 64,
  capped = true,
): RawMeshData {
  const out = createEmptyMesh();
  const slope = (rBottom - rTop) / (zTop - zBottom || 1);
  for (let i = 0; i < segments; i++) {
    const u0 = i / segments;
    const u1 = (i + 1) / segments;
    const a0 = u0 * Math.PI * 2;
    const a1 = u1 * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const n0 = vecNormalize([c0, s0, slope]);
    const n1 = vecNormalize([c1, s1, slope]);
    const pA: Vert8 = [rBottom * c0, rBottom * s0, zBottom, ...n0, u0, 0];
    const pB: Vert8 = [rBottom * c1, rBottom * s1, zBottom, ...n1, u1, 0];
    const pC: Vert8 = [rTop * c1, rTop * s1, zTop, ...n1, u1, 1];
    const pD: Vert8 = [rTop * c0, rTop * s0, zTop, ...n0, u0, 1];
    pushTri(out, pA, pB, pC);
    pushTri(out, pA, pC, pD);
    if (capped) {
      pushTri(
        out,
        [0, 0, zTop, 0, 0, 1, 0.5, 0.5],
        [rTop * c0, rTop * s0, zTop, 0, 0, 1, 0.5 + 0.5 * c0, 0.5 + 0.5 * s0],
        [rTop * c1, rTop * s1, zTop, 0, 0, 1, 0.5 + 0.5 * c1, 0.5 + 0.5 * s1],
      );
      pushTri(
        out,
        [0, 0, zBottom, 0, 0, -1, 0.5, 0.5],
        [
          rBottom * c1,
          rBottom * s1,
          zBottom,
          0,
          0,
          -1,
          0.5 + 0.5 * c1,
          0.5 + 0.5 * s1,
        ],
        [
          rBottom * c0,
          rBottom * s0,
          zBottom,
          0,
          0,
          -1,
          0.5 + 0.5 * c0,
          0.5 + 0.5 * s0,
        ],
      );
    }
  }
  return out;
}

export function reorientZtoX(data: RawMeshData): RawMeshData {
  const { positions, normals } = data;
  for (let i = 0; i < positions.length; i += 3) {
    const px = positions[i]!;
    const py = positions[i + 1]!;
    const pz = positions[i + 2]!;
    positions[i] = pz;
    positions[i + 1] = px;
    positions[i + 2] = py;

    const nx = normals[i]!;
    const ny = normals[i + 1]!;
    const nz = normals[i + 2]!;
    normals[i] = nz;
    normals[i + 1] = nx;
    normals[i + 2] = ny;
  }
  return data;
}

export function buildCylinderX(
  radius: number,
  x0: number,
  x1: number,
  segments = 24,
): RawMeshData {
  return reorientZtoX(buildCylinder(radius, radius, x0, x1, segments, true));
}

export function buildBox(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): RawMeshData {
  const out = createEmptyMesh();
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3) => {
    pushTri(out, [...a, ...n, 0, 0], [...b, ...n, 1, 0], [...c, ...n, 1, 1]);
    pushTri(out, [...a, ...n, 0, 0], [...c, ...n, 1, 1], [...d, ...n, 0, 1]);
  };
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [0, 0, -1]);
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [0, 1, 0]);
  quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
  quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [-1, 0, 0]);
  return out;
}

export function buildPolarAnnulus(
  rInner: number,
  rOuter: number,
  radialSteps = 56,
  angularSteps = 192,
): RawMeshData {
  const out = createEmptyMesh();
  const pt = (ir: number, ia: number): Vert8 => {
    const r = rInner + ((rOuter - rInner) * ir) / radialSteps;
    const a = (ia / angularSteps) * Math.PI * 2;
    const x = r * Math.cos(a);
    const y = r * Math.sin(a);
    return [x, y, 0, 0, 0, 1, x / (2 * rOuter) + 0.5, y / (2 * rOuter) + 0.5];
  };
  for (let ir = 0; ir < radialSteps; ir++) {
    for (let ia = 0; ia < angularSteps; ia++) {
      pushTri(out, pt(ir, ia), pt(ir + 1, ia), pt(ir + 1, ia + 1));
      pushTri(out, pt(ir, ia), pt(ir + 1, ia + 1), pt(ir, ia + 1));
    }
  }
  return out;
}

export function buildLatheProfile(
  profile: readonly [number, number][],
  segments = 72,
): RawMeshData {
  const out = createEmptyMesh();
  let maxR = 1e-4;
  for (const [r] of profile) {
    if (r > maxR) maxR = r;
  }
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, z0] = profile[k]!;
    const [r1, z1] = profile[k + 1]!;
    const segLen = Math.hypot(r1 - r0, z1 - z0) || 1;
    const nr = (z1 - z0) / segLen;
    const nz = -(r1 - r0) / segLen;
    const isTopCap = Math.abs(nz) > 0.7;
    const v0 = k / Math.max(1, profile.length - 1);
    const v1 = (k + 1) / Math.max(1, profile.length - 1);

    for (let i = 0; i < segments; i++) {
      const u0 = i / segments;
      const u1 = (i + 1) / segments;
      const a0 = u0 * Math.PI * 2;
      const a1 = u1 * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const pA: Vert8 = [
        r0 * c0,
        r0 * s0,
        z0,
        nr * c0,
        nr * s0,
        nz,
        isTopCap ? 0.5 + (r0 * c0) / (2 * maxR) : u0,
        isTopCap ? 0.5 + (r0 * s0) / (2 * maxR) : v0,
      ];
      const pB: Vert8 = [
        r0 * c1,
        r0 * s1,
        z0,
        nr * c1,
        nr * s1,
        nz,
        isTopCap ? 0.5 + (r0 * c1) / (2 * maxR) : u1,
        isTopCap ? 0.5 + (r0 * s1) / (2 * maxR) : v0,
      ];
      const pC: Vert8 = [
        r1 * c1,
        r1 * s1,
        z1,
        nr * c1,
        nr * s1,
        nz,
        isTopCap ? 0.5 + (r1 * c1) / (2 * maxR) : u1,
        isTopCap ? 0.5 + (r1 * s1) / (2 * maxR) : v1,
      ];
      const pD: Vert8 = [
        r1 * c0,
        r1 * s0,
        z1,
        nr * c0,
        nr * s0,
        nz,
        isTopCap ? 0.5 + (r1 * c0) / (2 * maxR) : u0,
        isTopCap ? 0.5 + (r1 * s0) / (2 * maxR) : v1,
      ];
      pushTri(out, pA, pB, pC);
      pushTri(out, pA, pC, pD);
    }
  }
  return out;
}

export function sampleCubicBezier(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  steps = 32,
): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    pts.push([
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
      a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2],
    ]);
  }
  return pts;
}

export function buildSweptTube(
  path: readonly Vec3[],
  radius: number,
  radialSegments = 16,
): RawMeshData {
  const out = createEmptyMesh();
  const rings: Vert8[][] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const a = path[Math.max(0, i - 1)]!;
    const b = path[Math.min(path.length - 1, i + 1)]!;
    const tangent = vecNormalize(vecSub(b, a));
    const normal = vecNormalize(vecCross([0, 0, 1], tangent));
    const binormal = vecCross(tangent, normal);
    const vCoord = i / Math.max(1, path.length - 1);
    const ring: Vert8[] = [];
    for (let j = 0; j <= radialSegments; j++) {
      const uCoord = j / radialSegments;
      const ang = uCoord * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const dir: Vec3 = [
        normal[0] * c + binormal[0] * s,
        normal[1] * c + binormal[1] * s,
        normal[2] * c + binormal[2] * s,
      ];
      ring.push([
        p[0] + radius * dir[0],
        p[1] + radius * dir[1],
        p[2] + radius * dir[2],
        dir[0],
        dir[1],
        dir[2],
        uCoord,
        vCoord,
      ]);
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < radialSegments; j++) {
      pushTri(out, rings[i]![j]!, rings[i + 1]![j + 1]!, rings[i + 1]![j]!);
      pushTri(out, rings[i]![j]!, rings[i]![j + 1]!, rings[i + 1]![j + 1]!);
    }
  }
  return out;
}

export function buildChamferedBox(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  cornerRadius = 0.004,
  chamfer = 0.001,
  arcSteps = 6,
): RawMeshData {
  const outline: [number, number, number, number][] = [];
  const corners: readonly [number, number, number][] = [
    [x1 - cornerRadius, y1 - cornerRadius, 0],
    [x0 + cornerRadius, y1 - cornerRadius, 0.5],
    [x0 + cornerRadius, y0 + cornerRadius, 1],
    [x1 - cornerRadius, y0 + cornerRadius, 1.5],
  ];
  for (const [cx, cy, aStart] of corners) {
    for (let i = 0; i <= arcSteps; i++) {
      const ang = (aStart + (0.5 * i) / arcSteps) * Math.PI;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      outline.push([cx + cornerRadius * c, cy + cornerRadius * s, c, s]);
    }
  }
  const out = createEmptyMesh();
  const zChamfer = z1 - chamfer;
  const k = Math.SQRT1_2;
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  const spanX = Math.max(1e-5, x1 - x0);
  const spanY = Math.max(1e-5, y1 - y0);
  const uvX = (x: number) => (x - x0) / spanX;
  const uvY = (y: number) => (y - y0) / spanY;

  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!;
    const b = outline[(i + 1) % outline.length]!;
    const ai: [number, number] = [a[0] - a[2] * chamfer, a[1] - a[3] * chamfer];
    const bi: [number, number] = [b[0] - b[2] * chamfer, b[1] - b[3] * chamfer];

    pushTri(
      out,
      [a[0], a[1], z0, a[2], a[3], 0, uvX(a[0]), uvY(a[1])],
      [b[0], b[1], z0, b[2], b[3], 0, uvX(b[0]), uvY(b[1])],
      [b[0], b[1], zChamfer, b[2], b[3], 0, uvX(b[0]), uvY(b[1])],
    );
    pushTri(
      out,
      [a[0], a[1], z0, a[2], a[3], 0, uvX(a[0]), uvY(a[1])],
      [b[0], b[1], zChamfer, b[2], b[3], 0, uvX(b[0]), uvY(b[1])],
      [a[0], a[1], zChamfer, a[2], a[3], 0, uvX(a[0]), uvY(a[1])],
    );
    pushTri(
      out,
      [a[0], a[1], zChamfer, a[2] * k, a[3] * k, k, uvX(a[0]), uvY(a[1])],
      [b[0], b[1], zChamfer, b[2] * k, b[3] * k, k, uvX(b[0]), uvY(b[1])],
      [bi[0], bi[1], z1, b[2] * k, b[3] * k, k, uvX(bi[0]), uvY(bi[1])],
    );
    pushTri(
      out,
      [a[0], a[1], zChamfer, a[2] * k, a[3] * k, k, uvX(a[0]), uvY(a[1])],
      [bi[0], bi[1], z1, b[2] * k, b[3] * k, k, uvX(bi[0]), uvY(bi[1])],
      [ai[0], ai[1], z1, a[2] * k, a[3] * k, k, uvX(ai[0]), uvY(ai[1])],
    );
    pushTri(
      out,
      [midX, midY, z1, 0, 0, 1, 0.5, 0.5],
      [ai[0], ai[1], z1, 0, 0, 1, uvX(ai[0]), uvY(ai[1])],
      [bi[0], bi[1], z1, 0, 0, 1, uvX(bi[0]), uvY(bi[1])],
    );
    pushTri(
      out,
      [midX, midY, z0, 0, 0, -1, 0.5, 0.5],
      [b[0], b[1], z0, 0, 0, -1, uvX(b[0]), uvY(b[1])],
      [a[0], a[1], z0, 0, 0, -1, uvX(a[0]), uvY(a[1])],
    );
  }
  return out;
}

export type MergeEntry = RawMeshData | [RawMeshData, Vec3];

export function mergeMeshParts(...parts: MergeEntry[]): RawMeshData {
  const out = createEmptyMesh();
  for (const entry of parts) {
    const [data, shift]: [RawMeshData, Vec3] = Array.isArray(entry)
      ? entry
      : [entry, [0, 0, 0]];
    const { positions, normals, uvs } = data;
    for (let i = 0; i < positions.length; i += 3) {
      out.positions.push(
        positions[i]! + shift[0],
        positions[i + 1]! + shift[1],
        positions[i + 2]! + shift[2],
      );
      out.normals.push(normals[i]!, normals[i + 1]!, normals[i + 2]!);
    }
    for (let i = 0; i < uvs.length; i++) {
      out.uvs.push(uvs[i]!);
    }
  }
  return out;
}

export function toBufferGeometry(data: RawMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(data.positions, 3),
  );
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(data.normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}
