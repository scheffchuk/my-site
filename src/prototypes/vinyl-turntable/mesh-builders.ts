export interface GpuMesh {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
}

export interface GpuProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

export function mat4Identity(): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[row]! * b[col * 4]! +
        a[4 + row]! * b[col * 4 + 1]! +
        a[8 + row]! * b[col * 4 + 2]! +
        a[12 + row]! * b[col * 4 + 3]!;
    }
  }
  return out;
}

export function mat4Chain(...mats: Float32Array[]): Float32Array {
  return mats.reduce(mat4Multiply);
}

export function mat4Translate(x: number, y: number, z: number): Float32Array {
  const m = mat4Identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

export function mat4RotateZ(rad: number): Float32Array {
  const m = mat4Identity();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}

export function mat4RotateY(rad: number): Float32Array {
  const m = mat4Identity();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

export function mat4Perspective(
  fovyRad: number,
  aspect: number,
  near: number,
  far: number,
): Float32Array {
  const f = 1 / Math.tan(fovyRad / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function mat4Ortho(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): Float32Array {
  const m = new Float32Array(16);
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = -2 / (far - near);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = -(far + near) / (far - near);
  m[15] = 1;
  return m;
}

type Vec3 = [number, number, number];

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

export interface CameraBasis {
  matrix: Float32Array;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
}

export function mat4LookAt(
  eye: Vec3,
  target: Vec3,
  upHint: Vec3 = [0, 0, 1],
): CameraBasis {
  const forward = vecNormalize(vecSub(target, eye));
  const right = vecNormalize(vecCross(forward, upHint));
  const up = vecCross(right, forward);
  const matrix = new Float32Array([
    right[0],
    up[0],
    -forward[0],
    0,
    right[1],
    up[1],
    -forward[1],
    0,
    right[2],
    up[2],
    -forward[2],
    0,
    -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]),
    -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]),
    forward[0] * eye[0] + forward[1] * eye[1] + forward[2] * eye[2],
    1,
  ]);
  return { matrix, right, up, forward };
}

function pushTri(
  out: number[],
  a: readonly number[],
  b: readonly number[],
  c: readonly number[],
): void {
  out.push(...a, ...b, ...c);
}

export function buildCylinder(
  rBottom: number,
  rTop: number,
  zBottom: number,
  zTop: number,
  segments = 64,
  capped = true,
): Float32Array {
  const verts: number[] = [];
  const slope = (rBottom - rTop) / (zTop - zBottom);
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const n0 = vecNormalize([c0, s0, slope]);
    const n1 = vecNormalize([c1, s1, slope]);
    const pA = [rBottom * c0, rBottom * s0, zBottom, ...n0];
    const pB = [rBottom * c1, rBottom * s1, zBottom, ...n1];
    const pC = [rTop * c1, rTop * s1, zTop, ...n1];
    const pD = [rTop * c0, rTop * s0, zTop, ...n0];
    pushTri(verts, pA, pB, pC);
    pushTri(verts, pA, pC, pD);
    if (capped) {
      pushTri(
        verts,
        [0, 0, zTop, 0, 0, 1],
        [rTop * c0, rTop * s0, zTop, 0, 0, 1],
        [rTop * c1, rTop * s1, zTop, 0, 0, 1],
      );
      pushTri(
        verts,
        [0, 0, zBottom, 0, 0, -1],
        [rBottom * c1, rBottom * s1, zBottom, 0, 0, -1],
        [rBottom * c0, rBottom * s0, zBottom, 0, 0, -1],
      );
    }
  }
  return new Float32Array(verts);
}

export function reorientZtoX(data: Float32Array): Float32Array {
  for (let i = 0; i < data.length; i += 3) {
    const x = data[i]!;
    const y = data[i + 1]!;
    const z = data[i + 2]!;
    data[i] = z;
    data[i + 1] = x;
    data[i + 2] = y;
  }
  return data;
}

export function buildCylinderX(
  radius: number,
  x0: number,
  x1: number,
  segments = 24,
): Float32Array {
  return reorientZtoX(buildCylinder(radius, radius, x0, x1, segments, true));
}

export function buildBox(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): Float32Array {
  const verts: number[] = [];
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3) => {
    pushTri(verts, [...a, ...n], [...b, ...n], [...c, ...n]);
    pushTri(verts, [...a, ...n], [...c, ...n], [...d, ...n]);
  };
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [0, 0, -1]);
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [0, 1, 0]);
  quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
  quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [-1, 0, 0]);
  return new Float32Array(verts);
}

export function buildPolarAnnulus(
  rInner: number,
  rOuter: number,
  radialSteps = 56,
  angularSteps = 192,
): Float32Array {
  const verts: number[] = [];
  const pt = (ir: number, ia: number) => {
    const r = rInner + ((rOuter - rInner) * ir) / radialSteps;
    const a = (ia / angularSteps) * Math.PI * 2;
    return [r * Math.cos(a), r * Math.sin(a), 0, 0, 0, 1];
  };
  for (let ir = 0; ir < radialSteps; ir++) {
    for (let ia = 0; ia < angularSteps; ia++) {
      pushTri(verts, pt(ir, ia), pt(ir + 1, ia), pt(ir + 1, ia + 1));
      pushTri(verts, pt(ir, ia), pt(ir + 1, ia + 1), pt(ir, ia + 1));
    }
  }
  return new Float32Array(verts);
}

export function buildLatheProfile(
  profile: readonly [number, number][],
  segments = 72,
): Float32Array {
  const verts: number[] = [];
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, z0] = profile[k]!;
    const [r1, z1] = profile[k + 1]!;
    const segLen = Math.hypot(r1 - r0, z1 - z0) || 1;
    const nr = (z1 - z0) / segLen;
    const nz = -(r1 - r0) / segLen;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const pA = [r0 * c0, r0 * s0, z0, nr * c0, nr * s0, nz];
      const pB = [r0 * c1, r0 * s1, z0, nr * c1, nr * s1, nz];
      const pC = [r1 * c1, r1 * s1, z1, nr * c1, nr * s1, nz];
      const pD = [r1 * c0, r1 * s0, z1, nr * c0, nr * s0, nz];
      pushTri(verts, pA, pB, pC);
      pushTri(verts, pA, pC, pD);
    }
  }
  return new Float32Array(verts);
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
): Float32Array {
  const verts: number[] = [];
  const rings: number[][][] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const a = path[Math.max(0, i - 1)]!;
    const b = path[Math.min(path.length - 1, i + 1)]!;
    const tangent = vecNormalize(vecSub(b, a));
    const normal = vecNormalize(vecCross([0, 0, 1], tangent));
    const binormal = vecCross(tangent, normal);
    const ring: number[][] = [];
    for (let j = 0; j <= radialSegments; j++) {
      const ang = (j / radialSegments) * Math.PI * 2;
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
      ]);
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < radialSegments; j++) {
      pushTri(verts, rings[i]![j]!, rings[i + 1]![j]!, rings[i + 1]![j + 1]!);
      pushTri(verts, rings[i]![j]!, rings[i + 1]![j + 1]!, rings[i]![j + 1]!);
    }
  }
  return new Float32Array(verts);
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
): Float32Array {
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
  const verts: number[] = [];
  const zChamfer = z1 - chamfer;
  const k = Math.SQRT1_2;
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!;
    const b = outline[(i + 1) % outline.length]!;
    const ai = [a[0] - a[2] * chamfer, a[1] - a[3] * chamfer];
    const bi = [b[0] - b[2] * chamfer, b[1] - b[3] * chamfer];
    pushTri(
      verts,
      [a[0], a[1], z0, a[2], a[3], 0],
      [b[0], b[1], z0, b[2], b[3], 0],
      [b[0], b[1], zChamfer, b[2], b[3], 0],
    );
    pushTri(
      verts,
      [a[0], a[1], z0, a[2], a[3], 0],
      [b[0], b[1], zChamfer, b[2], b[3], 0],
      [a[0], a[1], zChamfer, a[2], a[3], 0],
    );
    pushTri(
      verts,
      [a[0], a[1], zChamfer, a[2] * k, a[3] * k, k],
      [b[0], b[1], zChamfer, b[2] * k, b[3] * k, k],
      [bi[0]!, bi[1]!, z1, b[2] * k, b[3] * k, k],
    );
    pushTri(
      verts,
      [a[0], a[1], zChamfer, a[2] * k, a[3] * k, k],
      [bi[0]!, bi[1]!, z1, b[2] * k, b[3] * k, k],
      [ai[0]!, ai[1]!, z1, a[2] * k, a[3] * k, k],
    );
    pushTri(
      verts,
      [midX, midY, z1, 0, 0, 1],
      [ai[0]!, ai[1]!, z1, 0, 0, 1],
      [bi[0]!, bi[1]!, z1, 0, 0, 1],
    );
  }
  return new Float32Array(verts);
}

export type MergeEntry = Float32Array | [Float32Array, Vec3];

export function mergeMeshParts(...parts: MergeEntry[]): Float32Array {
  const normalized: [Float32Array, Vec3][] = parts.map((entry) =>
    Array.isArray(entry) ? entry : [entry, [0, 0, 0]],
  );
  const totalLen = normalized.reduce((sum, [data]) => sum + data.length, 0);
  const out = new Float32Array(totalLen);
  let offset = 0;
  for (const [data, shift] of normalized) {
    for (let i = 0; i < data.length; i += 6) {
      out[offset++] = data[i]! + shift[0];
      out[offset++] = data[i + 1]! + shift[1];
      out[offset++] = data[i + 2]! + shift[2];
      out[offset++] = data[i + 3]!;
      out[offset++] = data[i + 4]!;
      out[offset++] = data[i + 5]!;
    }
  }
  return out;
}

export function uploadMesh(
  gl: WebGL2RenderingContext,
  data: Float32Array,
): GpuMesh {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  if (!vao || !buffer) {
    throw new Error("Could not allocate WebGL2 vertex array or buffer");
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  return { vao, buffer, count: data.length / 6 };
}

export function compileProgram(
  gl: WebGL2RenderingContext,
  vertexSrc: string,
  fragmentSrc: string,
): GpuProgram {
  const program = gl.createProgram();
  if (!program) throw new Error("Could not create WebGL2 program");
  const shaders: WebGLShader[] = [];
  for (const [stage, src] of [
    [gl.VERTEX_SHADER, vertexSrc],
    [gl.FRAGMENT_SHADER, fragmentSrc],
  ] as const) {
    const shader = gl.createShader(stage);
    if (!shader) throw new Error("Could not create WebGL2 shader");
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || "Shader compile error";
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      throw new Error(log);
    }
    gl.attachShader(program, shader);
    shaders.push(shader);
  }
  gl.bindAttribLocation(program, 0, "aPosition");
  gl.bindAttribLocation(program, 1, "aNormal");
  gl.linkProgram(program);
  for (const shader of shaders) {
    gl.detachShader(program, shader);
    gl.deleteShader(shader);
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || "Program link error";
    gl.deleteProgram(program);
    throw new Error(log);
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) {
      const cleanName = info.name.replace(/\[0\]$/, "");
      uniforms[cleanName] = gl.getUniformLocation(program, cleanName);
    }
  }
  return { program, uniforms };
}
