import {
  ATLAS_COLS,
  ATLAS_ROWS,
  BOARD_DIMS,
  KEYS_82,
  UNIT_WORLD,
  WORLD_PER_MM,
} from "./data";
import type { KeyDef } from "./types";

export const VERTEX_FLOATS = 16;

export interface RawMesh {
  readonly vertices: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  readonly vertexCount: number;
}

export interface KeyboardMeshes {
  readonly keycaps: RawMesh;
  readonly topFrame: RawMesh;
  readonly switches: RawMesh;
  readonly pcb: RawMesh;
  readonly internalFoam: RawMesh;
  readonly bottomShell: RawMesh;
  readonly translucent: RawMesh;
  readonly shadowPlane: RawMesh;
}

export const KEYCAP_BASE_Y = 0.192;
export const KEYCAP_ROW_HEIGHTS = [
  0.094, 0.092, 0.079, 0.074, 0.08, 0.084,
] as const;
const KEYCAP_ROW_TILTS = [0.11, 0.1, 0.042, -0.03, -0.092, -0.1] as const;

const TAN_TYPING_ANGLE = Math.tan(BOARD_DIMS.typingAngleRad);
const DESK_WORLD_Y = -0.042;
const DESK_LOCAL_OFFSET = DESK_WORLD_Y / Math.cos(BOARD_DIMS.typingAngleRad);

function deskLocalY(z: number): number {
  return DESK_LOCAL_OFFSET + z * TAN_TYPING_ANGLE;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface LoftRing {
  readonly y: number;
  readonly insetX: number;
  readonly insetZ: number;
  readonly radius: number;
  readonly ao: number;
  readonly dishWeight: number;
  readonly topMask: number;
}

function sampleRoundedRectPoints(
  rx: number,
  rz: number,
  rad: number,
  cornerSteps: number,
  edgeDivs: number,
): [number, number][] {
  const r = Math.max(0.001, Math.min(rx - 0.0005, rz - 0.0005, rad));
  const pts: [number, number][] = [];
  const cornerCenters: readonly [number, number, number][] = [
    [rx - r, -(rz - r), -Math.PI * 0.5],
    [rx - r, rz - r, 0],
    [-(rx - r), rz - r, Math.PI * 0.5],
    [-(rx - r), -(rz - r), Math.PI],
  ];

  for (let c = 0; c < 4; c++) {
    const [ccx, ccz, startAng] = cornerCenters[c];
    for (let s = 0; s <= cornerSteps; s++) {
      const ang = startAng + (s / cornerSteps) * (Math.PI * 0.5);
      pts.push([ccx + Math.cos(ang) * r, ccz + Math.sin(ang) * r]);
    }
    const [ncx, ncz, nStart] = cornerCenters[(c + 1) % 4];
    const endAng = startAng + Math.PI * 0.5;
    const ax = ccx + Math.cos(endAng) * r;
    const az = ccz + Math.sin(endAng) * r;
    const bx = ncx + Math.cos(nStart) * r;
    const bz = ncz + Math.sin(nStart) * r;
    for (let e = 1; e < edgeDivs; e++) {
      const t = e / edgeDivs;
      pts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  return pts;
}

class MeshBuilder {
  private verts: number[] = [];
  private idx: number[] = [];

  addVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    keyIndex: number,
    layerId: number,
    flag: number,
    shadeId: number,
    ao: number,
    topMask: number,
    localZ: number,
  ): number {
    const id = this.verts.length / VERTEX_FLOATS;
    this.verts.push(
      px,
      py,
      pz,
      nx,
      ny,
      nz,
      u,
      v,
      keyIndex,
      layerId,
      flag,
      shadeId,
      ao,
      topMask,
      localZ,
      0,
    );
    return id;
  }

  addQuad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }

  addTri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  addFlatQuad(
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    p2: readonly [number, number, number],
    p3: readonly [number, number, number],
    uv0: readonly [number, number],
    uv1: readonly [number, number],
    uv2: readonly [number, number],
    uv3: readonly [number, number],
    keyIndex: number,
    layerId: number,
    flag: number,
    shadeId: number,
    ao0 = 1,
    ao1 = 1,
    ao2 = 1,
    ao3 = 1,
    topMask = 0,
  ): void {
    const ux = p1[0] - p0[0];
    const uy = p1[1] - p0[1];
    const uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0];
    const vy = p3[1] - p0[1];
    const vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const i0 = this.addVertex(
      p0[0],
      p0[1],
      p0[2],
      nx,
      ny,
      nz,
      uv0[0],
      uv0[1],
      keyIndex,
      layerId,
      flag,
      shadeId,
      ao0,
      topMask,
      0,
    );
    const i1 = this.addVertex(
      p1[0],
      p1[1],
      p1[2],
      nx,
      ny,
      nz,
      uv1[0],
      uv1[1],
      keyIndex,
      layerId,
      flag,
      shadeId,
      ao1,
      topMask,
      0,
    );
    const i2 = this.addVertex(
      p2[0],
      p2[1],
      p2[2],
      nx,
      ny,
      nz,
      uv2[0],
      uv2[1],
      keyIndex,
      layerId,
      flag,
      shadeId,
      ao2,
      topMask,
      0,
    );
    const i3 = this.addVertex(
      p3[0],
      p3[1],
      p3[2],
      nx,
      ny,
      nz,
      uv3[0],
      uv3[1],
      keyIndex,
      layerId,
      flag,
      shadeId,
      ao3,
      topMask,
      0,
    );
    this.addQuad(i0, i1, i2, i3);
  }

  addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    keyIndex: number,
    layerId: number,
    flag: number,
    shadeId: number,
    topUv: readonly [number, number, number, number] = [0, 0, 1, 1],
    bottomAo = 0.72,
    topAo = 1.0,
  ): void {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const x0 = cx - hx;
    const x1 = cx + hx;
    const y0 = cy - hy;
    const y1 = cy + hy;
    const z0 = cz - hz;
    const z1 = cz + hz;
    const [u0, v0, u1, v1] = topUv;

    this.addFlatQuad(
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u1, v0],
      keyIndex,
      layerId,
      flag,
      shadeId,
      topAo,
      topAo,
      topAo,
      topAo,
      1,
    );
    this.addFlatQuad(
      [x0, y0, z1],
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [u0, v1],
      [u0, v0],
      [u1, v0],
      [u1, v1],
      keyIndex,
      layerId,
      flag,
      shadeId,
      bottomAo,
      bottomAo,
      bottomAo,
      bottomAo,
    );
    this.addFlatQuad(
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
      keyIndex,
      layerId,
      flag,
      shadeId,
      bottomAo,
      bottomAo,
      topAo,
      topAo,
    );
    this.addFlatQuad(
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
      keyIndex,
      layerId,
      flag,
      shadeId,
      bottomAo,
      bottomAo,
      topAo,
      topAo,
    );
    this.addFlatQuad(
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
      keyIndex,
      layerId,
      flag,
      shadeId,
      bottomAo,
      bottomAo,
      topAo,
      topAo,
    );
    this.addFlatQuad(
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
      keyIndex,
      layerId,
      flag,
      shadeId,
      bottomAo,
      bottomAo,
      topAo,
      topAo,
    );
  }

  addRoundedLoft(params: {
    cx: number;
    cz: number;
    baseY: number;
    w: number;
    d: number;
    rings: readonly LoftRing[];
    cornerSteps: number;
    edgeDivs: number;
    dish: number;
    tilt: number;
    convexSpace?: boolean;
    keyIndex: number;
    layerId: number;
    flag: number;
    shadeId: number;
    uvRect: readonly [number, number, number, number];
    capTop: boolean;
    capBottom: boolean;
  }): void {
    const {
      cx,
      cz,
      baseY,
      w,
      d,
      rings,
      cornerSteps,
      edgeDivs,
      dish,
      tilt,
      convexSpace,
      keyIndex,
      layerId,
      flag,
      shadeId,
      uvRect,
      capTop,
      capBottom,
    } = params;

    const [u0, v0, u1, v1] = uvRect;
    const hw = w * 0.5;
    const hd = d * 0.5;
    const ringVerts: number[][] = [];

    const startVertId = this.verts.length / VERTEX_FLOATS;
    const startIdxLen = this.idx.length;

    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const ring = rings[rIdx];
      const rx = Math.max(0.004, hw - ring.insetX);
      const rz = Math.max(0.004, hd - ring.insetZ);
      const pts = sampleRoundedRectPoints(
        rx,
        rz,
        ring.radius,
        cornerSteps,
        edgeDivs,
      );
      const ids: number[] = [];

      for (let i = 0; i < pts.length; i++) {
        const [lx, lz] = pts[i];
        const nx = lx / Math.max(0.01, hw - 0.02);
        const nz = lz / Math.max(0.01, hd - 0.02);
        let sag = 0;
        if (dish !== 0 && ring.dishWeight > 0) {
          if (convexSpace) {
            sag = dish * (1 - Math.min(1, nz * nz));
          } else if (w > d * 1.25) {
            sag = dish * (Math.min(1, nz * nz) - 1);
          } else {
            sag =
              dish *
              (0.55 * Math.min(1, nx * nx) + 0.45 * Math.min(1, nz * nz) - 1);
          }
        }
        const py = baseY + ring.y + sag * ring.dishWeight + lz * tilt;
        const px = cx + lx;
        const pz = cz + lz;
        const u = u0 + (lx / w + 0.5) * (u1 - u0);
        const v = v0 + (lz / d + 0.5) * (v1 - v0);
        const id = this.addVertex(
          px,
          py,
          pz,
          0,
          1,
          0,
          u,
          v,
          keyIndex,
          layerId,
          flag,
          shadeId,
          ring.ao,
          ring.topMask,
          Math.max(-1, Math.min(1, lz / Math.max(0.01, hd))),
        );
        ids.push(id);
      }

      ringVerts.push(ids);
    }

    const ringCount = ringVerts[0].length;
    for (let r = 0; r < rings.length - 1; r++) {
      const a = ringVerts[r];
      const b = ringVerts[r + 1];
      for (let i = 0; i < ringCount; i++) {
        const j = (i + 1) % ringCount;
        this.addQuad(a[i], b[i], b[j], a[j]);
      }
    }

    if (capTop && dish !== 0) {
      const lastRing = rings[rings.length - 1];
      const topIds = ringVerts[rings.length - 1];
      const centerDish = convexSpace ? dish : -dish;
      const centerY = baseY + lastRing.y + centerDish * lastRing.dishWeight;
      const centerId = this.addVertex(
        cx,
        centerY,
        cz,
        0,
        1,
        0,
        (u0 + u1) * 0.5,
        (v0 + v1) * 0.5,
        keyIndex,
        layerId,
        flag,
        shadeId,
        lastRing.ao,
        lastRing.topMask,
        0,
      );
      for (let i = 0; i < ringCount; i++) {
        const j = (i + 1) % ringCount;
        this.addTri(topIds[j], topIds[i], centerId);
      }
    }

    this.computeSmoothNormals(startVertId, startIdxLen);

    if (capTop && dish === 0) {
      const lastRing = rings[rings.length - 1];
      const topSrc = ringVerts[rings.length - 1];
      const capIds: number[] = [];
      for (let i = 0; i < ringCount; i++) {
        const off = topSrc[i] * VERTEX_FLOATS;
        capIds.push(
          this.addVertex(
            this.verts[off],
            this.verts[off + 1],
            this.verts[off + 2],
            0,
            1,
            0,
            this.verts[off + 6],
            this.verts[off + 7],
            keyIndex,
            layerId,
            flag,
            shadeId,
            lastRing.ao,
            lastRing.topMask,
            0,
          ),
        );
      }
      const centerId = this.addVertex(
        cx,
        baseY + lastRing.y,
        cz,
        0,
        1,
        0,
        (u0 + u1) * 0.5,
        (v0 + v1) * 0.5,
        keyIndex,
        layerId,
        flag,
        shadeId,
        lastRing.ao,
        lastRing.topMask,
        0,
      );
      for (let i = 0; i < ringCount; i++) {
        const j = (i + 1) % ringCount;
        this.addTri(capIds[j], capIds[i], centerId);
      }
    }

    if (capBottom) {
      const firstRing = rings[0];
      const botSrc = ringVerts[0];
      const botIds: number[] = [];
      for (let i = 0; i < ringCount; i++) {
        const off = botSrc[i] * VERTEX_FLOATS;
        botIds.push(
          this.addVertex(
            this.verts[off],
            this.verts[off + 1],
            this.verts[off + 2],
            0,
            -1,
            0,
            this.verts[off + 6],
            this.verts[off + 7],
            keyIndex,
            layerId,
            flag,
            shadeId,
            firstRing.ao,
            0,
            0,
          ),
        );
      }
      const centerId = this.addVertex(
        cx,
        baseY + firstRing.y,
        cz,
        0,
        -1,
        0,
        (u0 + u1) * 0.5,
        (v0 + v1) * 0.5,
        keyIndex,
        layerId,
        flag,
        shadeId,
        firstRing.ao,
        0,
        0,
      );
      for (let i = 0; i < ringCount; i++) {
        const j = (i + 1) % ringCount;
        this.addTri(botIds[i], botIds[j], centerId);
      }
    }
  }

  addCylinder(
    axis: "x" | "y" | "z",
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    length: number,
    segments: number,
    keyIndex: number,
    layerId: number,
    flag: number,
    shadeId: number,
    ao = 0.85,
  ): void {
    const half = length * 0.5;
    const ringA: number[] = [];
    const ringB: number[] = [];
    const capA: number[] = [];
    const capB: number[] = [];

    for (let i = 0; i < segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      if (axis === "y") {
        const px = cx + c * radius;
        const pz = cz - s * radius;
        ringA.push(
          this.addVertex(
            px,
            cy - half,
            pz,
            c,
            0,
            -s,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao * 0.88,
            0,
            0,
          ),
        );
        ringB.push(
          this.addVertex(
            px,
            cy + half,
            pz,
            c,
            0,
            -s,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        capA.push(
          this.addVertex(
            px,
            cy - half,
            pz,
            0,
            -1,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao * 0.85,
            0,
            0,
          ),
        );
        capB.push(
          this.addVertex(
            px,
            cy + half,
            pz,
            0,
            1,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
      } else if (axis === "x") {
        const py = cy + c * radius;
        const pz = cz + s * radius;
        ringA.push(
          this.addVertex(
            cx - half,
            py,
            pz,
            0,
            c,
            s,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        ringB.push(
          this.addVertex(
            cx + half,
            py,
            pz,
            0,
            c,
            s,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        capA.push(
          this.addVertex(
            cx - half,
            py,
            pz,
            -1,
            0,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        capB.push(
          this.addVertex(
            cx + half,
            py,
            pz,
            1,
            0,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
      } else {
        const px = cx + c * radius;
        const py = cy + s * radius;
        ringA.push(
          this.addVertex(
            px,
            py,
            cz - half,
            c,
            s,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        ringB.push(
          this.addVertex(
            px,
            py,
            cz + half,
            c,
            s,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        capA.push(
          this.addVertex(
            px,
            py,
            cz - half,
            0,
            0,
            -1,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
        capB.push(
          this.addVertex(
            px,
            py,
            cz + half,
            0,
            0,
            1,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          ),
        );
      }
    }

    const centerA =
      axis === "y"
        ? this.addVertex(
            cx,
            cy - half,
            cz,
            0,
            -1,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao * 0.85,
            0,
            0,
          )
        : axis === "x"
          ? this.addVertex(
              cx - half,
              cy,
              cz,
              -1,
              0,
              0,
              0.5,
              0.5,
              keyIndex,
              layerId,
              flag,
              shadeId,
              ao,
              0,
              0,
            )
          : this.addVertex(
              cx,
              cy,
              cz - half,
              0,
              0,
              -1,
              0.5,
              0.5,
              keyIndex,
              layerId,
              flag,
              shadeId,
              ao,
              0,
              0,
            );
    const centerB =
      axis === "y"
        ? this.addVertex(
            cx,
            cy + half,
            cz,
            0,
            1,
            0,
            0.5,
            0.5,
            keyIndex,
            layerId,
            flag,
            shadeId,
            ao,
            0,
            0,
          )
        : axis === "x"
          ? this.addVertex(
              cx + half,
              cy,
              cz,
              1,
              0,
              0,
              0.5,
              0.5,
              keyIndex,
              layerId,
              flag,
              shadeId,
              ao,
              0,
              0,
            )
          : this.addVertex(
              cx,
              cy,
              cz + half,
              0,
              0,
              1,
              0.5,
              0.5,
              keyIndex,
              layerId,
              flag,
              shadeId,
              ao,
              0,
              0,
            );

    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      this.addQuad(ringA[i], ringA[j], ringB[j], ringB[i]);
      this.addTri(centerA, capA[j], capA[i]);
      this.addTri(centerB, capB[i], capB[j]);
    }
  }

  addSculptedWedgeShell(params: {
    outerW: number;
    outerD: number;
    innerW: number;
    innerD: number;
    cavityFloorY: number;
    cavityTopY: number;
    outerRadius: number;
    layerId: number;
    shadeId: number;
  }): void {
    const {
      outerW,
      outerD,
      innerW,
      innerD,
      cavityFloorY,
      cavityTopY,
      outerRadius,
      layerId,
      shadeId,
    } = params;

    const steps = 4;
    const edgeDivs = 16;
    const hw = outerW * 0.5;
    const hd = outerD * 0.5;
    const ihw = innerW * 0.5;
    const ihd = innerD * 0.5;

    const ringSpecs: {
      inset: number;
      rad: number;
      yFn: (z: number) => number;
      ao: number;
    }[] = [
      {
        inset: 0.054,
        rad: outerRadius - 0.016,
        yFn: (z) => deskLocalY(z),
        ao: 0.42,
      },
      {
        inset: 0.044,
        rad: outerRadius - 0.012,
        yFn: (z) => deskLocalY(z) + 0.018,
        ao: 0.52,
      },
      {
        inset: 0.04,
        rad: outerRadius - 0.01,
        yFn: (z) => {
          const step = smoothstep(-0.36, -0.2, z);
          return deskLocalY(z) + 0.02 + step * 0.054;
        },
        ao: 0.58,
      },
      {
        inset: 0.004,
        rad: outerRadius - 0.002,
        yFn: (z) => {
          const step = smoothstep(-0.36, -0.2, z);
          return deskLocalY(z) + 0.026 + step * 0.058;
        },
        ao: 0.88,
      },
      {
        inset: 0,
        rad: outerRadius,
        yFn: (z) => {
          const step = smoothstep(-0.36, -0.2, z);
          return deskLocalY(z) + 0.036 + step * 0.058;
        },
        ao: 0.94,
      },
      {
        inset: 0,
        rad: outerRadius,
        yFn: () => cavityTopY - 0.004,
        ao: 0.97,
      },
      {
        inset: 0.004,
        rad: outerRadius - 0.003,
        yFn: () => cavityTopY,
        ao: 0.99,
      },
    ];

    const startVertId = this.verts.length / VERTEX_FLOATS;
    const startIdxLen = this.idx.length;
    const outerRings: number[][] = [];

    for (const spec of ringSpecs) {
      const pts = sampleRoundedRectPoints(
        hw - spec.inset,
        hd - spec.inset,
        spec.rad,
        steps,
        edgeDivs,
      );
      const ids: number[] = [];
      for (const [px, pz] of pts) {
        ids.push(
          this.addVertex(
            px,
            spec.yFn(pz),
            pz,
            0,
            1,
            0,
            px / outerW + 0.5,
            pz / outerD + 0.5,
            -1,
            layerId,
            0,
            shadeId,
            spec.ao,
            0,
            0,
          ),
        );
      }
      outerRings.push(ids);
    }

    const n = outerRings[0].length;
    for (let r = 0; r < outerRings.length - 1; r++) {
      const a = outerRings[r];
      const b = outerRings[r + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.addQuad(a[i], b[i], b[j], a[j]);
      }
    }

    const innerTopPts = sampleRoundedRectPoints(
      ihw,
      ihd,
      0.02,
      steps,
      edgeDivs,
    );
    const innerTopRing: number[] = [];
    const innerBotRing: number[] = [];
    for (const [px, pz] of innerTopPts) {
      innerTopRing.push(
        this.addVertex(
          px,
          cavityTopY,
          pz,
          0,
          1,
          0,
          px / outerW + 0.5,
          pz / outerD + 0.5,
          -1,
          layerId,
          0,
          shadeId,
          0.95,
          1,
          0,
        ),
      );
      innerBotRing.push(
        this.addVertex(
          px,
          cavityFloorY,
          pz,
          0,
          1,
          0,
          px / outerW + 0.5,
          pz / outerD + 0.5,
          -1,
          layerId,
          0,
          shadeId,
          0.62,
          0,
          0,
        ),
      );
    }

    const topRim = outerRings[outerRings.length - 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addQuad(topRim[i], innerTopRing[i], innerTopRing[j], topRim[j]);
      this.addQuad(
        innerTopRing[i],
        innerBotRing[i],
        innerBotRing[j],
        innerTopRing[j],
      );
    }

    this.computeSmoothNormals(startVertId, startIdxLen);

    const floorIds: number[] = [];
    for (let i = 0; i < n; i++) {
      const off = innerBotRing[i] * VERTEX_FLOATS;
      floorIds.push(
        this.addVertex(
          this.verts[off],
          cavityFloorY,
          this.verts[off + 2],
          0,
          1,
          0,
          this.verts[off + 6],
          this.verts[off + 7],
          -1,
          layerId,
          0,
          shadeId,
          0.68,
          1,
          0,
        ),
      );
    }
    const floorCenter = this.addVertex(
      0,
      cavityFloorY,
      0,
      0,
      1,
      0,
      0.5,
      0.5,
      -1,
      layerId,
      0,
      shadeId,
      0.72,
      1,
      0,
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addTri(floorIds[j], floorIds[i], floorCenter);
    }

    const botSrc = outerRings[0];
    const deskNormalY = -Math.cos(BOARD_DIMS.typingAngleRad);
    const deskNormalZ = Math.sin(BOARD_DIMS.typingAngleRad);
    const botIds: number[] = [];
    for (let i = 0; i < n; i++) {
      const off = botSrc[i] * VERTEX_FLOATS;
      botIds.push(
        this.addVertex(
          this.verts[off],
          this.verts[off + 1],
          this.verts[off + 2],
          0,
          deskNormalY,
          deskNormalZ,
          this.verts[off + 6],
          this.verts[off + 7],
          -1,
          layerId,
          0,
          shadeId,
          0.48,
          0,
          0,
        ),
      );
    }
    const botCenter = this.addVertex(
      0,
      deskLocalY(0),
      0,
      0,
      deskNormalY,
      deskNormalZ,
      0.5,
      0.5,
      -1,
      layerId,
      0,
      shadeId,
      0.48,
      0,
      0,
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addTri(botIds[i], botIds[j], botCenter);
    }
  }

  addRoundedFrameBand(params: {
    outerW: number;
    outerD: number;
    innerW: number;
    innerD: number;
    innerOffsetX: number;
    yBot: number;
    yTop: number;
    outerRadius: number;
    bevel: number;
    layerId: number;
    shadeId: number;
  }): void {
    const {
      outerW,
      outerD,
      innerW,
      innerD,
      innerOffsetX,
      yBot,
      yTop,
      outerRadius,
      bevel,
      layerId,
      shadeId,
    } = params;

    const steps = 6;
    const outerPts = (inset: number, rad: number): [number, number][] =>
      sampleRoundedRectPoints(
        outerW * 0.5 - inset,
        outerD * 0.5 - inset,
        rad,
        steps,
        1,
      );

    const innerPts = (inset: number, rad: number): [number, number][] =>
      sampleRoundedRectPoints(
        innerW * 0.5 + inset,
        innerD * 0.5 + inset,
        rad,
        steps,
        1,
      ).map(([x, z]) => [x + innerOffsetX, z]);

    const profile: {
      pts: [number, number][];
      y: number;
      ao: number;
      topMask: number;
    }[] = [
      { pts: innerPts(0, 0.016), y: yBot, ao: 0.42, topMask: 0 },
      { pts: innerPts(0, 0.016), y: yTop - bevel * 0.75, ao: 0.72, topMask: 0 },
      { pts: innerPts(bevel * 0.65, 0.02), y: yTop, ao: 0.96, topMask: 1 },
      {
        pts: outerPts(bevel, outerRadius - bevel * 0.5),
        y: yTop,
        ao: 1.0,
        topMask: 1,
      },
      {
        pts: outerPts(bevel * 0.25, outerRadius - bevel * 0.15),
        y: yTop - bevel * 0.35,
        ao: 0.98,
        topMask: 0,
      },
      {
        pts: outerPts(0, outerRadius),
        y: yTop - bevel * 1.05,
        ao: 0.94,
        topMask: 0,
      },
      {
        pts: outerPts(0, outerRadius),
        y: yBot + bevel * 0.2,
        ao: 0.9,
        topMask: 0,
      },
      {
        pts: outerPts(bevel * 0.3, outerRadius - bevel * 0.15),
        y: yBot,
        ao: 0.82,
        topMask: 0,
      },
    ];

    const startVertId = this.verts.length / VERTEX_FLOATS;
    const startIdxLen = this.idx.length;
    const rings: number[][] = [];

    for (const ring of profile) {
      const ids: number[] = [];
      for (const [px, pz] of ring.pts) {
        const u = px / outerW + 0.5;
        const v = pz / outerD + 0.5;
        ids.push(
          this.addVertex(
            px,
            ring.y,
            pz,
            0,
            1,
            0,
            u,
            v,
            -1,
            layerId,
            0,
            shadeId,
            ring.ao,
            ring.topMask,
            0,
          ),
        );
      }
      rings.push(ids);
    }

    const n = rings[0].length;
    for (let r = 0; r < rings.length - 1; r++) {
      const a = rings[r];
      const b = rings[r + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.addQuad(a[i], a[j], b[j], b[i]);
      }
    }
    const last = rings[rings.length - 1];
    const first = rings[0];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addQuad(last[i], last[j], first[j], first[i]);
    }

    this.computeSmoothNormals(startVertId, startIdxLen);
  }

  private computeSmoothNormals(startVertId: number, startIdxLen: number): void {
    const endVertId = this.verts.length / VERTEX_FLOATS;
    const count = endVertId - startVertId;
    const accum = new Float32Array(count * 3);

    for (let t = startIdxLen; t < this.idx.length; t += 3) {
      const ia = this.idx[t];
      const ib = this.idx[t + 1];
      const ic = this.idx[t + 2];
      const oa = ia * VERTEX_FLOATS;
      const ob = ib * VERTEX_FLOATS;
      const oc = ic * VERTEX_FLOATS;
      const ax = this.verts[oa];
      const ay = this.verts[oa + 1];
      const az = this.verts[oa + 2];
      const ux = this.verts[ob] - ax;
      const uy = this.verts[ob + 1] - ay;
      const uz = this.verts[ob + 2] - az;
      const vx = this.verts[oc] - ax;
      const vy = this.verts[oc + 1] - ay;
      const vz = this.verts[oc + 2] - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;

      for (const vid of [ia, ib, ic]) {
        const local = (vid - startVertId) * 3;
        accum[local] += nx;
        accum[local + 1] += ny;
        accum[local + 2] += nz;
      }
    }

    for (let i = 0; i < count; i++) {
      const nx = accum[i * 3];
      const ny = accum[i * 3 + 1];
      const nz = accum[i * 3 + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      const off = (startVertId + i) * VERTEX_FLOATS;
      this.verts[off + 3] = nx / len;
      this.verts[off + 4] = ny / len;
      this.verts[off + 5] = nz / len;
    }
  }

  build(): RawMesh {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint32Array(this.idx),
      vertexCount: this.verts.length / VERTEX_FLOATS,
    };
  }
}

function addCherryKeycap(builder: MeshBuilder, key: KeyDef): void {
  const isSpace = key.code === "Space";
  const H = KEYCAP_ROW_HEIGHTS[key.row] ?? 0.08;
  const tilt = KEYCAP_ROW_TILTS[key.row] ?? 0;
  const R = isSpace ? 0.019 : 0.0175;
  const topInsetX = isSpace ? 0.018 : 0.0245;
  const topInsetZ = isSpace ? 0.019 : 0.0255;
  const dish = isSpace ? 0.0068 : 0.0085;

  const cellU0 = key.atlasCol / ATLAS_COLS;
  const cellV0 = key.atlasRow / ATLAS_ROWS;
  const cellW = 1 / ATLAS_COLS;
  const cellH = 1 / ATLAS_ROWS;
  const padU = cellW * 0.04;
  const padV = cellH * 0.04;

  const rings: LoftRing[] = [
    {
      y: 0,
      insetX: 0.0025,
      insetZ: 0.0025,
      radius: R - 0.002,
      ao: 0.26,
      dishWeight: 0,
      topMask: 0,
    },
    {
      y: 0.007,
      insetX: 0,
      insetZ: 0,
      radius: R,
      ao: 0.38,
      dishWeight: 0,
      topMask: 0,
    },
    {
      y: H * 0.34,
      insetX: topInsetX * 0.34,
      insetZ: topInsetZ * 0.34,
      radius: R - 0.001,
      ao: 0.62,
      dishWeight: 0,
      topMask: 0,
    },
    {
      y: H - 0.016,
      insetX: topInsetX - 0.004,
      insetZ: topInsetZ - 0.004,
      radius: R - 0.002,
      ao: 0.84,
      dishWeight: 0.28,
      topMask: 0,
    },
    {
      y: H - 0.0065,
      insetX: topInsetX - 0.001,
      insetZ: topInsetZ - 0.001,
      radius: R - 0.0025,
      ao: 0.94,
      dishWeight: 0.72,
      topMask: 0.25,
    },
    {
      y: H - 0.002,
      insetX: topInsetX + 0.0018,
      insetZ: topInsetZ + 0.0018,
      radius: R - 0.004,
      ao: 0.99,
      dishWeight: 0.95,
      topMask: 0.85,
    },
    {
      y: H,
      insetX: topInsetX + 0.005,
      insetZ: topInsetZ + 0.005,
      radius: Math.max(0.005, R - 0.006),
      ao: 1.0,
      dishWeight: 1.0,
      topMask: 1.0,
    },
  ];

  builder.addRoundedLoft({
    cx: key.worldX,
    cz: key.worldZ,
    baseY: KEYCAP_BASE_Y,
    w: key.widthWorld,
    d: key.depthWorld,
    rings,
    cornerSteps: 3,
    edgeDivs: isSpace ? 4 : 2,
    dish,
    tilt,
    convexSpace: isSpace,
    keyIndex: key.index,
    layerId: 0,
    flag: 1,
    shadeId: 0,
    uvRect: [
      cellU0 + padU,
      cellV0 + padV,
      cellU0 + cellW - padU,
      cellV0 + cellH - padV,
    ],
    capTop: true,
    capBottom: false,
  });
}

function buildTopFrame(builder: MeshBuilder): void {
  const outerW = BOARD_DIMS.widthWorld;
  const outerD = BOARD_DIMS.depthWorld;
  const innerW = BOARD_DIMS.gridWidthU * UNIT_WORLD + 0.016;
  const innerD = BOARD_DIMS.gridDepthU * UNIT_WORLD + 0.014;
  const yBot = 0.132;
  const yTop = 0.232;

  builder.addRoundedFrameBand({
    outerW,
    outerD,
    innerW,
    innerD,
    innerOffsetX: 0.018,
    yBot,
    yTop,
    outerRadius: 0.036,
    bevel: 0.009,
    layerId: 1,
    shadeId: 0,
  });

  const gridLeft = -BOARD_DIMS.gridWidthU * 0.5 * UNIT_WORLD + 0.018;
  const gridTop = -BOARD_DIMS.gridDepthU * 0.5 * UNIT_WORLD;
  const fRowZ = gridTop + 0.52 * UNIT_WORLD;
  const divH = yTop - yBot - 0.005;

  const addBeveledBridge = (cx: number, cz: number, w: number, d: number) => {
    const b = 0.005;
    const rad = Math.min(0.007, w * 0.3, d * 0.3);
    builder.addRoundedLoft({
      cx,
      cz,
      baseY: yBot,
      w,
      d,
      rings: [
        {
          y: 0,
          insetX: 0,
          insetZ: 0,
          radius: rad,
          ao: 0.42,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: divH - b,
          insetX: 0,
          insetZ: 0,
          radius: rad,
          ao: 0.74,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: divH - b * 0.25,
          insetX: b * 0.45,
          insetZ: b * 0.45,
          radius: Math.max(0.002, rad - b * 0.35),
          ao: 0.9,
          dishWeight: 0,
          topMask: 0.5,
        },
        {
          y: divH,
          insetX: b,
          insetZ: b,
          radius: Math.max(0.002, rad - b * 0.6),
          ao: 0.94,
          dishWeight: 0,
          topMask: 1,
        },
      ],
      cornerSteps: 2,
      edgeDivs: 1,
      dish: 0,
      tilt: 0,
      keyIndex: -1,
      layerId: 1,
      flag: 0,
      shadeId: 0,
      uvRect: [0, 0, 1, 1],
      capTop: true,
      capBottom: false,
    });
  };

  const fRowGapsU = [1.125, 5.375, 9.625, 13.875];
  for (const gu of fRowGapsU) {
    addBeveledBridge(
      gridLeft + gu * UNIT_WORLD,
      fRowZ,
      0.04,
      UNIT_WORLD + 0.006,
    );
  }

  addBeveledBridge(0.018, gridTop + 1.11 * UNIT_WORLD, innerW - 0.006, 0.034);

  addBeveledBridge(
    gridLeft + 12.75 * UNIT_WORLD,
    gridTop + 5.71 * UNIT_WORLD,
    0.084,
    UNIT_WORLD - 0.014,
  );

  const leftEdgeX = -outerW * 0.5;
  const sliderCenterZ = gridTop + 1.38 * UNIT_WORLD;
  const sliderLenZ = 0.295;

  builder.addBox(
    leftEdgeX + 0.005,
    yTop - 0.036,
    sliderCenterZ,
    0.016,
    0.058,
    sliderLenZ,
    -1,
    1,
    0,
    5,
    [0, 0, 1, 1],
    0.36,
    0.58,
  );

  builder.addFlatQuad(
    [leftEdgeX + 0.006, yTop + 0.0022, sliderCenterZ - sliderLenZ * 0.5],
    [leftEdgeX + 0.006, yTop + 0.0022, sliderCenterZ + sliderLenZ * 0.5],
    [leftEdgeX + 0.048, yTop + 0.0022, sliderCenterZ + sliderLenZ * 0.5],
    [leftEdgeX + 0.048, yTop + 0.0022, sliderCenterZ - sliderLenZ * 0.5],
    [0.515, 0.515],
    [0.515, 0.985],
    [0.985, 0.985],
    [0.985, 0.515],
    -1,
    1,
    0,
    12,
    0.98,
    0.98,
    0.98,
    0.98,
    1,
  );

  const thumbZ = sliderCenterZ - 0.01;
  builder.addBox(
    leftEdgeX + 0.001,
    yTop - 0.036,
    thumbZ,
    0.014,
    0.048,
    0.115,
    -1,
    1,
    4,
    8,
    [0, 0, 1, 1],
    0.58,
    0.88,
  );
  for (let r = -3; r <= 3; r++) {
    builder.addBox(
      leftEdgeX - 0.0065,
      yTop - 0.036,
      thumbZ + r * 0.013,
      0.0035,
      0.044,
      0.0045,
      -1,
      1,
      4,
      8,
      [0, 0, 1, 1],
      0.52,
      0.92,
    );
  }

  builder.addBox(
    leftEdgeX + 0.036,
    yTop + 0.0005,
    gridTop + 3.45 * UNIT_WORLD,
    0.014,
    0.0025,
    0.038,
    -1,
    1,
    0,
    5,
    [0, 0, 1, 1],
    0.48,
    0.72,
  );
  builder.addBox(
    leftEdgeX + 0.036,
    yTop + 0.0014,
    gridTop + 3.45 * UNIT_WORLD,
    0.007,
    0.002,
    0.026,
    -1,
    1,
    0,
    2,
  );
}

function buildSwitchesAndStabs(
  opaqueBuilder: MeshBuilder,
  translucentBuilder: MeshBuilder,
): void {
  const swBaseY = 0.128;

  for (const key of KEYS_82) {
    const cx = key.worldX;
    const cz = key.worldZ;

    opaqueBuilder.addRoundedLoft({
      cx,
      cz,
      baseY: swBaseY - 0.004,
      w: 0.146,
      d: 0.146,
      rings: [
        {
          y: 0,
          insetX: 0.015,
          insetZ: 0.015,
          radius: 0.014,
          ao: 0.48,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: 0.022,
          insetX: 0.011,
          insetZ: 0.011,
          radius: 0.012,
          ao: 0.72,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: 0.026,
          insetX: 0,
          insetZ: 0,
          radius: 0.01,
          ao: 0.9,
          dishWeight: 0,
          topMask: 0.5,
        },
        {
          y: 0.038,
          insetX: 0.002,
          insetZ: 0.002,
          radius: 0.01,
          ao: 0.95,
          dishWeight: 0,
          topMask: 1,
        },
      ],
      cornerSteps: 2,
      edgeDivs: 1,
      dish: 0,
      tilt: 0,
      keyIndex: key.index,
      layerId: 2,
      flag: 0,
      shadeId: 4,
      uvRect: [0, 0, 1, 1],
      capTop: true,
      capBottom: true,
    });

    opaqueBuilder.addCylinder(
      "y",
      cx,
      swBaseY - 0.024,
      cz,
      0.022,
      0.044,
      10,
      key.index,
      2,
      0,
      4,
      0.68,
    );
    opaqueBuilder.addCylinder(
      "y",
      cx - 0.044,
      swBaseY - 0.02,
      cz,
      0.009,
      0.036,
      8,
      key.index,
      2,
      0,
      4,
      0.7,
    );
    opaqueBuilder.addCylinder(
      "y",
      cx + 0.044,
      swBaseY - 0.02,
      cz,
      0.009,
      0.036,
      8,
      key.index,
      2,
      0,
      4,
      0.7,
    );

    opaqueBuilder.addCylinder(
      "y",
      cx - 0.028,
      swBaseY - 0.026,
      cz - 0.026,
      0.0065,
      0.046,
      8,
      key.index,
      2,
      3,
      3,
      0.96,
    );
    opaqueBuilder.addCylinder(
      "y",
      cx + 0.028,
      swBaseY - 0.026,
      cz - 0.014,
      0.0065,
      0.046,
      8,
      key.index,
      2,
      3,
      3,
      0.96,
    );

    translucentBuilder.addRoundedLoft({
      cx,
      cz,
      baseY: swBaseY + 0.034,
      w: 0.142,
      d: 0.142,
      rings: [
        {
          y: 0,
          insetX: 0.002,
          insetZ: 0.002,
          radius: 0.011,
          ao: 0.78,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: 0.012,
          insetX: 0.007,
          insetZ: 0.009,
          radius: 0.011,
          ao: 0.86,
          dishWeight: 0,
          topMask: 0,
        },
        {
          y: 0.042,
          insetX: 0.026,
          insetZ: 0.036,
          radius: 0.009,
          ao: 0.96,
          dishWeight: 0,
          topMask: 0.6,
        },
        {
          y: 0.05,
          insetX: 0.03,
          insetZ: 0.04,
          radius: 0.008,
          ao: 1.0,
          dishWeight: 0,
          topMask: 1,
        },
      ],
      cornerSteps: 2,
      edgeDivs: 1,
      dish: 0,
      tilt: 0,
      keyIndex: key.index,
      layerId: 2,
      flag: 0,
      shadeId: 1,
      uvRect: [0, 0, 1, 1],
      capTop: true,
      capBottom: false,
    });

    for (const sx of [-0.068, 0.068]) {
      for (const sz of [-0.036, 0.036]) {
        opaqueBuilder.addBox(
          cx + sx,
          swBaseY + 0.032,
          cz + sz,
          0.01,
          0.036,
          0.016,
          key.index,
          2,
          0,
          5,
          [0, 0, 1, 1],
          0.52,
          0.74,
        );
      }
    }

    translucentBuilder.addBox(
      cx,
      swBaseY + 0.058,
      cz + 0.05,
      0.052,
      0.028,
      0.028,
      key.index,
      2,
      0,
      3,
    );

    const stemBaseY = swBaseY + 0.084;
    const boxHalf = 0.025;
    const boxWall = 0.007;
    const boxH = 0.034;

    opaqueBuilder.addBox(
      cx,
      stemBaseY + boxH * 0.5,
      cz - boxHalf,
      boxHalf * 2 + boxWall,
      boxH,
      boxWall,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.78,
      1.0,
    );
    opaqueBuilder.addBox(
      cx,
      stemBaseY + boxH * 0.5,
      cz + boxHalf,
      boxHalf * 2 + boxWall,
      boxH,
      boxWall,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.78,
      1.0,
    );
    opaqueBuilder.addBox(
      cx - boxHalf,
      stemBaseY + boxH * 0.5,
      cz,
      boxWall,
      boxH,
      boxHalf * 2 - boxWall,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.78,
      1.0,
    );
    opaqueBuilder.addBox(
      cx + boxHalf,
      stemBaseY + boxH * 0.5,
      cz,
      boxWall,
      boxH,
      boxHalf * 2 - boxWall,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.78,
      1.0,
    );

    opaqueBuilder.addBox(
      cx,
      stemBaseY + boxH * 0.24,
      cz,
      boxHalf * 1.85,
      boxH * 0.45,
      boxHalf * 1.85,
      key.index,
      2,
      1,
      5,
      [0, 0, 1, 1],
      0.38,
      0.52,
    );

    opaqueBuilder.addBox(
      cx,
      stemBaseY + boxH * 0.56,
      cz,
      0.04,
      boxH * 1.06,
      0.0105,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.84,
      1.0,
    );
    opaqueBuilder.addBox(
      cx,
      stemBaseY + boxH * 0.56,
      cz,
      0.0105,
      boxH * 1.06,
      0.04,
      key.index,
      2,
      1,
      3,
      [0, 0, 1, 1],
      0.84,
      1.0,
    );

    if (key.stabilized) {
      const span = key.code === "Space" ? 0.495 : 0.118;
      const wireDir = key.code === "Space" ? 1 : -1;
      const wireZ = cz + wireDir * 0.078;
      for (const side of [-1, 1] as const) {
        const sx = cx + side * span;
        opaqueBuilder.addRoundedLoft({
          cx: sx,
          cz,
          baseY: swBaseY,
          w: 0.058,
          d: 0.118,
          rings: [
            {
              y: 0,
              insetX: 0,
              insetZ: 0,
              radius: 0.01,
              ao: 0.62,
              dishWeight: 0,
              topMask: 0,
            },
            {
              y: 0.044,
              insetX: 0.003,
              insetZ: 0.005,
              radius: 0.009,
              ao: 0.86,
              dishWeight: 0,
              topMask: 0.4,
            },
            {
              y: 0.076,
              insetX: 0.01,
              insetZ: 0.024,
              radius: 0.008,
              ao: 0.96,
              dishWeight: 0,
              topMask: 1,
            },
          ],
          cornerSteps: 2,
          edgeDivs: 1,
          dish: 0,
          tilt: 0,
          keyIndex: key.index,
          layerId: 2,
          flag: 0,
          shadeId: 6,
          uvRect: [0, 0, 1, 1],
          capTop: true,
          capBottom: true,
        });
        opaqueBuilder.addBox(
          sx,
          swBaseY + 0.078,
          cz,
          0.028,
          0.012,
          0.044,
          key.index,
          2,
          0,
          5,
          [0, 0, 1, 1],
          0.42,
          0.6,
        );
        opaqueBuilder.addBox(
          sx,
          stemBaseY + 0.014,
          cz,
          0.034,
          0.032,
          0.01,
          key.index,
          2,
          1,
          3,
        );
        opaqueBuilder.addBox(
          sx,
          stemBaseY + 0.014,
          cz,
          0.01,
          0.032,
          0.034,
          key.index,
          2,
          1,
          3,
        );
        opaqueBuilder.addCylinder(
          "z",
          sx,
          swBaseY + 0.024,
          cz + wireDir * 0.044,
          0.0095,
          0.072,
          10,
          key.index,
          2,
          3,
          3,
          0.96,
        );
        opaqueBuilder.addCylinder(
          "y",
          sx,
          swBaseY + 0.024,
          wireZ,
          0.0105,
          0.019,
          10,
          key.index,
          2,
          3,
          3,
          0.96,
        );
      }
      opaqueBuilder.addCylinder(
        "x",
        cx,
        swBaseY + 0.024,
        wireZ,
        0.0095,
        span * 2,
        10,
        key.index,
        2,
        3,
        3,
        0.97,
      );
    }
  }
}

function addPunchedPlateGrid(
  builder: MeshBuilder,
  y: number,
  thickness: number,
  plateW: number,
  plateD: number,
  layerId: number,
  shadeId: number,
): void {
  const left = 0.012 - plateW * 0.5;
  const right = 0.012 + plateW * 0.5;
  const top = -plateD * 0.5;
  const bottom = plateD * 0.5;

  builder.addBox(
    0.012,
    y,
    top + 0.022,
    plateW,
    thickness,
    0.044,
    -1,
    layerId,
    0,
    shadeId,
  );
  builder.addBox(
    0.012,
    y,
    bottom - 0.022,
    plateW,
    thickness,
    0.044,
    -1,
    layerId,
    0,
    shadeId,
  );
  builder.addBox(
    left + 0.024,
    y,
    0,
    0.048,
    thickness,
    plateD - 0.088,
    -1,
    layerId,
    0,
    shadeId,
  );
  builder.addBox(
    right - 0.024,
    y,
    0,
    0.048,
    thickness,
    plateD - 0.088,
    -1,
    layerId,
    0,
    shadeId,
  );

  const gridTop = -BOARD_DIMS.gridDepthU * 0.5 * UNIT_WORLD;
  const rowCenterYs = [0.5, 1.72, 2.72, 3.72, 4.72, 5.72].map(
    (u) => gridTop + u * UNIT_WORLD,
  );
  const holeHalf = 0.072;

  const firstGapTop = top + 0.044;
  const firstGapBot = rowCenterYs[0] - holeHalf;
  if (firstGapBot - firstGapTop > 0.001) {
    builder.addBox(
      0.012,
      y,
      (firstGapTop + firstGapBot) * 0.5,
      plateW - 0.09,
      thickness,
      firstGapBot - firstGapTop,
      -1,
      layerId,
      0,
      shadeId,
    );
  }
  const lastGapTop = rowCenterYs[rowCenterYs.length - 1] + holeHalf;
  const lastGapBot = bottom - 0.044;
  if (lastGapBot - lastGapTop > 0.001) {
    builder.addBox(
      0.012,
      y,
      (lastGapTop + lastGapBot) * 0.5,
      plateW - 0.09,
      thickness,
      lastGapBot - lastGapTop,
      -1,
      layerId,
      0,
      shadeId,
    );
  }

  for (let r = 0; r < rowCenterYs.length - 1; r++) {
    const z0 = rowCenterYs[r] + holeHalf;
    const z1 = rowCenterYs[r + 1] - holeHalf;
    if (z1 - z0 > 0.008) {
      builder.addBox(
        0.012,
        y,
        (z0 + z1) * 0.5,
        plateW - 0.09,
        thickness,
        z1 - z0,
        -1,
        layerId,
        0,
        shadeId,
      );
    }
  }

  for (let r = 0; r < 6; r++) {
    const rowKeys = KEYS_82.filter((k) => k.row === r).sort(
      (a, b) => a.worldX - b.worldX,
    );
    const cz = rowCenterYs[r];
    let cursorX = left + 0.048;
    for (const key of rowKeys) {
      const holeLeft = key.worldX - holeHalf;
      const holeRight = key.worldX + holeHalf;
      if (holeLeft - cursorX > 0.008) {
        builder.addBox(
          (cursorX + holeLeft) * 0.5,
          y,
          cz,
          holeLeft - cursorX,
          thickness,
          holeHalf * 2,
          -1,
          layerId,
          0,
          shadeId,
        );
      }
      cursorX = Math.max(cursorX, holeRight);
    }
    if (right - 0.048 - cursorX > 0.008) {
      builder.addBox(
        (cursorX + right - 0.048) * 0.5,
        y,
        cz,
        right - 0.048 - cursorX,
        thickness,
        holeHalf * 2,
        -1,
        layerId,
        0,
        shadeId,
      );
    }
  }
}

function buildPcPlateAndGaskets(
  opaqueBuilder: MeshBuilder,
  translucentBuilder: MeshBuilder,
): void {
  const plateW = BOARD_DIMS.widthWorld - 0.14;
  const plateD = BOARD_DIMS.depthWorld - 0.14;
  const plateY = 0.128;

  addPunchedPlateGrid(translucentBuilder, plateY, 0.014, plateW, plateD, 3, 2);

  const gasketXs = [-1.14, -0.38, 0.38, 1.14];
  for (const gx of gasketXs) {
    for (const gz of [-plateD * 0.5 - 0.024, plateD * 0.5 + 0.024]) {
      opaqueBuilder.addRoundedLoft({
        cx: gx,
        cz: gz,
        baseY: plateY - 0.013,
        w: 0.168,
        d: 0.056,
        rings: [
          {
            y: 0,
            insetX: 0.006,
            insetZ: 0.005,
            radius: 0.012,
            ao: 0.72,
            dishWeight: 0,
            topMask: 0,
          },
          {
            y: 0.007,
            insetX: 0,
            insetZ: 0,
            radius: 0.014,
            ao: 0.88,
            dishWeight: 0,
            topMask: 0,
          },
          {
            y: 0.02,
            insetX: 0,
            insetZ: 0,
            radius: 0.014,
            ao: 0.96,
            dishWeight: 0,
            topMask: 0.5,
          },
          {
            y: 0.026,
            insetX: 0.006,
            insetZ: 0.005,
            radius: 0.012,
            ao: 1.0,
            dishWeight: 0,
            topMask: 1,
          },
        ],
        cornerSteps: 2,
        edgeDivs: 1,
        dish: 0,
        tilt: 0,
        keyIndex: -1,
        layerId: 3,
        flag: 4,
        shadeId: 6,
        uvRect: [0, 0, 1, 1],
        capTop: true,
        capBottom: true,
      });
    }
  }
}

function buildAcousticFoams(
  opaqueBuilder: MeshBuilder,
  translucentBuilder: MeshBuilder,
): void {
  const innerW = BOARD_DIMS.widthWorld - 0.16;
  const innerD = BOARD_DIMS.depthWorld - 0.16;

  addPunchedPlateGrid(opaqueBuilder, 0.11, 0.02, innerW, innerD, 4, 6);

  opaqueBuilder.addBox(
    0.012,
    0.092,
    0,
    innerW - 0.02,
    0.007,
    innerD - 0.02,
    -1,
    5,
    0,
    11,
    [0, 0, 1, 1],
  );
  translucentBuilder.addBox(
    0.012,
    0.084,
    0,
    innerW - 0.01,
    0.005,
    innerD - 0.01,
    -1,
    5,
    0,
    3,
  );

  opaqueBuilder.addBox(
    0.012,
    0.056,
    0,
    innerW - 0.02,
    0.016,
    innerD - 0.02,
    -1,
    7,
    0,
    5,
  );
  opaqueBuilder.addBox(
    0.012,
    0.04,
    0,
    innerW - 0.04,
    0.014,
    innerD - 0.04,
    -1,
    7,
    0,
    7,
  );
  for (let i = -5; i <= 5; i++) {
    opaqueBuilder.addBox(
      i * 0.25,
      0.048,
      0,
      0.032,
      0.008,
      innerD - 0.12,
      -1,
      7,
      0,
      7,
    );
  }
}

function buildPcbAndLeds(pcbBuilder: MeshBuilder): void {
  const pcbW = BOARD_DIMS.widthWorld - 0.16;
  const pcbD = BOARD_DIMS.depthWorld - 0.16;
  const pcbY = 0.072;
  const pcbThickness = 0.013;
  const topZ = -pcbD * 0.5;
  const botZ = pcbD * 0.5;
  const gridTop = -BOARD_DIMS.gridDepthU * 0.5 * UNIT_WORLD;
  const cutZs = [1.11, 2.22, 3.22, 4.22, 5.22].map(
    (u) => gridTop + u * UNIT_WORLD,
  );
  const cutHalf = 0.019;
  const stripEdges: [number, number][] = [
    [topZ, cutZs[0] - cutHalf],
    [cutZs[0] + cutHalf, cutZs[1] - cutHalf],
    [cutZs[1] + cutHalf, cutZs[2] - cutHalf],
    [cutZs[2] + cutHalf, cutZs[3] - cutHalf],
    [cutZs[3] + cutHalf, cutZs[4] - cutHalf],
    [cutZs[4] + cutHalf, botZ],
  ];

  for (const [z0, z1] of stripEdges) {
    const v0 = (z0 - topZ) / pcbD;
    const v1 = (z1 - topZ) / pcbD;
    pcbBuilder.addBox(
      0.012,
      pcbY,
      (z0 + z1) * 0.5,
      pcbW,
      pcbThickness,
      z1 - z0,
      -1,
      6,
      0,
      0,
      [0, v0, 1, v1],
    );
  }

  const bridgeXs = [0.012 - pcbW * 0.48, 0.012, 0.012 + pcbW * 0.48];
  for (const cz of cutZs) {
    const v0 = (cz - cutHalf - topZ) / pcbD;
    const v1 = (cz + cutHalf - topZ) / pcbD;
    for (const bx of bridgeXs) {
      const u0 = (bx - 0.055 - (0.012 - pcbW * 0.5)) / pcbW;
      const u1 = (bx + 0.055 - (0.012 - pcbW * 0.5)) / pcbW;
      pcbBuilder.addBox(
        bx,
        pcbY,
        cz,
        0.11,
        pcbThickness,
        cutHalf * 2 + 0.002,
        -1,
        6,
        0,
        0,
        [u0, v0, u1, v1],
      );
    }
  }

  for (const key of KEYS_82) {
    const ledZ = key.worldZ + 0.046;
    pcbBuilder.addBox(
      key.worldX,
      pcbY + pcbThickness * 0.5 + 0.005,
      ledZ,
      0.034,
      0.01,
      0.022,
      key.index,
      6,
      2,
      0,
    );
    pcbBuilder.addBox(
      key.worldX,
      pcbY - pcbThickness * 0.5 - 0.007,
      key.worldZ - 0.014,
      0.076,
      0.014,
      0.036,
      key.index,
      6,
      0,
      5,
    );
  }
}

function buildBottomShellAndBattery(builder: MeshBuilder): void {
  const outerW = BOARD_DIMS.widthWorld;
  const outerD = BOARD_DIMS.depthWorld;
  const cavityFloorY = 0.032;
  const cavityTopY = 0.132;

  builder.addSculptedWedgeShell({
    outerW,
    outerD,
    innerW: outerW - 0.14,
    innerD: outerD - 0.14,
    cavityFloorY,
    cavityTopY,
    outerRadius: 0.036,
    layerId: 8,
    shadeId: 8,
  });

  const cellW = 1.22;
  const cellD = 0.72;
  const cellH = 0.046;
  const cellY = cavityFloorY + cellH * 0.5 + 0.004;
  builder.addBox(
    -0.68,
    cellY,
    0.04,
    cellW,
    cellH,
    cellD,
    -1,
    8,
    3,
    9,
    [0.02, 0.04, 0.48, 0.48],
  );
  builder.addBox(
    0.68,
    cellY,
    0.04,
    cellW,
    cellH,
    cellD,
    -1,
    8,
    3,
    9,
    [0.52, 0.04, 0.98, 0.48],
  );

  builder.addBox(0, cellY + 0.006, -0.14, 0.18, 0.012, 0.014, -1, 8, 0, 5);

  const rearZ = -outerD * 0.5;
  const rearBotY = deskLocalY(rearZ);
  const rearMidY = (rearBotY + cavityTopY) * 0.5 + 0.014;

  const addRearPill = (
    cx: number,
    cy: number,
    zFace: number,
    depth: number,
    w: number,
    h: number,
    radius: number,
    shadeId: number,
    ao: number,
  ) => {
    const pts = sampleRoundedRectPoints(
      w * 0.5,
      h * 0.5,
      Math.min(radius, w * 0.48, h * 0.48),
      4,
      1,
    );
    const n = pts.length;
    const frontIds: number[] = [];
    const backIds: number[] = [];
    for (const [px, py] of pts) {
      frontIds.push(
        builder.addVertex(
          cx + px,
          cy + py,
          zFace,
          0,
          0,
          -1,
          0.5,
          0.5,
          -1,
          8,
          0,
          shadeId,
          ao,
          0,
          0,
        ),
      );
      backIds.push(
        builder.addVertex(
          cx + px,
          cy + py,
          zFace + depth,
          0,
          0,
          -1,
          0.5,
          0.5,
          -1,
          8,
          0,
          shadeId,
          ao * 0.85,
          0,
          0,
        ),
      );
    }
    const centerFront = builder.addVertex(
      cx,
      cy,
      zFace,
      0,
      0,
      -1,
      0.5,
      0.5,
      -1,
      8,
      0,
      shadeId,
      ao,
      0,
      0,
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      builder.addTri(centerFront, frontIds[j], frontIds[i]);
      builder.addQuad(frontIds[i], frontIds[j], backIds[j], backIds[i]);
    }
  };

  const badgeX = 1.34;
  const badgeW = 0.36;
  const badgeH = 0.148;
  addRearPill(
    badgeX,
    rearMidY,
    rearZ - 0.0022,
    0.008,
    badgeW + 0.01,
    badgeH + 0.01,
    0.014,
    5,
    0.38,
  );
  addRearPill(
    badgeX,
    rearMidY,
    rearZ - 0.0036,
    0.005,
    badgeW,
    badgeH,
    0.012,
    8,
    0.94,
  );
  builder.addFlatQuad(
    [badgeX + badgeW * 0.48, rearMidY - badgeH * 0.46, rearZ - 0.0044],
    [badgeX - badgeW * 0.48, rearMidY - badgeH * 0.46, rearZ - 0.0044],
    [badgeX - badgeW * 0.48, rearMidY + badgeH * 0.46, rearZ - 0.0044],
    [badgeX + badgeW * 0.48, rearMidY + badgeH * 0.46, rearZ - 0.0044],
    [0.025, 0.735],
    [0.478, 0.735],
    [0.478, 0.525],
    [0.025, 0.525],
    -1,
    8,
    0,
    12,
    0.96,
    0.96,
    0.96,
    0.96,
    0,
  );

  const usbX = 0.54;
  const usbY = rearMidY - 0.018;
  addRearPill(usbX, usbY, rearZ - 0.0022, 0.012, 0.148, 0.064, 0.022, 5, 0.42);
  addRearPill(usbX, usbY, rearZ - 0.0038, 0.008, 0.102, 0.036, 0.016, 3, 0.88);
  addRearPill(usbX, usbY, rearZ - 0.0052, 0.006, 0.088, 0.024, 0.011, 5, 0.25);
  addRearPill(usbX, usbY, rearZ - 0.0062, 0.004, 0.064, 0.007, 0.003, 3, 0.65);
}

function buildShadowPlane(builder: MeshBuilder): void {
  const halfW = BOARD_DIMS.widthWorld * 0.96;
  const halfD = BOARD_DIMS.depthWorld * 1.24;
  const yBack = deskLocalY(-halfD) - 0.004;
  const yFront = deskLocalY(halfD) - 0.004;
  builder.addFlatQuad(
    [-halfW, yBack, -halfD],
    [-halfW, yFront, halfD],
    [halfW, yFront, halfD],
    [halfW, yBack, -halfD],
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 0],
    -1,
    8,
    0,
    0,
  );
}

let cachedMeshes: KeyboardMeshes | null = null;

export function getKeyboardMeshes(): KeyboardMeshes {
  if (cachedMeshes) return cachedMeshes;

  const keycapsBuilder = new MeshBuilder();
  for (const key of KEYS_82) {
    addCherryKeycap(keycapsBuilder, key);
  }

  const topFrameBuilder = new MeshBuilder();
  buildTopFrame(topFrameBuilder);

  const switchesBuilder = new MeshBuilder();
  const translucentBuilder = new MeshBuilder();
  buildSwitchesAndStabs(switchesBuilder, translucentBuilder);

  const internalBuilder = new MeshBuilder();
  buildPcPlateAndGaskets(internalBuilder, translucentBuilder);
  buildAcousticFoams(internalBuilder, translucentBuilder);

  const pcbBuilder = new MeshBuilder();
  buildPcbAndLeds(pcbBuilder);

  const bottomBuilder = new MeshBuilder();
  buildBottomShellAndBattery(bottomBuilder);

  const shadowBuilder = new MeshBuilder();
  buildShadowPlane(shadowBuilder);

  cachedMeshes = {
    keycaps: keycapsBuilder.build(),
    topFrame: topFrameBuilder.build(),
    switches: switchesBuilder.build(),
    pcb: pcbBuilder.build(),
    internalFoam: internalBuilder.build(),
    bottomShell: bottomBuilder.build(),
    translucent: translucentBuilder.build(),
    shadowPlane: shadowBuilder.build(),
  };

  return cachedMeshes;
}

export function getKeycapWorldTravel(travelMm: number): number {
  return travelMm * WORLD_PER_MM;
}
