import {
  DESIGN_PX,
  DEVICE_DIMS,
  UNIT_SCALE,
  pxToWorldX,
  pxToWorldY,
} from "./data";

export interface RawMeshData {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

// Interleaved vertex format: position (3f) | normal (3f) | uv (2f) | tangent (4f) = 12 floats.
class MeshBuilder {
  private verts: number[] = [];
  private idxs: number[] = [];

  addVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    tx = 1,
    ty = 0,
    tz = 0,
    tw = -1,
  ): number {
    const idx = this.verts.length / 12;
    this.verts.push(px, py, pz, nx, ny, nz, u, v, tx, ty, tz, tw);
    return idx;
  }

  addQuadUv(
    bl: readonly [number, number, number, number, number],
    br: readonly [number, number, number, number, number],
    tr: readonly [number, number, number, number, number],
    tl: readonly [number, number, number, number, number],
    n: readonly [number, number, number],
    t: readonly [number, number, number, number] = [1, 0, 0, -1],
  ) {
    const i0 = this.addVertex(
      bl[0],
      bl[1],
      bl[2],
      n[0],
      n[1],
      n[2],
      bl[3],
      bl[4],
      t[0],
      t[1],
      t[2],
      t[3],
    );
    const i1 = this.addVertex(
      br[0],
      br[1],
      br[2],
      n[0],
      n[1],
      n[2],
      br[3],
      br[4],
      t[0],
      t[1],
      t[2],
      t[3],
    );
    const i2 = this.addVertex(
      tr[0],
      tr[1],
      tr[2],
      n[0],
      n[1],
      n[2],
      tr[3],
      tr[4],
      t[0],
      t[1],
      t[2],
      t[3],
    );
    const i3 = this.addVertex(
      tl[0],
      tl[1],
      tl[2],
      n[0],
      n[1],
      n[2],
      tl[3],
      tl[4],
      t[0],
      t[1],
      t[2],
      t[3],
    );
    this.idxs.push(i0, i1, i2, i0, i2, i3);
  }

  addQuad(
    bl: readonly [number, number, number],
    br: readonly [number, number, number],
    tr: readonly [number, number, number],
    tl: readonly [number, number, number],
    n: readonly [number, number, number],
    t: readonly [number, number, number, number] = [1, 0, 0, -1],
  ) {
    this.addQuadUv(
      [bl[0], bl[1], bl[2], 0, 1],
      [br[0], br[1], br[2], 1, 1],
      [tr[0], tr[1], tr[2], 1, 0],
      [tl[0], tl[1], tl[2], 0, 0],
      n,
      t,
    );
  }

  addTriangle(a: number, b: number, c: number) {
    this.idxs.push(a, b, c);
  }

  build(): RawMeshData {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint16Array(this.idxs),
    };
  }
}

interface PerimeterPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  s: number;
}

function sampleRoundedRectPerimeter(
  halfW: number,
  halfH: number,
  radius: number,
  cornerSegs = 8,
): PerimeterPoint[] {
  const r = Math.min(radius, halfW * 0.45, halfH * 0.45);
  const cx = halfW - r;
  const cy = halfH - r;

  const corners: readonly [number, number, number, number][] = [
    [cx, cy, 0, Math.PI / 2],
    [-cx, cy, Math.PI / 2, Math.PI],
    [-cx, -cy, Math.PI, Math.PI * 1.5],
    [cx, -cy, Math.PI * 1.5, Math.PI * 2],
  ];

  const raw: { x: number; y: number; nx: number; ny: number }[] = [];
  for (const [ox, oy, a0, a1] of corners) {
    for (let i = 0; i <= cornerSegs; i++) {
      const a = a0 + ((a1 - a0) * i) / cornerSegs;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      raw.push({
        x: ox + ca * r,
        y: oy + sa * r,
        nx: ca,
        ny: sa,
      });
    }
  }
  raw.push({ ...raw[0]! });

  let totalLen = 0;
  const dists = [0];
  for (let i = 1; i < raw.length; i++) {
    totalLen += Math.hypot(
      raw[i]!.x - raw[i - 1]!.x,
      raw[i]!.y - raw[i - 1]!.y,
    );
    dists.push(totalLen);
  }

  return raw.map((pt, i) => ({
    ...pt,
    s: totalLen > 0 ? dists[i]! / totalLen : 0,
  }));
}

function addFrontRectPx(
  b: MeshBuilder,
  x0Px: number,
  y0Px: number,
  x1Px: number,
  y1Px: number,
  z: number,
  uvOriginX = 0,
  uvOriginY = 0,
  uvSpanX = DESIGN_PX,
  uvSpanY = DESIGN_PX,
) {
  const x0 = pxToWorldX(x0Px);
  const x1 = pxToWorldX(x1Px);
  const yTop = pxToWorldY(y0Px);
  const yBot = pxToWorldY(y1Px);
  const u0 = (x0Px - uvOriginX) / uvSpanX;
  const u1 = (x1Px - uvOriginX) / uvSpanX;
  const v0 = (y0Px - uvOriginY) / uvSpanY;
  const v1 = (y1Px - uvOriginY) / uvSpanY;

  b.addQuadUv(
    [x0, yBot, z, u0, v1],
    [x1, yBot, z, u1, v1],
    [x1, yTop, z, u1, v0],
    [x0, yTop, z, u0, v0],
    [0, 0, 1],
    [1, 0, 0, -1],
  );
}

// Back-side coordinates: looking at -Z from behind, left is +X (bx=0) and right is -X (bx=540).
function backPxToWorldX(bx: number): number {
  return (DESIGN_PX / 2 - bx) * UNIT_SCALE;
}

function addBackRectPx(
  b: MeshBuilder,
  bx0: number,
  by0: number,
  bx1: number,
  by1: number,
  z: number,
  uvOriginX = 0,
  uvOriginY = 0,
  uvSpanX = DESIGN_PX,
  uvSpanY = DESIGN_PX,
) {
  // Looking at -Z from behind: bx0 is on the left (+X), bx1 is on the right (-X)
  const xLeft = backPxToWorldX(bx0);
  const xRight = backPxToWorldX(bx1);
  const yTop = pxToWorldY(by0);
  const yBot = pxToWorldY(by1);
  const u0 = (bx0 - uvOriginX) / uvSpanX;
  const u1 = (bx1 - uvOriginX) / uvSpanX;
  const v0 = (by0 - uvOriginY) / uvSpanY;
  const v1 = (by1 - uvOriginY) / uvSpanY;

  // CCW viewed from -Z: bl=(xLeft, yBot), br=(xRight, yBot), tr=(xRight, yTop), tl=(xLeft, yTop)
  b.addQuadUv(
    [xLeft, yBot, z, u0, v1],
    [xRight, yBot, z, u1, v1],
    [xRight, yTop, z, u1, v0],
    [xLeft, yTop, z, u0, v0],
    [0, 0, -1],
    [-1, 0, 0, -1],
  );
}

/** Adds the 4 inward-facing recess walls of a rectangular cavity in the +Z face. */
function addCavityWallsPx(
  b: MeshBuilder,
  leftPx: number,
  topPx: number,
  widthPx: number,
  heightPx: number,
  zFront: number,
  zBack: number,
  taperWorld = 0,
) {
  const x0f = pxToWorldX(leftPx);
  const x1f = pxToWorldX(leftPx + widthPx);
  const yTopf = pxToWorldY(topPx);
  const yBotf = pxToWorldY(topPx + heightPx);

  const x0b = x0f + taperWorld;
  const x1b = x1f - taperWorld;
  const yTopb = yTopf - taperWorld;
  const yBotb = yBotf + taperWorld;

  const dz = zFront - zBack;
  const slopeLen = Math.hypot(dz, taperWorld) || 1;
  const nAxis = dz / slopeLen;
  const nZ = taperWorld / slopeLen;

  b.addQuad(
    [x0b, yTopb, zBack],
    [x1b, yTopb, zBack],
    [x1f, yTopf, zFront],
    [x0f, yTopf, zFront],
    [0, -nAxis, nZ],
    [1, 0, 0, 1],
  );
  b.addQuad(
    [x0f, yBotf, zFront],
    [x1f, yBotf, zFront],
    [x1b, yBotb, zBack],
    [x0b, yBotb, zBack],
    [0, nAxis, nZ],
    [1, 0, 0, -1],
  );
  b.addQuad(
    [x0f, yBotf, zFront],
    [x0b, yBotb, zBack],
    [x0b, yTopb, zBack],
    [x0f, yTopf, zFront],
    [nAxis, 0, nZ],
    [0, 0, -1, -1],
  );
  b.addQuad(
    [x1b, yBotb, zBack],
    [x1f, yBotf, zFront],
    [x1f, yTopf, zFront],
    [x1b, yTopb, zBack],
    [-nAxis, 0, nZ],
    [0, 0, 1, -1],
  );
}

/** Adds the 4 inward-facing recess walls of a rectangular cavity in the -Z (rear) face. */
function addBackCavityWallsPx(
  b: MeshBuilder,
  bx0: number,
  by0: number,
  bw: number,
  bh: number,
  zOuter: number,
  zInner: number,
  taperWorld = 0,
) {
  // zOuter is more negative (rear exterior); zInner is closer to 0 (recessed inside chassis)
  const xLf = backPxToWorldX(bx0); // +X side (left when viewed from rear)
  const xRf = backPxToWorldX(bx0 + bw); // -X side (right when viewed from rear)
  const yTf = pxToWorldY(by0);
  const yBf = pxToWorldY(by0 + bh);

  const xLb = xLf - taperWorld;
  const xRb = xRf + taperWorld;
  const yTb = yTf - taperWorld;
  const yBb = yBf + taperWorld;

  const dz = zInner - zOuter; // positive
  const slopeLen = Math.hypot(dz, taperWorld) || 1;
  const nAxis = dz / slopeLen;
  const nZ = -taperWorld / slopeLen;

  // Top inner wall (normal points -Y and slightly -Z)
  b.addQuad(
    [xLb, yTb, zInner],
    [xRb, yTb, zInner],
    [xRf, yTf, zOuter],
    [xLf, yTf, zOuter],
    [0, -nAxis, nZ],
    [-1, 0, 0, 1],
  );
  // Bottom inner wall (normal points +Y and slightly -Z)
  b.addQuad(
    [xLf, yBf, zOuter],
    [xRf, yBf, zOuter],
    [xRb, yBb, zInner],
    [xLb, yBb, zInner],
    [0, nAxis, nZ],
    [-1, 0, 0, -1],
  );
  // Left wall (at +X, normal points -X toward center)
  b.addQuad(
    [xLf, yBf, zOuter],
    [xLb, yBb, zInner],
    [xLb, yTb, zInner],
    [xLf, yTf, zOuter],
    [-nAxis, 0, nZ],
    [0, 0, 1, -1],
  );
  // Right wall (at -X, normal points +X toward center)
  b.addQuad(
    [xRb, yBb, zInner],
    [xRf, yBf, zOuter],
    [xRf, yTf, zOuter],
    [xRb, yTb, zInner],
    [nAxis, 0, nZ],
    [0, 0, -1, -1],
  );
}

/** Builds the molded ABS front faceplate with true recessed cutouts for the bezel & switch bay. */
function buildFaceplateMesh(): RawMeshData {
  const b = new MeshBuilder();
  const {
    half,
    halfDepth,
    edgeBevel,
    cornerRadius,
    bezelPx,
    switchPx,
    bezelRecess,
  } = DEVICE_DIMS;

  const flatHalf = half - edgeBevel;
  const flatRadius = Math.max(0.012, cornerRadius - edgeBevel);

  const boxL = bezelPx.left; // 18
  const boxR = bezelPx.left + bezelPx.width; // 522
  const boxB = DESIGN_PX - 18; // 522

  const ring = sampleRoundedRectPerimeter(flatHalf, flatHalf, flatRadius, 8);
  const clampPx = (v: number) => Math.max(boxL, Math.min(boxR, v));
  const worldToPxX = (wx: number) => wx / UNIT_SCALE + DESIGN_PX / 2;
  const worldToPxY = (wy: number) => DESIGN_PX / 2 - wy / UNIT_SCALE;

  for (let i = 0; i < ring.length - 1; i++) {
    const p0 = ring[i]!;
    const p1 = ring[i + 1]!;
    const ox0 = worldToPxX(p0.x);
    const oy0 = worldToPxY(p0.y);
    const ox1 = worldToPxX(p1.x);
    const oy1 = worldToPxY(p1.y);
    const ix0 = clampPx(ox0);
    const iy0 = clampPx(oy0);
    const ix1 = clampPx(ox1);
    const iy1 = clampPx(oy1);

    const a = b.addVertex(
      p0.x,
      p0.y,
      halfDepth,
      0,
      0,
      1,
      ox0 / DESIGN_PX,
      oy0 / DESIGN_PX,
    );
    const c = b.addVertex(
      p1.x,
      p1.y,
      halfDepth,
      0,
      0,
      1,
      ox1 / DESIGN_PX,
      oy1 / DESIGN_PX,
    );
    const d = b.addVertex(
      pxToWorldX(ix1),
      pxToWorldY(iy1),
      halfDepth,
      0,
      0,
      1,
      ix1 / DESIGN_PX,
      iy1 / DESIGN_PX,
    );
    const e = b.addVertex(
      pxToWorldX(ix0),
      pxToWorldY(iy0),
      halfDepth,
      0,
      0,
      1,
      ix0 / DESIGN_PX,
      iy0 / DESIGN_PX,
    );
    b.addTriangle(a, c, d);
    b.addTriangle(a, d, e);
  }

  const bzB = bezelPx.top + bezelPx.height;
  const swL = switchPx.left;
  const swR = switchPx.left + switchPx.width;
  const swT = switchPx.top;
  const swB = switchPx.top + switchPx.height;

  addFrontRectPx(b, boxL, bzB, boxR, swT, halfDepth);
  addFrontRectPx(b, boxL, swT, swL, swB, halfDepth);
  addFrontRectPx(b, swR, swT, boxR, swB, halfDepth);
  addFrontRectPx(b, boxL, swB, boxR, boxB, halfDepth);

  addCavityWallsPx(
    b,
    bezelPx.left,
    bezelPx.top,
    bezelPx.width,
    bezelPx.height,
    halfDepth,
    halfDepth - bezelRecess,
    0.008,
  );

  return b.build();
}

/** Builds the chamfered, rounded molded ABS side casing with a subtle parting seam. */
function buildChassisSidesMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { half, halfDepth, edgeBevel, cornerRadius } = DEVICE_DIMS;

  const stations: readonly [number, number][] = [
    [edgeBevel, halfDepth],
    [edgeBevel * 0.35, halfDepth - edgeBevel * 0.28],
    [0, halfDepth - edgeBevel],
    [0, -0.09],
    [0.007, -0.095],
    [0.007, -0.107],
    [0, -0.112],
    [0, -halfDepth + edgeBevel],
    [edgeBevel * 0.35, -halfDepth + edgeBevel * 0.28],
    [edgeBevel, -halfDepth],
  ];

  const rings = stations.map(([inset, z]) => ({
    z,
    inset,
    pts: sampleRoundedRectPerimeter(
      half - inset,
      half - inset,
      Math.max(0.012, cornerRadius - inset),
      8,
    ),
  }));

  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s]!;
    const r1 = rings[s + 1]!;
    const dz = r1.z - r0.z;
    const dInset = r1.inset - r0.inset;
    const nRadRaw = -dz;
    const nZRaw = -dInset;
    const nLen = Math.hypot(nRadRaw, nZRaw) || 1;
    const nRad = nRadRaw / nLen;
    const nZ = nZRaw / nLen;

    const v0 = s / (rings.length - 1);
    const v1 = (s + 1) / (rings.length - 1);

    for (let i = 0; i < r0.pts.length - 1; i++) {
      const a0 = r0.pts[i]!;
      const b0 = r0.pts[i + 1]!;
      const a1 = r1.pts[i]!;
      const b1 = r1.pts[i + 1]!;

      const i0 = b.addVertex(
        a0.x,
        a0.y,
        r0.z,
        a0.nx * nRad,
        a0.ny * nRad,
        nZ,
        a0.s,
        v0,
      );
      const i1 = b.addVertex(
        a1.x,
        a1.y,
        r1.z,
        a1.nx * nRad,
        a1.ny * nRad,
        nZ,
        a1.s,
        v1,
      );
      const i2 = b.addVertex(
        b1.x,
        b1.y,
        r1.z,
        b1.nx * nRad,
        b1.ny * nRad,
        nZ,
        b1.s,
        v1,
      );
      const i3 = b.addVertex(
        b0.x,
        b0.y,
        r0.z,
        b0.nx * nRad,
        b0.ny * nRad,
        nZ,
        b0.s,
        v0,
      );

      b.addTriangle(i0, i1, i2);
      b.addTriangle(i0, i2, i3);
    }
  }

  return b.build();
}

// Rear hardware layout in 540x540 backplate px coordinates (left -> right when viewing the back)
export const BACK_LAYOUT = {
  spec: { x0: 66, y0: 64, x1: 474, y1: 218 },
  vent: { x0: 68, y0: 256, x1: 230, y1: 446 },
  battery: { x0: 258, y0: 256, x1: 472, y1: 454 },
  screws: [
    [46, 46],
    [494, 46],
    [46, 494],
    [494, 494],
  ] as readonly (readonly [number, number])[],
} as const;

/**
 * Builds the rear molded ABS casing WITH true recessed 3D cavities for:
 * 1) the anodized technical spec plate, 2) the thermistor louver chamber, and 3) the battery cover bay.
 */
function buildBackplateMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { half, halfDepth, edgeBevel, cornerRadius } = DEVICE_DIMS;
  const flatHalf = half - edgeBevel;
  const flatRadius = Math.max(0.012, cornerRadius - edgeBevel);
  const zBack = -halfDepth;

  const boxMin = 24;
  const boxMax = DESIGN_PX - 24; // 516

  // 1. Watertight outer border bridging the rounded rear perimeter to [24..516] frame
  const ring = sampleRoundedRectPerimeter(flatHalf, flatHalf, flatRadius, 8);
  const clampPx = (v: number) => Math.max(boxMin, Math.min(boxMax, v));
  const worldToBx = (wx: number) => DESIGN_PX / 2 - wx / UNIT_SCALE;
  const worldToBy = (wy: number) => DESIGN_PX / 2 - wy / UNIT_SCALE;

  for (let i = 0; i < ring.length - 1; i++) {
    const p0 = ring[i]!;
    const p1 = ring[i + 1]!;
    const ox0 = worldToBx(p0.x);
    const oy0 = worldToBy(p0.y);
    const ox1 = worldToBx(p1.x);
    const oy1 = worldToBy(p1.y);
    const ix0 = clampPx(ox0);
    const iy0 = clampPx(oy0);
    const ix1 = clampPx(ox1);
    const iy1 = clampPx(oy1);

    const a = b.addVertex(
      p0.x,
      p0.y,
      zBack,
      0,
      0,
      -1,
      ox0 / DESIGN_PX,
      oy0 / DESIGN_PX,
      -1,
      0,
      0,
      -1,
    );
    const c = b.addVertex(
      p1.x,
      p1.y,
      zBack,
      0,
      0,
      -1,
      ox1 / DESIGN_PX,
      oy1 / DESIGN_PX,
      -1,
      0,
      0,
      -1,
    );
    const d = b.addVertex(
      backPxToWorldX(ix1),
      pxToWorldY(iy1),
      zBack,
      0,
      0,
      -1,
      ix1 / DESIGN_PX,
      iy1 / DESIGN_PX,
      -1,
      0,
      0,
      -1,
    );
    const e = b.addVertex(
      backPxToWorldX(ix0),
      pxToWorldY(iy0),
      zBack,
      0,
      0,
      -1,
      ix0 / DESIGN_PX,
      iy0 / DESIGN_PX,
      -1,
      0,
      0,
      -1,
    );
    // Reversed winding for -Z normal
    b.addTriangle(a, d, c);
    b.addTriangle(a, e, d);
  }

  // 2. Tile [24..516]x[24..516] around the 3 true rear cavities: spec, vent, battery
  const { spec, vent, battery } = BACK_LAYOUT;

  // Above spec plate
  addBackRectPx(b, boxMin, boxMin, boxMax, spec.y0, zBack);
  // Left & right of spec plate
  addBackRectPx(b, boxMin, spec.y0, spec.x0, spec.y1, zBack);
  addBackRectPx(b, spec.x1, spec.y0, boxMax, spec.y1, zBack);
  // Bridge between spec plate and vent/battery row
  addBackRectPx(b, boxMin, spec.y1, boxMax, vent.y0, zBack);
  // Left of vent
  addBackRectPx(b, boxMin, vent.y0, vent.x0, battery.y1, zBack);
  // Strip below vent to align with battery bottom
  addBackRectPx(b, vent.x0, vent.y1, vent.x1, battery.y1, zBack);
  // Bridge between vent and battery door
  addBackRectPx(b, vent.x1, vent.y0, battery.x0, battery.y1, zBack);
  // Right of battery door
  addBackRectPx(b, battery.x1, vent.y0, boxMax, battery.y1, zBack);
  // Bottom strip below battery door
  addBackRectPx(b, boxMin, battery.y1, boxMax, boxMax, zBack);

  // 3. Real beveled recess walls for all 3 cavities
  addBackCavityWallsPx(
    b,
    spec.x0,
    spec.y0,
    spec.x1 - spec.x0,
    spec.y1 - spec.y0,
    zBack,
    zBack + 0.018,
    0.005,
  );
  addBackCavityWallsPx(
    b,
    vent.x0,
    vent.y0,
    vent.x1 - vent.x0,
    vent.y1 - vent.y0,
    zBack,
    zBack + 0.044,
    0.005,
  );
  addBackCavityWallsPx(
    b,
    battery.x0,
    battery.y0,
    battery.x1 - battery.x0,
    battery.y1 - battery.y0,
    zBack,
    zBack + 0.022,
    0.004,
  );

  // 4. 7 real 3D chamfered horizontal thermistor louver slats spanning across the recessed vent cavity
  const slatCount = 7;
  const ventH = vent.y1 - vent.y0;
  const pitch = ventH / (slatCount + 1);
  const slatH = pitch * 0.56;
  const xL = backPxToWorldX(vent.x0 + 2);
  const xR = backPxToWorldX(vent.x1 - 2);
  const zSlatOut = zBack + 0.004;
  const zSlatIn = zBack + 0.026;

  for (let i = 0; i < slatCount; i++) {
    const cyPx = vent.y0 + pitch * (i + 1);
    const yT = pxToWorldY(cyPx - slatH / 2);
    const yB = pxToWorldY(cyPx + slatH / 2);
    const u0 = (vent.x0 + 2) / DESIGN_PX;
    const u1 = (vent.x1 - 2) / DESIGN_PX;
    const v0 = (cyPx - slatH / 2) / DESIGN_PX;
    const v1 = (cyPx + slatH / 2) / DESIGN_PX;

    // Outer louver face (-Z)
    b.addQuadUv(
      [xL, yB, zSlatOut, u0, v1],
      [xR, yB, zSlatOut, u1, v1],
      [xR, yT, zSlatOut, u1, v0],
      [xL, yT, zSlatOut, u0, v0],
      [0, 0, -1],
      [-1, 0, 0, -1],
    );
    // Top face of slat (+Y, visible when looking down into the slots)
    b.addQuad(
      [xL, yT, zSlatOut],
      [xR, yT, zSlatOut],
      [xR, yT, zSlatIn],
      [xL, yT, zSlatIn],
      [0, 1, 0],
      [-1, 0, 0, 1],
    );
    // Bottom face of slat (-Y, visible when looking up into the slots)
    b.addQuad(
      [xL, yB, zSlatIn],
      [xR, yB, zSlatIn],
      [xR, yB, zSlatOut],
      [xL, yB, zSlatOut],
      [0, -1, 0],
      [-1, 0, 0, -1],
    );
  }

  return b.build();
}

/** Samples the wall-mount keyhole contour in 540px backplate coordinates, CCW when viewed from behind (-Z). */
function sampleKeyholeContourPx(): readonly (readonly [number, number])[] {
  const { spec } = BACK_LAYOUT;
  const kx = (spec.x0 + spec.x1) / 2; // 270
  const yTop = spec.y0 + 23; // 87
  const yBot = spec.y0 + 53; // 117
  const rTop = 6.75;
  const rBot = 13.5;
  const alpha = Math.asin(rTop / rBot); // 30 deg where slot tangents meet circle

  const pts: [number, number][] = [];
  // Screen-CCW viewed from -Z means +bx is Right, -by is Up -> angle theta in screen coords:
  // bx = cx + r * cos(theta), by = cy - r * sin(theta), theta increasing goes CCW on screen.

  // 1. Top semicircle: from right tangent (theta = 0) to left tangent (theta = PI)
  const topSegs = 12;
  for (let i = 0; i <= topSegs; i++) {
    const theta = (i / topSegs) * Math.PI;
    pts.push([kx + Math.cos(theta) * rTop, yTop - Math.sin(theta) * rTop]);
  }

  // 2. Left straight vertical slot edge down to circle intersection
  const leftStartTheta = Math.PI / 2 + alpha;
  const rightEndTheta = Math.PI / 2 - alpha + Math.PI * 2;
  const botSegs = 24;
  for (let i = 0; i <= botSegs; i++) {
    const theta =
      leftStartTheta + ((rightEndTheta - leftStartTheta) * i) / botSegs;
    pts.push([kx + Math.cos(theta) * rBot, yBot - Math.sin(theta) * rBot]);
  }

  // 3. Close back to right tangent of top semicircle
  pts.push([kx + rTop, yTop]);
  return pts;
}

/** Projects a ray from (cx, cy) through (px, py) onto [x0, x1] x [y0, y1] and reports the hit edge (0=R, 1=T, 2=L, 3=B). */
function projectPointToRectEdge(
  cx: number,
  cy: number,
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number; edge: number } {
  const dx = px - cx;
  const dy = py - cy;
  let t = Number.POSITIVE_INFINITY;
  let edge = 0;

  if (dx > 1e-6) {
    const tr = (x1 - cx) / dx;
    if (tr < t) {
      t = tr;
      edge = 0;
    }
  } else if (dx < -1e-6) {
    const tl = (x0 - cx) / dx;
    if (tl < t) {
      t = tl;
      edge = 2;
    }
  }
  if (dy < -1e-6) {
    const tt = (y0 - cy) / dy;
    if (tt < t) {
      t = tt;
      edge = 1;
    }
  } else if (dy > 1e-6) {
    const tb = (y1 - cy) / dy;
    if (tb < t) {
      t = tb;
      edge = 3;
    }
  }
  return { x: cx + dx * t, y: cy + dy * t, edge };
}

/** Builds the recessed anodized dark metal technical spec plate WITH a true 3D keyhole cutout and chamfered rim. */
function buildBackSpecPlateMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { spec } = BACK_LAYOUT;
  const zPlate = -DEVICE_DIMS.halfDepth + 0.015;
  const pX0 = spec.x0 + 1;
  const pY0 = spec.y0 + 1;
  const pX1 = spec.x1 - 1;
  const pY1 = spec.y1 - 1;
  const spanX = spec.x1 - spec.x0;
  const spanY = spec.y1 - spec.y0;

  // Sub-tile enclosing the keyhole cutout
  const kx = (spec.x0 + spec.x1) / 2;
  const tX0 = kx - 22;
  const tX1 = kx + 22;
  const tY0 = spec.y0 + 10;
  const tY1 = spec.y0 + 74;

  // 1. Surrounding flat brushed-aluminum strips around the keyhole tile
  addBackRectPx(b, pX0, pY0, pX1, tY0, zPlate, spec.x0, spec.y0, spanX, spanY);
  addBackRectPx(b, pX0, tY1, pX1, pY1, zPlate, spec.x0, spec.y0, spanX, spanY);
  addBackRectPx(b, pX0, tY0, tX0, tY1, zPlate, spec.x0, spec.y0, spanX, spanY);
  addBackRectPx(b, tX1, tY0, pX1, tY1, zPlate, spec.x0, spec.y0, spanX, spanY);

  // 2. Watertight star triangulation from the smooth keyhole contour to the tile border (including all 4 tile corners)
  const contour = sampleKeyholeContourPx();
  const centerX = kx;
  const centerY = spec.y0 + 46;
  const uOf = (bx: number) => (bx - spec.x0) / spanX;
  const vOf = (by: number) => (by - spec.y0) / spanY;

  const addSpecVert = (bx: number, by: number) =>
    b.addVertex(
      backPxToWorldX(bx),
      pxToWorldY(by),
      zPlate,
      0,
      0,
      -1,
      uOf(bx),
      vOf(by),
      -1,
      0,
      0,
      -1,
    );

  // Corner after edge e in screen-CCW order: 0(R)->TR, 1(T)->TL, 2(L)->BL, 3(B)->BR
  const cornerAfterEdge: readonly (readonly [number, number])[] = [
    [tX1, tY0],
    [tX0, tY0],
    [tX0, tY1],
    [tX1, tY1],
  ];

  for (let i = 0; i < contour.length - 1; i++) {
    const [ix0, iy0] = contour[i]!;
    const [ix1, iy1] = contour[i + 1]!;
    const out0 = projectPointToRectEdge(
      centerX,
      centerY,
      ix0,
      iy0,
      tX0,
      tY0,
      tX1,
      tY1,
    );
    const out1 = projectPointToRectEdge(
      centerX,
      centerY,
      ix1,
      iy1,
      tX0,
      tY0,
      tX1,
      tY1,
    );

    const vIn0 = addSpecVert(ix0, iy0);
    const vIn1 = addSpecVert(ix1, iy1);
    let prevOut = addSpecVert(out0.x, out0.y);
    let curEdge = out0.edge;

    while (curEdge !== out1.edge) {
      const [cx, cy] = cornerAfterEdge[curEdge]!;
      const vCorner = addSpecVert(cx, cy);
      b.addTriangle(vIn0, prevOut, vCorner);
      prevOut = vCorner;
      curEdge = (curEdge + 1) % 4;
    }

    const vOut1 = addSpecVert(out1.x, out1.y);
    b.addTriangle(vIn0, prevOut, vOut1);
    b.addTriangle(vIn0, vOut1, vIn1);
  }

  // 3. Machined anodized aluminum chamfer lip going 0.007 units into the keyhole opening
  const zChamfer = zPlate + 0.007;
  for (let i = 0; i < contour.length - 1; i++) {
    const [bx0, by0] = contour[i]!;
    const [bx1, by1] = contour[i + 1]!;
    const wx0 = backPxToWorldX(bx0);
    const wy0 = pxToWorldY(by0);
    const wx1 = backPxToWorldX(bx1);
    const wy1 = pxToWorldY(by1);

    // Segment vector along CCW contour; inward normal points toward hole center
    const tx = wx1 - wx0;
    const ty = wy1 - wy0;
    const tLen = Math.hypot(tx, ty) || 1;
    // Cross(tangent, +Z) = (ty, -tx, 0) points inward toward the hole center
    const inX = ty / tLen;
    const inY = -tx / tLen;
    const nLen = Math.hypot(inX, inY, -0.45) || 1;
    const nx = inX / nLen;
    const ny = inY / nLen;
    const nz = -0.45 / nLen;

    const shrink = 0.002;
    const p0 = b.addVertex(wx0, wy0, zPlate, nx, ny, nz, uOf(bx0), vOf(by0));
    const p1 = b.addVertex(
      wx0 + inX * shrink,
      wy0 + inY * shrink,
      zChamfer,
      nx,
      ny,
      nz,
      uOf(bx0),
      vOf(by0),
    );
    const p2 = b.addVertex(
      wx1 + inX * shrink,
      wy1 + inY * shrink,
      zChamfer,
      nx,
      ny,
      nz,
      uOf(bx1),
      vOf(by1),
    );
    const p3 = b.addVertex(wx1, wy1, zPlate, nx, ny, nz, uOf(bx1), vOf(by1));
    b.addTriangle(p0, p3, p2);
    b.addTriangle(p0, p2, p1);
  }

  return b.build();
}

/** Builds the dark interior backing floor behind the 3D thermistor vent louvers, battery seam, and recessed keyhole cavity. */
function buildBackRecessFloorMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { spec, vent, battery } = BACK_LAYOUT;
  const zPlate = -DEVICE_DIMS.halfDepth + 0.015;
  const zVentFloor = -DEVICE_DIMS.halfDepth + 0.042;
  const zBatSeamFloor = -DEVICE_DIMS.halfDepth + 0.02;

  // Vent chamber floor (maps to perforated mesh top half of ventMeshTex: v in 0..0.48)
  addBackRectPx(
    b,
    vent.x0,
    vent.y0,
    vent.x1,
    vent.y1,
    zVentFloor,
    vent.x0,
    vent.y0,
    vent.x1 - vent.x0,
    (vent.y1 - vent.y0) / 0.46,
  );

  // Battery seam floor (maps to deep solid matte-black bottom half: v in 0.6..0.95)
  const bLeft = backPxToWorldX(battery.x0);
  const bRight = backPxToWorldX(battery.x1);
  const bTop = pxToWorldY(battery.y0);
  const bBot = pxToWorldY(battery.y1);
  b.addQuadUv(
    [bLeft, bBot, zBatSeamFloor, 0.1, 0.9],
    [bRight, bBot, zBatSeamFloor, 0.9, 0.9],
    [bRight, bTop, zBatSeamFloor, 0.9, 0.6],
    [bLeft, bTop, zBatSeamFloor, 0.1, 0.6],
    [0, 0, -1],
    [-1, 0, 0, -1],
  );

  // Deep recessed 3D keyhole wall-mount barrel + dark inner cavity floor
  const contour = sampleKeyholeContourPx();
  const zBarrelStart = zPlate + 0.0065;
  const zKeyholeFloor = zPlate + 0.068;
  const shrink = 0.002;

  for (let i = 0; i < contour.length - 1; i++) {
    const [bx0, by0] = contour[i]!;
    const [bx1, by1] = contour[i + 1]!;
    const wx0 = backPxToWorldX(bx0);
    const wy0 = pxToWorldY(by0);
    const wx1 = backPxToWorldX(bx1);
    const wy1 = pxToWorldY(by1);

    const tx = wx1 - wx0;
    const ty = wy1 - wy0;
    const tLen = Math.hypot(tx, ty) || 1;
    const inX = ty / tLen;
    const inY = -tx / tLen;

    const sx0 = wx0 + inX * shrink;
    const sy0 = wy0 + inY * shrink;
    const sx1 = wx1 + inX * shrink;
    const sy1 = wy1 + inY * shrink;

    const p0 = b.addVertex(sx0, sy0, zBarrelStart, inX, inY, 0, 0.5, 0.75);
    const p1 = b.addVertex(sx0, sy0, zKeyholeFloor, inX, inY, 0, 0.5, 0.95);
    const p2 = b.addVertex(sx1, sy1, zKeyholeFloor, inX, inY, 0, 0.5, 0.95);
    const p3 = b.addVertex(sx1, sy1, zBarrelStart, inX, inY, 0, 0.5, 0.75);
    b.addTriangle(p0, p3, p2);
    b.addTriangle(p0, p2, p1);
  }

  // Deep dark keyhole cavity back wall
  const kx = (spec.x0 + spec.x1) / 2;
  const kL = backPxToWorldX(kx - 20);
  const kR = backPxToWorldX(kx + 20);
  const kT = pxToWorldY(spec.y0 + 12);
  const kB = pxToWorldY(spec.y0 + 72);
  b.addQuadUv(
    [kL, kB, zKeyholeFloor, 0.1, 0.95],
    [kR, kB, zKeyholeFloor, 0.9, 0.95],
    [kR, kT, zKeyholeFloor, 0.9, 0.65],
    [kL, kT, zKeyholeFloor, 0.1, 0.65],
    [0, 0, -1],
    [-1, 0, 0, -1],
  );

  return b.build();
}

/** Builds a horizontal rounded grip rib protruding outward along -Z on the rear battery cover. */
function addBackHorizontalRib(
  b: MeshBuilder,
  cx: number,
  cy: number,
  zBase: number,
  width: number,
  radius: number,
  depth: number,
  radialSegs = 6,
) {
  const x0 = cx - width / 2;
  const x1 = cx + width / 2;
  const leftIdxs: number[] = [];
  const rightIdxs: number[] = [];

  for (let i = 0; i <= radialSegs; i++) {
    const t = i / radialSegs;
    const phi = -Math.PI / 2 + t * Math.PI;
    const sy = Math.sin(phi);
    const cz = Math.cos(phi);
    const py = cy + sy * radius;
    const pz = zBase - cz * depth;
    const nyRaw = sy / radius;
    const nzRaw = -cz / depth;
    const nLen = Math.hypot(nyRaw, nzRaw) || 1;

    leftIdxs.push(
      b.addVertex(
        x1,
        py,
        pz,
        0,
        nyRaw / nLen,
        nzRaw / nLen,
        0,
        t,
        -1,
        0,
        0,
        -1,
      ),
    );
    rightIdxs.push(
      b.addVertex(
        x0,
        py,
        pz,
        0,
        nyRaw / nLen,
        nzRaw / nLen,
        1,
        t,
        -1,
        0,
        0,
        -1,
      ),
    );
  }
  for (let i = 0; i < radialSegs; i++) {
    b.addTriangle(leftIdxs[i]!, rightIdxs[i]!, rightIdxs[i + 1]!);
    b.addTriangle(leftIdxs[i]!, rightIdxs[i + 1]!, leftIdxs[i + 1]!);
  }
}

/** Builds the separate chamfered 3D battery door with real molded thumb grip ridges. */
function buildBackBatteryDoorMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { battery } = BACK_LAYOUT;
  const zBack = -DEVICE_DIMS.halfDepth;

  // Leave a crisp 2.5px physical shadow gap around the battery door inside its recessed bay
  const gap = 2.5;
  const bx0 = battery.x0 + gap;
  const by0 = battery.y0 + gap;
  const bx1 = battery.x1 - gap;
  const by1 = battery.y1 - gap;

  const xL = backPxToWorldX(bx0); // +X
  const xR = backPxToWorldX(bx1); // -X
  const yT = pxToWorldY(by0);
  const yB = pxToWorldY(by1);
  const cx = (xL + xR) / 2;
  const cy = (yT + yB) / 2;
  const hw = (xL - xR) / 2;
  const hh = (yT - yB) / 2;
  const bevel = 0.01;
  const zOuter = zBack - 0.002; // slightly flush/proud
  const zInner = zBack + 0.018;

  const stations: readonly [number, number][] = [
    [bevel, zOuter],
    [bevel * 0.3, zOuter + bevel * 0.35],
    [0, zOuter + bevel],
    [0, zInner],
  ];
  const rings = stations.map(([inset, z]) => ({
    z,
    inset,
    pts: sampleRoundedRectPerimeter(
      hw - inset,
      hh - inset,
      Math.max(0.008, 0.032 - inset),
      5,
    ),
  }));

  // Chamfered perimeter edges of battery door (UVs mapped to full backplate 0..1)
  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s]!;
    const r1 = rings[s + 1]!;
    const dz = r1.z - r0.z;
    const dInset = r1.inset - r0.inset;
    const nRadRaw = dz;
    const nZRaw = dInset;
    const nLen = Math.hypot(nRadRaw, nZRaw) || 1;
    const nRad = nRadRaw / nLen;
    const nZ = nZRaw / nLen;

    for (let i = 0; i < r0.pts.length - 1; i++) {
      const a0 = r0.pts[i]!;
      const b0 = r0.pts[i + 1]!;
      const a1 = r1.pts[i]!;
      const b1 = r1.pts[i + 1]!;

      const uOf = (wx: number) => 0.5 - wx / (DEVICE_DIMS.half * 2);
      const vOf = (wy: number) => 0.5 - wy / (DEVICE_DIMS.half * 2);

      const i0 = b.addVertex(
        cx + a0.x,
        cy + a0.y,
        r0.z,
        a0.nx * nRad,
        a0.ny * nRad,
        nZ,
        uOf(cx + a0.x),
        vOf(cy + a0.y),
      );
      const i1 = b.addVertex(
        cx + a1.x,
        cy + a1.y,
        r1.z,
        a1.nx * nRad,
        a1.ny * nRad,
        nZ,
        uOf(cx + a1.x),
        vOf(cy + a1.y),
      );
      const i2 = b.addVertex(
        cx + b1.x,
        cy + b1.y,
        r1.z,
        b1.nx * nRad,
        b1.ny * nRad,
        nZ,
        uOf(cx + b1.x),
        vOf(cy + b1.y),
      );
      const i3 = b.addVertex(
        cx + b0.x,
        cy + b0.y,
        r0.z,
        b0.nx * nRad,
        b0.ny * nRad,
        nZ,
        uOf(cx + b0.x),
        vOf(cy + b0.y),
      );

      // Reversed winding since z increases from r0 to r1 while ring is CCW in XY
      b.addTriangle(i0, i2, i1);
      b.addTriangle(i0, i3, i2);
    }
  }

  // Outer door cap (-Z)
  const frontRing = rings[0]!;
  const uCenter = 0.5 - cx / (DEVICE_DIMS.half * 2);
  const vCenter = 0.5 - cy / (DEVICE_DIMS.half * 2);
  const cIdx = b.addVertex(
    cx,
    cy,
    zOuter,
    0,
    0,
    -1,
    uCenter,
    vCenter,
    -1,
    0,
    0,
    -1,
  );
  const capIdxs = frontRing.pts.map((pt) => {
    const wx = cx + pt.x;
    const wy = cy + pt.y;
    return b.addVertex(
      wx,
      wy,
      zOuter,
      0,
      0,
      -1,
      0.5 - wx / (DEVICE_DIMS.half * 2),
      0.5 - wy / (DEVICE_DIMS.half * 2),
      -1,
      0,
      0,
      -1,
    );
  });
  for (let i = 0; i < capIdxs.length - 1; i++) {
    b.addTriangle(cIdx, capIdxs[i + 1]!, capIdxs[i]!);
  }

  // 4 real 3D tactile thumb grip ribs on the upper half of the battery door
  const ribWidth = 0.22;
  for (let k = 0; k < 4; k++) {
    const ry = pxToWorldY(battery.y0 + 26 + k * 9.5);
    addBackHorizontalRib(b, cx, ry, zOuter + 0.001, ribWidth, 0.007, 0.0085, 6);
  }

  return b.build();
}

/** Builds 4 machined metallic domed corner screw heads seated in the rear corner bosses. */
function buildBackScrewsMesh(): RawMeshData {
  const b = new MeshBuilder();
  const zBase = -DEVICE_DIMS.halfDepth + 0.004;
  const radius = 0.032;
  const domeHeight = 0.011;
  const radialSegs = 16;
  const ringSegs = 4;

  for (const [bx, by] of BACK_LAYOUT.screws) {
    const cx = backPxToWorldX(bx);
    const cy = pxToWorldY(by);

    const rings: number[][] = [];
    for (let r = 0; r <= ringSegs; r++) {
      const t = r / ringSegs;
      const elev = t * (Math.PI / 2);
      const rad = radius * Math.cos(elev);
      const pz = zBase - domeHeight * Math.sin(elev);
      const row: number[] = [];
      for (let i = 0; i <= radialSegs; i++) {
        const a = (i / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nx = ca * Math.cos(elev);
        const ny = sa * Math.cos(elev);
        const nz = -Math.sin(elev) - 0.15;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const u = 0.5 + ca * Math.cos(elev) * 0.48;
        const v = 0.5 - sa * Math.cos(elev) * 0.48;
        row.push(
          b.addVertex(
            cx + ca * rad,
            cy + sa * rad,
            pz,
            nx / nLen,
            ny / nLen,
            nz / nLen,
            u,
            v,
            -1,
            0,
            0,
            -1,
          ),
        );
      }
      rings.push(row);
    }

    for (let r = 0; r < ringSegs; r++) {
      const curr = rings[r]!;
      const next = rings[r + 1]!;
      for (let i = 0; i < radialSegs; i++) {
        // Outward -Z winding
        b.addTriangle(curr[i]!, next[i + 1]!, curr[i + 1]!);
        b.addTriangle(curr[i]!, next[i]!, next[i + 1]!);
      }
    }
  }

  return b.build();
}

/** Builds the recessed black acrylic bezel frame + deeper LCD cavity walls. */
function buildBezelFrameMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, bezelPx, lcdPx, bezelRecess, lcdDepthOffset } =
    DEVICE_DIMS;

  const zFace = halfDepth - bezelRecess;
  const zLcd = halfDepth - lcdDepthOffset;

  const bL = bezelPx.left;
  const bT = bezelPx.top;
  const bR = bL + bezelPx.width;
  const bB = bT + bezelPx.height;

  const lL = lcdPx.left;
  const lT = lcdPx.top;
  const lR = lL + lcdPx.width;
  const lB = lT + lcdPx.height;

  addFrontRectPx(
    b,
    bL,
    bT,
    bR,
    lT,
    zFace,
    bL,
    bT,
    bezelPx.width,
    bezelPx.height,
  );
  addFrontRectPx(
    b,
    bL,
    lB,
    bR,
    bB,
    zFace,
    bL,
    bT,
    bezelPx.width,
    bezelPx.height,
  );
  addFrontRectPx(
    b,
    bL,
    lT,
    lL,
    lB,
    zFace,
    bL,
    bT,
    bezelPx.width,
    bezelPx.height,
  );
  addFrontRectPx(
    b,
    lR,
    lT,
    bR,
    lB,
    zFace,
    bL,
    bT,
    bezelPx.width,
    bezelPx.height,
  );

  addCavityWallsPx(
    b,
    lcdPx.left,
    lcdPx.top,
    lcdPx.width,
    lcdPx.height,
    zFace,
    zLcd,
    0.005,
  );

  return b.build();
}

function buildLcdPlaneMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, lcdPx, lcdDepthOffset } = DEVICE_DIMS;
  const zLcd = halfDepth - lcdDepthOffset;
  addFrontRectPx(
    b,
    lcdPx.left,
    lcdPx.top,
    lcdPx.left + lcdPx.width,
    lcdPx.top + lcdPx.height,
    zLcd,
    lcdPx.left,
    lcdPx.top,
    lcdPx.width,
    lcdPx.height,
  );
  return b.build();
}

function buildCoverGlassMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, bezelPx, glassZOffset } = DEVICE_DIMS;
  const zGlass = halfDepth - glassZOffset;
  const pad = 1.5;
  addFrontRectPx(
    b,
    bezelPx.left + pad,
    bezelPx.top + pad,
    bezelPx.left + bezelPx.width - pad,
    bezelPx.top + bezelPx.height - pad,
    zGlass,
    bezelPx.left,
    bezelPx.top,
    bezelPx.width,
    bezelPx.height,
  );
  return b.build();
}

function buildSwitchCollarMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, switchPx, switchWellDepth } = DEVICE_DIMS;
  addCavityWallsPx(
    b,
    switchPx.left,
    switchPx.top,
    switchPx.width,
    switchPx.height,
    halfDepth,
    halfDepth - switchWellDepth,
    0.006,
  );
  return b.build();
}

function buildSwitchWellFloorMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, switchPx, switchWellDepth } = DEVICE_DIMS;
  const zFloor = halfDepth - switchWellDepth;
  addFrontRectPx(
    b,
    switchPx.left,
    switchPx.top,
    switchPx.left + switchPx.width,
    switchPx.top + switchPx.height,
    zFloor,
    switchPx.left,
    switchPx.top,
    switchPx.width,
    switchPx.height,
  );
  return b.build();
}

function addChamferedBlock(
  b: MeshBuilder,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  bevel: number,
) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hw = (x1 - x0) / 2;
  const hh = (y1 - y0) / 2;
  const r = Math.min(bevel * 1.4, hw * 0.25, hh * 0.25);

  const stations: readonly [number, number][] = [
    [bevel, z1],
    [bevel * 0.3, z1 - bevel * 0.3],
    [0, z1 - bevel],
    [0, z0],
  ];

  const rings = stations.map(([inset, z]) => ({
    z,
    inset,
    pts: sampleRoundedRectPerimeter(
      hw - inset,
      hh - inset,
      Math.max(0.004, r - inset * 0.6),
      5,
    ),
  }));

  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s]!;
    const r1 = rings[s + 1]!;
    const dz = r1.z - r0.z;
    const dInset = r1.inset - r0.inset;
    const nRadRaw = -dz;
    const nZRaw = -dInset;
    const nLen = Math.hypot(nRadRaw, nZRaw) || 1;
    const nRad = nRadRaw / nLen;
    const nZ = nZRaw / nLen;

    for (let i = 0; i < r0.pts.length - 1; i++) {
      const a0 = r0.pts[i]!;
      const b0 = r0.pts[i + 1]!;
      const a1 = r1.pts[i]!;
      const b1 = r1.pts[i + 1]!;

      const i0 = b.addVertex(
        cx + a0.x,
        cy + a0.y,
        r0.z,
        a0.nx * nRad,
        a0.ny * nRad,
        nZ,
        a0.s,
        0.5,
      );
      const i1 = b.addVertex(
        cx + a1.x,
        cy + a1.y,
        r1.z,
        a1.nx * nRad,
        a1.ny * nRad,
        nZ,
        a1.s,
        1,
      );
      const i2 = b.addVertex(
        cx + b1.x,
        cy + b1.y,
        r1.z,
        b1.nx * nRad,
        b1.ny * nRad,
        nZ,
        b1.s,
        1,
      );
      const i3 = b.addVertex(
        cx + b0.x,
        cy + b0.y,
        r0.z,
        b0.nx * nRad,
        b0.ny * nRad,
        nZ,
        b0.s,
        0.5,
      );

      b.addTriangle(i0, i1, i2);
      b.addTriangle(i0, i2, i3);
    }
  }

  const frontRing = rings[0]!;
  const centerIdx = b.addVertex(cx, cy, z1, 0, 0, 1, 0.5, 0.5);
  const capIdxs = frontRing.pts.map((pt) =>
    b.addVertex(
      cx + pt.x,
      cy + pt.y,
      z1,
      0,
      0,
      1,
      0.5 + pt.x / (hw * 2),
      0.5 - pt.y / (hh * 2),
    ),
  );
  for (let i = 0; i < capIdxs.length - 1; i++) {
    b.addTriangle(centerIdx, capIdxs[i]!, capIdxs[i + 1]!);
  }
}

function addGripRib(
  b: MeshBuilder,
  cx: number,
  cy: number,
  zBase: number,
  radius: number,
  height: number,
  depth: number,
  radialSegs = 8,
) {
  const halfBody = Math.max(0.002, height / 2 - radius);
  const y0 = cy - halfBody;
  const y1 = cy + halfBody;

  const botIdxs: number[] = [];
  const topIdxs: number[] = [];
  for (let i = 0; i <= radialSegs; i++) {
    const t = i / radialSegs;
    const phi = -Math.PI / 2 + t * Math.PI;
    const sx = Math.sin(phi);
    const cz = Math.cos(phi);
    const px = cx + sx * radius;
    const pz = zBase + cz * depth;
    const nxRaw = sx / radius;
    const nzRaw = cz / depth;
    const nLen = Math.hypot(nxRaw, nzRaw) || 1;
    const nx = nxRaw / nLen;
    const nz = nzRaw / nLen;

    botIdxs.push(b.addVertex(px, y0, pz, nx, 0, nz, t, 1));
    topIdxs.push(b.addVertex(px, y1, pz, nx, 0, nz, t, 0));
  }
  for (let i = 0; i < radialSegs; i++) {
    b.addTriangle(botIdxs[i]!, botIdxs[i + 1]!, topIdxs[i + 1]!);
    b.addTriangle(botIdxs[i]!, topIdxs[i + 1]!, topIdxs[i]!);
  }

  const capRings = 4;
  for (const sign of [1, -1] as const) {
    const yOrigin = sign > 0 ? y1 : y0;
    const ringVertices: number[][] = [];
    for (let r = 0; r <= capRings; r++) {
      const elev = (r / capRings) * (Math.PI / 2);
      const cosE = Math.cos(elev);
      const sinE = Math.sin(elev);
      const row: number[] = [];
      for (let i = 0; i <= radialSegs; i++) {
        const t = i / radialSegs;
        const phi = -Math.PI / 2 + t * Math.PI;
        const sx = Math.sin(phi);
        const cz = Math.cos(phi);
        const px = cx + sx * radius * cosE;
        const py = yOrigin + sign * sinE * radius;
        const pz = zBase + cz * depth * cosE;
        const nxRaw = sx * cosE;
        const nyRaw = sign * sinE;
        const nzRaw = cz * cosE;
        const nLen = Math.hypot(nxRaw, nyRaw, nzRaw) || 1;
        row.push(
          b.addVertex(
            px,
            py,
            pz,
            nxRaw / nLen,
            nyRaw / nLen,
            nzRaw / nLen,
            t,
            0.5,
          ),
        );
      }
      ringVertices.push(row);
    }

    for (let r = 0; r < capRings; r++) {
      const curr = ringVertices[r]!;
      const next = ringVertices[r + 1]!;
      for (let i = 0; i < radialSegs; i++) {
        if (sign > 0) {
          b.addTriangle(curr[i]!, curr[i + 1]!, next[i + 1]!);
          b.addTriangle(curr[i]!, next[i + 1]!, next[i]!);
        } else {
          b.addTriangle(curr[i]!, next[i + 1]!, curr[i + 1]!);
          b.addTriangle(curr[i]!, next[i]!, next[i + 1]!);
        }
      }
    }
  }
}

function buildSwitchThumbMesh(): RawMeshData {
  const b = new MeshBuilder();
  const { halfDepth, switchPx, thumbPx, switchWellDepth, thumbProtrude } =
    DEVICE_DIMS;

  const leftPx = switchPx.left + thumbPx.inset;
  const topPx = switchPx.top + thumbPx.inset;
  const x0 = pxToWorldX(leftPx);
  const x1 = pxToWorldX(leftPx + thumbPx.width);
  const yTop = pxToWorldY(topPx);
  const yBot = pxToWorldY(topPx + thumbPx.height);

  const zBack = halfDepth - switchWellDepth + 0.008;
  const zFront = halfDepth + thumbProtrude;

  addChamferedBlock(b, x0, yBot, zBack, x1, yTop, zFront, 0.015);

  const ribCenterY = (yTop + yBot) / 2;
  const ribHeight = 58 * UNIT_SCALE;
  const ribRadius = 3.75 * UNIT_SCALE;
  const ribDepth = 0.014;
  for (let k = 0; k < 7; k++) {
    const ribCenterPx = leftPx + 20 + k * 12 + 3.75;
    addGripRib(
      b,
      pxToWorldX(ribCenterPx),
      ribCenterY,
      zFront - 0.001,
      ribRadius,
      ribHeight,
      ribDepth,
      8,
    );
  }

  return b.build();
}

function buildShadowPlaneMesh(): RawMeshData {
  const b = new MeshBuilder();
  const size = 2.6;
  const y = -1.24;
  b.addQuad(
    [-size, y, size],
    [size, y, size],
    [size, y, -size],
    [-size, y, -size],
    [0, 1, 0],
    [1, 0, 0, 1],
  );
  return b.build();
}

export interface FrostAlarmRawMeshes {
  faceplate: RawMeshData;
  chassisSides: RawMeshData;
  backplate: RawMeshData;
  backSpecPlate: RawMeshData;
  backRecessFloor: RawMeshData;
  backBatteryDoor: RawMeshData;
  backScrews: RawMeshData;
  bezelFrame: RawMeshData;
  lcdPlane: RawMeshData;
  coverGlass: RawMeshData;
  switchCollar: RawMeshData;
  switchWellFloor: RawMeshData;
  switchThumb: RawMeshData;
  shadowPlane: RawMeshData;
}

let cachedMeshes: FrostAlarmRawMeshes | null = null;

export function getFrostAlarmMeshes(): FrostAlarmRawMeshes {
  if (!cachedMeshes) {
    cachedMeshes = {
      faceplate: buildFaceplateMesh(),
      chassisSides: buildChassisSidesMesh(),
      backplate: buildBackplateMesh(),
      backSpecPlate: buildBackSpecPlateMesh(),
      backRecessFloor: buildBackRecessFloorMesh(),
      backBatteryDoor: buildBackBatteryDoorMesh(),
      backScrews: buildBackScrewsMesh(),
      bezelFrame: buildBezelFrameMesh(),
      lcdPlane: buildLcdPlaneMesh(),
      coverGlass: buildCoverGlassMesh(),
      switchCollar: buildSwitchCollarMesh(),
      switchWellFloor: buildSwitchWellFloorMesh(),
      switchThumb: buildSwitchThumbMesh(),
      shadowPlane: buildShadowPlaneMesh(),
    };
  }
  return cachedMeshes;
}

export const SWITCH_LOCAL_BOUNDS = (() => {
  const { halfDepth, switchPx, switchWellDepth, thumbProtrude } = DEVICE_DIMS;
  return {
    minX: pxToWorldX(switchPx.left - 8),
    maxX: pxToWorldX(switchPx.left + switchPx.width + 8),
    minY: pxToWorldY(switchPx.top + switchPx.height + 10),
    maxY: pxToWorldY(switchPx.top - 10),
    minZ: halfDepth - switchWellDepth - 0.01,
    maxZ: halfDepth + thumbProtrude + 0.03,
  } as const;
})();
