import { geometry, type Geometry, type Gpu } from "vgpu";

export const VGPU_BOOK_DIMENSIONS = {
  width: 1.55,
  height: 2.5,
  thickness: 0.34,
  boardThickness: 0.042,
  spineBulge: 0.048,
} as const;

interface RawMeshData {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

/**
 * Helper to accumulate interleaved vertices:
 * position (3f) | normal (3f) | uv (2f) | tangent (4f) = 12 floats per vertex.
 */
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
    tx: number,
    ty: number,
    tz: number,
    tw: number,
  ): number {
    const index = this.verts.length / 12;
    this.verts.push(px, py, pz, nx, ny, nz, u, v, tx, ty, tz, tw);
    return index;
  }

  addQuad(
    bl: readonly [number, number, number],
    br: readonly [number, number, number],
    tr: readonly [number, number, number],
    tl: readonly [number, number, number],
    n: readonly [number, number, number],
    t: readonly [number, number, number, number],
  ) {
    // WebGPU flipY=false: v=0 is top edge (tl, tr), v=1 is bottom edge (bl, br)
    const i0 = this.addVertex(
      bl[0],
      bl[1],
      bl[2],
      n[0],
      n[1],
      n[2],
      0,
      1,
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
      1,
      1,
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
      1,
      0,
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
      0,
      0,
      t[0],
      t[1],
      t[2],
      t[3],
    );
    this.idxs.push(i0, i1, i2, i0, i2, i3);
  }

  addTriangle(a: number, b: number, c: number) {
    this.idxs.push(a, b, c);
  }

  get vertexCount(): number {
    return this.verts.length / 12;
  }

  build(): RawMeshData {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint16Array(this.idxs),
    };
  }
}

function toVgpuGeometry(gpu: Gpu, raw: RawMeshData, label: string): Geometry {
  return geometry(gpu, {
    label,
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
          tangent: "float32x4",
        },
      },
    ],
    indices: raw.indices,
  });
}

function buildBoxEdges(
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  skipFaces: Partial<
    Record<"+x" | "-x" | "+y" | "-y" | "+z" | "-z", boolean>
  > = {},
): RawMeshData {
  const b = new MeshBuilder();
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;

  if (!skipFaces["+z"]) {
    b.addQuad(
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
      [0, 0, 1],
      [1, 0, 0, -1],
    );
  }
  if (!skipFaces["-z"]) {
    // Looking at -Z from -Z toward +Z: left is +X (spine), right is -X (fore-edge)
    b.addQuad(
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [0, 0, -1],
      [-1, 0, 0, -1],
    );
  }
  if (!skipFaces["+x"]) {
    b.addQuad(
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [1, 0, 0],
      [0, 0, -1, -1],
    );
  }
  if (!skipFaces["-x"]) {
    // Looking at -X fore-edge from -X toward +X: left is -Z (back), right is +Z (front)
    b.addQuad(
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
      [-1, 0, 0],
      [0, 0, 1, -1],
    );
  }
  if (!skipFaces["+y"]) {
    // Top face (+Y): u along +X, v along +Z (back to front)
    b.addQuad(
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x0, y1, z0],
      [0, 1, 0],
      [1, 0, 0, 1],
    );
  }
  if (!skipFaces["-y"]) {
    b.addQuad(
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
      [0, -1, 0],
      [1, 0, 0, -1],
    );
  }
  return b.build();
}

function buildCurvedSpineRaw(
  width: number,
  height: number,
  thickness: number,
  bulge: number,
  radialSegments = 24,
): { outer: RawMeshData; caps: RawMeshData } {
  const halfW = width / 2;
  const halfH = height / 2;
  const halfT = thickness / 2;

  const outer = new MeshBuilder();
  for (let i = 0; i <= radialSegments; i++) {
    const s = i / radialSegments;
    const phi = s * Math.PI;
    const x = halfW + bulge * Math.sin(phi);
    const z = halfT * Math.cos(phi);

    // Outward normal
    const nxRaw = halfT * Math.sin(phi);
    const nzRaw = bulge * Math.cos(phi);
    const nLen = Math.hypot(nxRaw, nzRaw) || 1;
    const nx = nxRaw / nLen;
    const nz = nzRaw / nLen;

    // Tangent along +u (from front +Z toward back -Z)
    const txRaw = bulge * Math.cos(phi);
    const tzRaw = -halfT * Math.sin(phi);
    const tLen = Math.hypot(txRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;

    // Bottom (v=1) and Top (v=0) for flipY=false upright text
    outer.addVertex(x, -halfH, z, nx, 0, nz, s, 1, tx, 0, tz, -1);
    outer.addVertex(x, halfH, z, nx, 0, nz, s, 0, tx, 0, tz, -1);
  }
  for (let i = 0; i < radialSegments; i++) {
    const a = i * 2;
    const c = a + 1;
    const b = a + 2;
    const d = a + 3;
    outer.addTriangle(a, b, d);
    outer.addTriangle(a, d, c);
  }

  // Closed top & bottom spine caps
  const caps = new MeshBuilder();
  const topCenter = caps.addVertex(
    halfW - 0.015,
    halfH,
    0,
    0,
    1,
    0,
    0.5,
    0.5,
    1,
    0,
    0,
    1,
  );
  for (let i = 0; i <= radialSegments; i++) {
    const phi = (i / radialSegments) * Math.PI;
    caps.addVertex(
      halfW + bulge * Math.sin(phi),
      halfH,
      halfT * Math.cos(phi),
      0,
      1,
      0,
      0.5,
      0.5,
      1,
      0,
      0,
      1,
    );
  }
  for (let i = 0; i < radialSegments; i++) {
    caps.addTriangle(topCenter, topCenter + 1 + i, topCenter + 2 + i);
  }

  const botCenter = caps.addVertex(
    halfW - 0.015,
    -halfH,
    0,
    0,
    -1,
    0,
    0.5,
    0.5,
    1,
    0,
    0,
    -1,
  );
  for (let i = 0; i <= radialSegments; i++) {
    const phi = (i / radialSegments) * Math.PI;
    caps.addVertex(
      halfW + bulge * Math.sin(phi),
      -halfH,
      halfT * Math.cos(phi),
      0,
      -1,
      0,
      0.5,
      0.5,
      1,
      0,
      0,
      -1,
    );
  }
  for (let i = 0; i < radialSegments; i++) {
    caps.addTriangle(botCenter, botCenter + 2 + i, botCenter + 1 + i);
  }

  return { outer: outer.build(), caps: caps.build() };
}

function buildHeadbandsRaw(
  width: number,
  pageH: number,
  pageT: number,
): RawMeshData {
  const b = new MeshBuilder();
  const radius = 0.022;
  const halfLen = (pageT * 0.96) / 2;
  const cx = width / 2 - 0.015;
  const segs = 12;

  for (const sign of [1, -1] as const) {
    const cy = sign * (pageH / 2 + 0.004);
    const base = b.vertexCount;
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const a = -Math.PI / 2 + s * Math.PI;
      const dx = Math.cos(a) * radius;
      const dy = Math.sin(a) * radius;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      b.addVertex(cx + dx, cy + dy, -halfLen, nx, ny, 0, 0, s, 0, 0, 1, 1);
      b.addVertex(cx + dx, cy + dy, halfLen, nx, ny, 0, 1, s, 0, 0, 1, 1);
    }
    for (let i = 0; i < segs; i++) {
      const p0 = base + i * 2;
      const p1 = p0 + 1;
      const p2 = p0 + 2;
      const p3 = p0 + 3;
      // CCW viewed from +X
      b.addTriangle(p1, p0, p2);
      b.addTriangle(p1, p2, p3);
    }
  }

  return b.build();
}

export interface VgpuBookGeometries {
  frontOuter: Geometry;
  frontInner: Geometry;
  frontEdges: Geometry;
  backOuter: Geometry;
  backInner: Geometry;
  backEdges: Geometry;
  spineOuter: Geometry;
  spineCaps: Geometry;
  pageFore: Geometry;
  pageTopBottom: Geometry;
  pageFirst: Geometry;
  pageRest: Geometry;
  headbands: Geometry;
  shadow: Geometry;
  destroy: () => void;
}

export function createVgpuBookGeometries(gpu: Gpu): VgpuBookGeometries {
  const { width, height, thickness, boardThickness, spineBulge } =
    VGPU_BOOK_DIMENSIONS;

  // Front cover meshes are built in frontCoverPivot local space (hinge at x=0, cover extends to x=-width)
  const frontOuter = toVgpuGeometry(
    gpu,
    buildBoxEdges(-width / 2, 0, 0, width, height, boardThickness, {
      "-z": true,
      "+x": true,
      "-x": true,
      "+y": true,
      "-y": true,
    }),
    "front-outer",
  );
  const frontInner = toVgpuGeometry(
    gpu,
    buildBoxEdges(-width / 2, 0, 0, width, height, boardThickness, {
      "+z": true,
      "+x": true,
      "-x": true,
      "+y": true,
      "-y": true,
    }),
    "front-inner",
  );
  const frontEdges = toVgpuGeometry(
    gpu,
    buildBoxEdges(-width / 2, 0, 0, width, height, boardThickness, {
      "+z": true,
      "-z": true,
    }),
    "front-edges",
  );

  // Back cover meshes live in bookGroup local space at z = -thickness/2 + boardThickness/2
  const backZ = -thickness / 2 + boardThickness / 2;
  const backOuter = toVgpuGeometry(
    gpu,
    buildBoxEdges(0, 0, backZ, width, height, boardThickness, {
      "+z": true,
      "+x": true,
      "-x": true,
      "+y": true,
      "-y": true,
    }),
    "back-outer",
  );
  const backInner = toVgpuGeometry(
    gpu,
    buildBoxEdges(0, 0, backZ, width, height, boardThickness, {
      "-z": true,
      "+x": true,
      "-x": true,
      "+y": true,
      "-y": true,
    }),
    "back-inner",
  );
  const backEdges = toVgpuGeometry(
    gpu,
    buildBoxEdges(0, 0, backZ, width, height, boardThickness, {
      "+z": true,
      "-z": true,
    }),
    "back-edges",
  );

  // Curved spine (+X)
  const spineRaw = buildCurvedSpineRaw(
    width,
    height,
    thickness,
    spineBulge,
    24,
  );
  const spineOuter = toVgpuGeometry(gpu, spineRaw.outer, "spine-outer");
  const spineCaps = toVgpuGeometry(gpu, spineRaw.caps, "spine-caps");

  // Recessed cream page block
  const pageW = width - 0.072;
  const pageH = height - 0.092;
  const pageT = thickness - boardThickness * 2 + 0.008;
  const pageX = 0.026;

  const pageFore = toVgpuGeometry(
    gpu,
    buildBoxEdges(pageX, 0, 0, pageW, pageH, pageT, {
      "+x": true,
      "+y": true,
      "-y": true,
      "+z": true,
      "-z": true,
    }),
    "page-fore",
  );
  const pageTopBottom = toVgpuGeometry(
    gpu,
    buildBoxEdges(pageX, 0, 0, pageW, pageH, pageT, {
      "+x": true,
      "-x": true,
      "+z": true,
      "-z": true,
    }),
    "page-top-bottom",
  );
  const pageFirst = toVgpuGeometry(
    gpu,
    buildBoxEdges(pageX, 0, 0, pageW, pageH, pageT, {
      "+x": true,
      "-x": true,
      "+y": true,
      "-y": true,
      "-z": true,
    }),
    "page-first",
  );
  const pageRest = toVgpuGeometry(
    gpu,
    buildBoxEdges(pageX, 0, 0, pageW, pageH, pageT, {
      "-x": true,
      "+y": true,
      "-y": true,
      "+z": true,
    }),
    "page-rest",
  );

  // Woven headband & tailband
  const headbands = toVgpuGeometry(
    gpu,
    buildHeadbandsRaw(width, pageH, pageT),
    "headbands",
  );

  // Grounded contact shadow quad (lying in XZ plane at y=0, positioned via shadow uniform model)
  const sw = 2.35 / 2;
  const sd = 1.25 / 2;
  const shadow = geometry(gpu, {
    label: "contact-shadow",
    buffers: [
      {
        data: new Float32Array([
          -sw,
          0,
          sd,
          0,
          1,
          sw,
          0,
          sd,
          1,
          1,
          sw,
          0,
          -sd,
          1,
          0,
          -sw,
          0,
          -sd,
          0,
          0,
        ]),
        attributes: {
          position: "float32x3",
          uv: "float32x2",
        },
      },
    ],
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  });

  const all: Geometry[] = [
    frontOuter,
    frontInner,
    frontEdges,
    backOuter,
    backInner,
    backEdges,
    spineOuter,
    spineCaps,
    pageFore,
    pageTopBottom,
    pageFirst,
    pageRest,
    headbands,
    shadow,
  ];

  return {
    frontOuter,
    frontInner,
    frontEdges,
    backOuter,
    backInner,
    backEdges,
    spineOuter,
    spineCaps,
    pageFore,
    pageTopBottom,
    pageFirst,
    pageRest,
    headbands,
    shadow,
    destroy: () => {
      for (const g of all) g.destroy();
    },
  };
}
