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

interface LoftRing {
  readonly y: number;
  readonly insetX: number;
  readonly insetZ: number;
  readonly radius: number;
  readonly ao: number;
  readonly dishWeight: number;
  readonly topMask: number;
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

    const sampleRingPoints = (
      rx: number,
      rz: number,
      rad: number,
    ): [number, number][] => {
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
    };

    const startVertId = this.verts.length / VERTEX_FLOATS;
    const startIdxLen = this.idx.length;

    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const ring = rings[rIdx];
      const rx = Math.max(0.004, hw - ring.insetX);
      const rz = Math.max(0.004, hd - ring.insetZ);
      const pts = sampleRingPoints(rx, rz, ring.radius);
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
    const outerPts = (inset: number, rad: number): [number, number][] => {
      const rx = outerW * 0.5 - inset;
      const rz = outerD * 0.5 - inset;
      const r = Math.max(0.005, Math.min(rx - 0.002, rz - 0.002, rad));
      const pts: [number, number][] = [];
      const corners: readonly [number, number, number][] = [
        [rx - r, -(rz - r), -Math.PI * 0.5],
        [rx - r, rz - r, 0],
        [-(rx - r), rz - r, Math.PI * 0.5],
        [-(rx - r), -(rz - r), Math.PI],
      ];
      for (let c = 0; c < 4; c++) {
        const [ccx, ccz, start] = corners[c];
        for (let s = 0; s <= steps; s++) {
          const ang = start + (s / steps) * (Math.PI * 0.5);
          pts.push([ccx + Math.cos(ang) * r, ccz + Math.sin(ang) * r]);
        }
      }
      return pts;
    };

    const innerPts = (inset: number, rad: number): [number, number][] => {
      const rx = innerW * 0.5 + inset;
      const rz = innerD * 0.5 + inset;
      const r = Math.max(0.004, Math.min(rx - 0.002, rz - 0.002, rad));
      const pts: [number, number][] = [];
      const corners: readonly [number, number, number][] = [
        [rx - r, -(rz - r), -Math.PI * 0.5],
        [rx - r, rz - r, 0],
        [-(rx - r), rz - r, Math.PI * 0.5],
        [-(rx - r), -(rz - r), Math.PI],
      ];
      for (let c = 0; c < 4; c++) {
        const [ccx, ccz, start] = corners[c];
        for (let s = 0; s <= steps; s++) {
          const ang = start + (s / steps) * (Math.PI * 0.5);
          pts.push([
            innerOffsetX + ccx + Math.cos(ang) * r,
            ccz + Math.sin(ang) * r,
          ]);
        }
      }
      return pts;
    };

    const profile: {
      pts: [number, number][];
      y: number;
      ao: number;
      topMask: number;
    }[] = [
      { pts: innerPts(0, 0.018), y: yBot, ao: 0.42, topMask: 0 },
      { pts: innerPts(0, 0.018), y: yTop - bevel * 0.8, ao: 0.72, topMask: 0 },
      { pts: innerPts(bevel * 0.7, 0.022), y: yTop, ao: 0.96, topMask: 1 },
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
        y: yTop - bevel * 1.1,
        ao: 0.94,
        topMask: 0,
      },
      {
        pts: outerPts(0, outerRadius),
        y: yBot + bevel * 0.3,
        ao: 0.84,
        topMask: 0,
      },
      {
        pts: outerPts(bevel * 0.4, outerRadius - bevel * 0.2),
        y: yBot,
        ao: 0.76,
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
    outerRadius: 0.044,
    bevel: 0.011,
    layerId: 1,
    shadeId: 0,
  });

  const gridLeft = -BOARD_DIMS.gridWidthU * 0.5 * UNIT_WORLD + 0.018;
  const gridTop = -BOARD_DIMS.gridDepthU * 0.5 * UNIT_WORLD;
  const fRowZ = gridTop + 0.52 * UNIT_WORLD;
  const divH = yTop - yBot - 0.005;

  const addBeveledBridge = (cx: number, cz: number, w: number, d: number) => {
    const b = 0.006;
    const rad = Math.min(0.008, w * 0.3, d * 0.3);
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
  builder.addBox(
    leftEdgeX - 0.004,
    yTop - 0.036,
    gridTop + 1.65 * UNIT_WORLD,
    0.018,
    0.022,
    0.072,
    -1,
    1,
    4,
    5,
  );
  for (const pipZ of [1.28, 1.65, 2.02]) {
    builder.addBox(
      leftEdgeX + 0.034,
      yTop + 0.0005,
      gridTop + pipZ * UNIT_WORLD,
      0.016,
      0.002,
      0.007,
      -1,
      1,
      0,
      7,
    );
  }
  builder.addBox(
    leftEdgeX + 0.034,
    yTop + 0.0008,
    gridTop + 3.45 * UNIT_WORLD,
    0.009,
    0.0025,
    0.042,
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

    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.018,
      cz,
      0.128,
      0.036,
      0.128,
      key.index,
      2,
      0,
      4,
      [0, 0, 1, 1],
      0.55,
      0.92,
    );
    opaqueBuilder.addBox(
      cx - 0.032,
      swBaseY - 0.014,
      cz - 0.02,
      0.011,
      0.028,
      0.008,
      key.index,
      2,
      3,
      3,
    );
    opaqueBuilder.addBox(
      cx + 0.03,
      swBaseY - 0.014,
      cz + 0.018,
      0.011,
      0.028,
      0.008,
      key.index,
      2,
      3,
      3,
    );

    translucentBuilder.addBox(
      cx,
      swBaseY + 0.052,
      cz,
      0.118,
      0.036,
      0.118,
      key.index,
      2,
      0,
      1,
    );
    translucentBuilder.addBox(
      cx,
      swBaseY + 0.048,
      cz + 0.048,
      0.046,
      0.028,
      0.024,
      key.index,
      2,
      0,
      3,
    );

    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.084,
      cz,
      0.048,
      0.038,
      0.048,
      key.index,
      2,
      1,
      3,
    );
    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.106,
      cz,
      0.044,
      0.018,
      0.012,
      key.index,
      2,
      1,
      3,
    );
    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.106,
      cz,
      0.012,
      0.018,
      0.044,
      key.index,
      2,
      1,
      3,
    );

    if (key.stabilized) {
      const span = key.code === "Space" ? 0.495 : 0.118;
      for (const side of [-1, 1] as const) {
        const sx = cx + side * span;
        opaqueBuilder.addBox(
          sx,
          swBaseY + 0.034,
          cz,
          0.048,
          0.068,
          0.105,
          key.index,
          2,
          0,
          5,
        );
        opaqueBuilder.addBox(
          sx,
          swBaseY + 0.082,
          cz,
          0.024,
          0.036,
          0.024,
          key.index,
          2,
          1,
          3,
        );
      }
      opaqueBuilder.addBox(
        cx,
        swBaseY + 0.028,
        cz - 0.046,
        span * 2,
        0.012,
        0.012,
        key.index,
        2,
        3,
        3,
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
  const thickness = 0.014;

  const stripCount = 6;
  const stripDepth = (plateD - 0.048) / stripCount;
  for (let i = 0; i < stripCount; i++) {
    const z = -plateD * 0.5 + stripDepth * (i + 0.5) + i * 0.0085;
    translucentBuilder.addBox(
      0.012,
      plateY,
      z,
      plateW,
      thickness,
      stripDepth - 0.004,
      -1,
      3,
      0,
      2,
    );
  }
  translucentBuilder.addBox(
    -plateW * 0.5 + 0.045,
    plateY,
    0,
    0.07,
    thickness,
    plateD,
    -1,
    3,
    0,
    2,
  );
  translucentBuilder.addBox(
    plateW * 0.5 - 0.02,
    plateY,
    0,
    0.07,
    thickness,
    plateD,
    -1,
    3,
    0,
    2,
  );

  const gasketXs = [-1.14, -0.38, 0.38, 1.14];
  for (const gx of gasketXs) {
    opaqueBuilder.addBox(
      gx,
      plateY,
      -plateD * 0.5 - 0.024,
      0.16,
      0.024,
      0.052,
      -1,
      3,
      4,
      6,
    );
    opaqueBuilder.addBox(
      gx,
      plateY,
      plateD * 0.5 + 0.024,
      0.16,
      0.024,
      0.052,
      -1,
      3,
      4,
      6,
    );
  }
}

function buildAcousticFoams(
  opaqueBuilder: MeshBuilder,
  translucentBuilder: MeshBuilder,
): void {
  const innerW = BOARD_DIMS.widthWorld - 0.15;
  const innerD = BOARD_DIMS.depthWorld - 0.15;

  opaqueBuilder.addBox(0.012, 0.112, 0, innerW, 0.02, innerD, -1, 4, 0, 10);

  opaqueBuilder.addBox(
    0.012,
    0.094,
    0,
    innerW - 0.02,
    0.007,
    innerD - 0.02,
    -1,
    5,
    0,
    6,
  );
  translucentBuilder.addBox(
    0.012,
    0.086,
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
      0.034,
      0.007,
      innerD - 0.12,
      -1,
      7,
      0,
      7,
    );
  }
}

function buildPcbAndLeds(pcbBuilder: MeshBuilder): void {
  const pcbW = BOARD_DIMS.widthWorld - 0.15;
  const pcbD = BOARD_DIMS.depthWorld - 0.15;
  const pcbY = 0.074;
  const pcbThickness = 0.013;

  pcbBuilder.addBox(
    0.012,
    pcbY,
    0,
    pcbW,
    pcbThickness,
    pcbD,
    -1,
    6,
    0,
    0,
    [0, 0, 1, 1],
  );

  for (const key of KEYS_82) {
    const ledZ = key.worldZ + 0.046;
    pcbBuilder.addBox(
      key.worldX,
      pcbY + pcbThickness * 0.5 + 0.006,
      ledZ,
      0.036,
      0.012,
      0.024,
      key.index,
      6,
      2,
      0,
    );
    pcbBuilder.addBox(
      key.worldX,
      pcbY - pcbThickness * 0.5 - 0.006,
      key.worldZ - 0.012,
      0.072,
      0.012,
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
  const baseY = 0.0;
  const floorH = 0.032;
  const cavityTopY = 0.132;

  builder.addRoundedLoft({
    cx: 0,
    cz: 0,
    baseY,
    w: outerW,
    d: outerD,
    rings: [
      {
        y: 0,
        insetX: 0.032,
        insetZ: 0.032,
        radius: 0.03,
        ao: 0.56,
        dishWeight: 0,
        topMask: 0,
      },
      {
        y: 0.012,
        insetX: 0.01,
        insetZ: 0.01,
        radius: 0.04,
        ao: 0.76,
        dishWeight: 0,
        topMask: 0,
      },
      {
        y: floorH,
        insetX: 0,
        insetZ: 0,
        radius: 0.044,
        ao: 0.9,
        dishWeight: 0,
        topMask: 1,
      },
    ],
    cornerSteps: 5,
    edgeDivs: 2,
    dish: 0,
    tilt: 0,
    keyIndex: -1,
    layerId: 8,
    flag: 0,
    shadeId: 8,
    uvRect: [0, 0, 1, 1],
    capTop: true,
    capBottom: true,
  });

  builder.addRoundedFrameBand({
    outerW,
    outerD,
    innerW: outerW - 0.14,
    innerD: outerD - 0.14,
    innerOffsetX: 0,
    yBot: floorH,
    yTop: cavityTopY,
    outerRadius: 0.044,
    bevel: 0.004,
    layerId: 8,
    shadeId: 8,
  });

  const cellW = 1.2;
  const cellD = 0.68;
  const cellH = 0.048;
  const cellY = baseY + floorH + cellH * 0.5 + 0.004;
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
    [0.05, 0.1, 0.48, 0.9],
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
    [0.52, 0.1, 0.95, 0.9],
  );

  builder.addBox(
    0.0,
    cavityTopY - 0.035,
    -outerD * 0.5 - 0.004,
    0.11,
    0.036,
    0.02,
    -1,
    8,
    3,
    3,
  );
  builder.addBox(
    1.05,
    cavityTopY - 0.034,
    -outerD * 0.5 - 0.004,
    0.24,
    0.042,
    0.022,
    -1,
    8,
    3,
    8,
  );

  for (const fx of [-1.26, 1.26]) {
    builder.addBox(
      fx,
      baseY - 0.012,
      -outerD * 0.5 + 0.22,
      0.26,
      0.024,
      0.12,
      -1,
      8,
      4,
      5,
    );
    builder.addBox(
      fx,
      baseY - 0.008,
      outerD * 0.5 - 0.16,
      0.22,
      0.016,
      0.09,
      -1,
      8,
      4,
      5,
    );
  }
}

function buildShadowPlane(builder: MeshBuilder): void {
  const halfW = BOARD_DIMS.widthWorld * 0.95;
  const halfD = BOARD_DIMS.depthWorld * 1.22;
  const y = -0.02;
  builder.addFlatQuad(
    [-halfW, y, -halfD],
    [-halfW, y, halfD],
    [halfW, y, halfD],
    [halfW, y, -halfD],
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
