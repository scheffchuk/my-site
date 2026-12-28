import {
  ATLAS_COLS,
  ATLAS_ROWS,
  BOARD_DIMS,
  KEYS_82,
  UNIT_WORLD,
  WORLD_PER_MM,
} from "./data";
import type { KeyDef } from "./types";

export interface RawMesh {
  readonly vertices: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  readonly vertexCount: number;
  readonly indexCount: number;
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

export const KEYCAP_BASE_Y = 0.215;
export const KEYCAP_ROW_HEIGHTS = [
  0.094, 0.092, 0.079, 0.075, 0.081, 0.085,
] as const;
const KEYCAP_ROW_TILTS = [0.105, 0.095, 0.038, -0.03, -0.09, -0.095] as const;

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
  ): number {
    const id = this.verts.length / 12;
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
    );
    return id;
  }

  addQuad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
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
    );
  }

  addBeveledSlab(
    cx: number,
    yBottom: number,
    yTop: number,
    cz: number,
    wBottom: number,
    dBottom: number,
    wTop: number,
    dTop: number,
    keyIndex: number,
    layerId: number,
    flag: number,
    shadeId: number,
    topUv: readonly [number, number, number, number] = [0, 0, 1, 1],
  ): void {
    const bx0 = cx - wBottom * 0.5;
    const bx1 = cx + wBottom * 0.5;
    const bz0 = cz - dBottom * 0.5;
    const bz1 = cz + dBottom * 0.5;
    const tx0 = cx - wTop * 0.5;
    const tx1 = cx + wTop * 0.5;
    const tz0 = cz - dTop * 0.5;
    const tz1 = cz + dTop * 0.5;
    const [u0, v0, u1, v1] = topUv;

    this.addFlatQuad(
      [tx0, yTop, tz0],
      [tx0, yTop, tz1],
      [tx1, yTop, tz1],
      [tx1, yTop, tz0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u1, v0],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
    this.addFlatQuad(
      [bx0, yBottom, bz1],
      [bx0, yBottom, bz0],
      [bx1, yBottom, bz0],
      [bx1, yBottom, bz1],
      [u0, v1],
      [u0, v0],
      [u1, v0],
      [u1, v1],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
    this.addFlatQuad(
      [bx0, yBottom, bz1],
      [bx1, yBottom, bz1],
      [tx1, yTop, tz1],
      [tx0, yTop, tz1],
      [u0, v1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
    this.addFlatQuad(
      [bx1, yBottom, bz0],
      [bx0, yBottom, bz0],
      [tx0, yTop, tz0],
      [tx1, yTop, tz0],
      [u1, v0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
    this.addFlatQuad(
      [bx1, yBottom, bz1],
      [bx1, yBottom, bz0],
      [tx1, yTop, tz0],
      [tx1, yTop, tz1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
      [u0, v1],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
    this.addFlatQuad(
      [bx0, yBottom, bz0],
      [bx0, yBottom, bz1],
      [tx0, yTop, tz1],
      [tx0, yTop, tz0],
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u1, v0],
      keyIndex,
      layerId,
      flag,
      shadeId,
    );
  }

  build(): RawMesh {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint32Array(this.idx),
      vertexCount: this.verts.length / 12,
      indexCount: this.idx.length,
    };
  }
}

function addCherryKeycap(builder: MeshBuilder, key: KeyDef): void {
  const isSpace = key.code === "Space";
  const baseH = KEYCAP_ROW_HEIGHTS[key.row] ?? 0.08;
  const tilt = KEYCAP_ROW_TILTS[key.row] ?? 0;
  const insetX = isSpace ? 0.017 : 0.022;
  const insetZ = isSpace ? 0.018 : 0.024;
  const topW = Math.max(0.05, key.widthWorld - insetX * 2);
  const topD = Math.max(0.05, key.depthWorld - insetZ * 2);
  const yBase = KEYCAP_BASE_Y;
  const dishDepth = isSpace ? -0.0085 : 0.0082;

  const cellU0 = key.atlasCol / ATLAS_COLS;
  const cellV0 = key.atlasRow / ATLAS_ROWS;
  const cellW = 1 / ATLAS_COLS;
  const cellH = 1 / ATLAS_ROWS;
  const padU = cellW * 0.08;
  const padV = cellH * 0.08;
  const u0 = cellU0 + padU;
  const u1 = cellU0 + cellW - padU;
  const v0 = cellV0 + padV;
  const v1 = cellV0 + cellH - padV;
  const skirtU = cellU0 + cellW * 0.04;
  const skirtV = cellV0 + cellH * 0.04;

  const topY = (lx: number, lz: number): number => {
    const nx = lx / (topW * 0.5);
    const nz = lz / (topD * 0.5);
    const dish = isSpace
      ? -dishDepth * (1 - nz * nz * 0.85)
      : -dishDepth * (1 - nx * nx * 0.72) * (1 - nz * nz * 0.28);
    return yBase + baseH + lz * Math.sin(tilt) + dish;
  };

  const segX = isSpace ? 6 : 4;
  const segZ = 4;
  const grid: number[][] = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const rowIdx: number[] = [];
    const tz = iz / segZ;
    const lz = (tz - 0.5) * topD;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const lx = (tx - 0.5) * topW;
      const py = topY(lx, lz);
      const eps = 0.002;
      const dYdX = (topY(lx + eps, lz) - topY(lx - eps, lz)) / (2 * eps);
      const dYdZ = (topY(lx, lz + eps) - topY(lx, lz - eps)) / (2 * eps);
      let nx = -dYdX;
      let ny = 1;
      let nz = -dYdZ;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const u = u0 + tx * (u1 - u0);
      const v = v0 + tz * (v1 - v0);
      rowIdx.push(
        builder.addVertex(
          key.worldX + lx,
          py,
          key.worldZ + lz,
          nx,
          ny,
          nz,
          u,
          v,
          key.index,
          0,
          1,
          1,
        ),
      );
    }
    grid.push(rowIdx);
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      builder.addQuad(
        grid[iz][ix],
        grid[iz + 1][ix],
        grid[iz + 1][ix + 1],
        grid[iz][ix + 1],
      );
    }
  }

  const bx0 = key.worldX - key.widthWorld * 0.5;
  const bx1 = key.worldX + key.widthWorld * 0.5;
  const bz0 = key.worldZ - key.depthWorld * 0.5;
  const bz1 = key.worldZ + key.depthWorld * 0.5;
  const tx0 = key.worldX - topW * 0.5;
  const tx1 = key.worldX + topW * 0.5;
  const tz0 = key.worldZ - topD * 0.5;
  const tz1 = key.worldZ + topD * 0.5;

  const yTL = topY(-topW * 0.5, -topD * 0.5);
  const yTR = topY(topW * 0.5, -topD * 0.5);
  const yBL = topY(-topW * 0.5, topD * 0.5);
  const yBR = topY(topW * 0.5, topD * 0.5);

  const suv: [number, number] = [skirtU, skirtV];
  builder.addFlatQuad(
    [bx0, yBase, bz1],
    [bx1, yBase, bz1],
    [tx1, yBR, tz1],
    [tx0, yBL, tz1],
    suv,
    suv,
    suv,
    suv,
    key.index,
    0,
    1,
    0,
  );
  builder.addFlatQuad(
    [bx1, yBase, bz0],
    [bx0, yBase, bz0],
    [tx0, yTL, tz0],
    [tx1, yTR, tz0],
    suv,
    suv,
    suv,
    suv,
    key.index,
    0,
    1,
    0,
  );
  builder.addFlatQuad(
    [bx1, yBase, bz1],
    [bx1, yBase, bz0],
    [tx1, yTR, tz0],
    [tx1, yBR, tz1],
    suv,
    suv,
    suv,
    suv,
    key.index,
    0,
    1,
    0,
  );
  builder.addFlatQuad(
    [bx0, yBase, bz0],
    [bx0, yBase, bz1],
    [tx0, yBL, tz1],
    [tx0, yTL, tz0],
    suv,
    suv,
    suv,
    suv,
    key.index,
    0,
    1,
    0,
  );
  builder.addFlatQuad(
    [bx0, yBase, bz1],
    [bx0, yBase, bz0],
    [bx1, yBase, bz0],
    [bx1, yBase, bz1],
    suv,
    suv,
    suv,
    suv,
    key.index,
    0,
    1,
    0,
  );
}

function buildTopFrame(builder: MeshBuilder): void {
  const outerW = BOARD_DIMS.widthWorld;
  const outerD = BOARD_DIMS.depthWorld;
  const innerW = BOARD_DIMS.gridWidthU * UNIT_WORLD + 0.024;
  const innerD = BOARD_DIMS.gridDepthU * UNIT_WORLD + 0.024;
  const sideBarW = (outerW - innerW) * 0.5;
  const frontRearBarD = (outerD - innerD) * 0.5;

  const yBot = 0.145;
  const yTop = 0.245;
  const bevel = 0.018;

  builder.addBeveledSlab(
    0,
    yBot,
    yTop,
    -(innerD + frontRearBarD) * 0.5,
    outerW,
    frontRearBarD,
    outerW - bevel,
    frontRearBarD - bevel * 0.5,
    -1,
    1,
    0,
    0,
  );
  builder.addBeveledSlab(
    0,
    yBot,
    yTop - 0.008,
    (innerD + frontRearBarD) * 0.5,
    outerW,
    frontRearBarD,
    outerW - bevel,
    frontRearBarD - bevel * 0.5,
    -1,
    1,
    0,
    0,
  );
  builder.addBeveledSlab(
    -(innerW + sideBarW) * 0.5,
    yBot,
    yTop - 0.003,
    0,
    sideBarW,
    innerD + 0.012,
    sideBarW - bevel * 0.4,
    innerD + 0.006,
    -1,
    1,
    0,
    0,
  );
  builder.addBeveledSlab(
    (innerW + sideBarW) * 0.5,
    yBot,
    yTop - 0.003,
    0,
    sideBarW,
    innerD + 0.012,
    sideBarW - bevel * 0.4,
    innerD + 0.006,
    -1,
    1,
    0,
    0,
  );

  builder.addBox(
    0,
    yBot + 0.012,
    outerD * 0.5 - 0.004,
    outerW * 0.62,
    0.014,
    0.012,
    -1,
    1,
    0,
    2,
  );

  const badgeX = (14.5 - BOARD_DIMS.gridWidthU * 0.5) * UNIT_WORLD + 0.04;
  const badgeZ = (0.5 - BOARD_DIMS.gridDepthU * 0.5) * UNIT_WORLD;
  builder.addBox(
    badgeX,
    yTop - 0.028,
    badgeZ,
    0.088,
    0.022,
    0.145,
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
  const swBaseY = 0.145;
  for (const key of KEYS_82) {
    const cx = key.worldX;
    const cz = key.worldZ;

    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.018,
      cz,
      0.125,
      0.036,
      0.125,
      key.index,
      2,
      0,
      4,
    );
    opaqueBuilder.addBox(
      cx - 0.032,
      swBaseY - 0.014,
      cz - 0.02,
      0.012,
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
      0.012,
      0.028,
      0.008,
      key.index,
      2,
      3,
      3,
    );

    translucentBuilder.addBeveledSlab(
      cx,
      swBaseY + 0.036,
      swBaseY + 0.074,
      cz,
      0.124,
      0.124,
      0.094,
      0.094,
      key.index,
      2,
      0,
      1,
    );

    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.084,
      cz,
      0.044,
      0.038,
      0.044,
      key.index,
      2,
      1,
      3,
    );
    opaqueBuilder.addBox(
      cx,
      swBaseY + 0.106,
      cz,
      0.042,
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
      0.042,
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
  const plateW = BOARD_DIMS.widthWorld - 0.12;
  const plateD = BOARD_DIMS.depthWorld - 0.13;
  const plateY = 0.146;
  const thickness = 0.015;

  const stripCount = 6;
  const stripDepth = (plateD - 0.045) / stripCount;
  for (let i = 0; i < stripCount; i++) {
    const z = -plateD * 0.5 + stripDepth * (i + 0.5) + i * 0.0085;
    translucentBuilder.addBox(
      0,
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
    -plateW * 0.5 + 0.035,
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
    plateW * 0.5 - 0.035,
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

  const gasketXs = [-1.18, -0.4, 0.4, 1.18];
  for (const gx of gasketXs) {
    opaqueBuilder.addBox(
      gx,
      plateY,
      -plateD * 0.5 - 0.026,
      0.16,
      0.026,
      0.056,
      -1,
      3,
      4,
      2,
    );
    opaqueBuilder.addBox(
      gx,
      plateY,
      plateD * 0.5 + 0.026,
      0.16,
      0.026,
      0.056,
      -1,
      3,
      4,
      2,
    );
  }
}

function buildAcousticFoams(
  opaqueBuilder: MeshBuilder,
  translucentBuilder: MeshBuilder,
): void {
  const innerW = BOARD_DIMS.widthWorld - 0.14;
  const innerD = BOARD_DIMS.depthWorld - 0.15;

  opaqueBuilder.addBox(0, 0.124, 0, innerW, 0.026, innerD, -1, 4, 0, 5);

  opaqueBuilder.addBox(
    0,
    0.106,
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
    0,
    0.097,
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
    0,
    0.062,
    0,
    innerW - 0.02,
    0.018,
    innerD - 0.02,
    -1,
    7,
    0,
    5,
  );
  opaqueBuilder.addBox(
    0,
    0.044,
    0,
    innerW - 0.04,
    0.016,
    innerD - 0.04,
    -1,
    7,
    0,
    7,
  );
  for (let i = -5; i <= 5; i++) {
    opaqueBuilder.addBox(
      i * 0.25,
      0.053,
      0,
      0.035,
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
  const pcbW = BOARD_DIMS.widthWorld - 0.14;
  const pcbD = BOARD_DIMS.depthWorld - 0.15;
  const pcbY = 0.082;
  const pcbThickness = 0.013;

  pcbBuilder.addBox(
    0,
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
      pcbY + pcbThickness * 0.5 + 0.007,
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
      pcbY - pcbThickness * 0.5 - 0.007,
      key.worldZ - 0.012,
      0.072,
      0.012,
      0.038,
      key.index,
      6,
      0,
      5,
    );
  }

  pcbBuilder.addBox(
    -0.62,
    pcbY + 0.01,
    -0.04,
    0.095,
    0.012,
    0.095,
    -1,
    6,
    0,
    5,
  );
}

function buildBottomShellAndBattery(builder: MeshBuilder): void {
  const outerW = BOARD_DIMS.widthWorld;
  const outerD = BOARD_DIMS.depthWorld;
  const wallT = 0.075;
  const baseY = 0.0;
  const cavityTopY = 0.145;
  const floorH = 0.032;

  builder.addBeveledSlab(
    0,
    baseY,
    baseY + floorH,
    0,
    outerW - 0.05,
    outerD - 0.05,
    outerW,
    outerD,
    -1,
    8,
    0,
    8,
  );

  builder.addBeveledSlab(
    0,
    baseY + floorH,
    cavityTopY,
    -(outerD - wallT) * 0.5,
    outerW,
    wallT,
    outerW,
    wallT,
    -1,
    8,
    0,
    8,
  );
  builder.addBeveledSlab(
    0,
    baseY + floorH,
    cavityTopY - 0.025,
    (outerD - wallT) * 0.5,
    outerW,
    wallT,
    outerW,
    wallT,
    -1,
    8,
    0,
    8,
  );
  builder.addBeveledSlab(
    -(outerW - wallT) * 0.5,
    baseY + floorH,
    cavityTopY - 0.01,
    0,
    wallT,
    outerD - wallT * 2,
    wallT,
    outerD - wallT * 2,
    -1,
    8,
    0,
    8,
  );
  builder.addBeveledSlab(
    (outerW - wallT) * 0.5,
    baseY + floorH,
    cavityTopY - 0.01,
    0,
    wallT,
    outerD - wallT * 2,
    wallT,
    outerD - wallT * 2,
    -1,
    8,
    0,
    8,
  );

  const cellW = 1.18;
  const cellD = 0.64;
  const cellH = 0.036;
  const cellY = baseY + floorH + cellH * 0.5 + 0.002;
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
    -0.98,
    cavityTopY - 0.035,
    -outerD * 0.5 - 0.004,
    0.11,
    0.038,
    0.022,
    -1,
    8,
    3,
    3,
  );
  builder.addBox(
    -0.74,
    cavityTopY - 0.035,
    -outerD * 0.5 - 0.004,
    0.14,
    0.028,
    0.02,
    -1,
    8,
    4,
    2,
  );
  builder.addBox(
    1.12,
    cavityTopY - 0.035,
    -outerD * 0.5 - 0.004,
    0.18,
    0.042,
    0.032,
    -1,
    8,
    3,
    2,
  );

  for (const fx of [-1.28, 1.28]) {
    builder.addBox(
      fx,
      baseY - 0.012,
      -outerD * 0.5 + 0.22,
      0.24,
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
  const halfW = BOARD_DIMS.widthWorld * 0.92;
  const halfD = BOARD_DIMS.depthWorld * 1.15;
  const y = -0.022;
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
