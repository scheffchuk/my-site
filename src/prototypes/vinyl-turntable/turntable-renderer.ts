import {
  DECK_FINISH_PALETTES,
  DISC_RADIUS,
  GROOVE_HALF_WIDTH,
  HEADSHELL_OFFSET,
  LEADIN_RADIUS,
  LOCK_GROOVE_RADIUS,
  PIVOT_X,
  PIVOT_Y,
  TAU,
  TONEARM_LENGTH,
} from "./data";
import {
  ARM_REST_ANGLE,
  grooveAngleForRadius,
  stylusWorldXY,
} from "./dsp-math";
import { renderLabelCanvas } from "./label-canvas";
import {
  buildBox,
  buildChamferedBox,
  buildCylinder,
  buildCylinderX,
  buildLatheProfile,
  buildPolarAnnulus,
  buildSweptTube,
  compileProgram,
  mat4Chain,
  mat4Identity,
  mat4LookAt,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
  mat4RotateY,
  mat4RotateZ,
  mat4Translate,
  mergeMeshParts,
  reorientZtoX,
  sampleCubicBezier,
  uploadMesh,
  type CameraBasis,
  type GpuMesh,
  type GpuProgram,
} from "./mesh-builders";
import {
  DECK_FRAGMENT_SHADER,
  DECK_VERTEX_SHADER,
  DISC_FRAGMENT_SHADER,
  DISC_VERTEX_SHADER,
  KEY_LIGHT_DIR,
  SHADOW_FRAGMENT_SHADER,
} from "./shaders";
import type { CutRecord, ModulationMap, RenderFrameState } from "./types";

const PIVOT_HEIGHT = 0.03;
const DECK_TOP_Z = -0.022;
const TABLE_Z = -0.08;
const CAMERA_FOV = (30 * Math.PI) / 180;
const SHADOW_SIZE = 2048;

const COS_BETA = Math.cos(HEADSHELL_OFFSET);
const SIN_BETA = Math.sin(HEADSHELL_OFFSET);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const ARM_END: [number, number, number] = [
  TONEARM_LENGTH - 0.04 * COS_BETA,
  0.04 * SIN_BETA,
  -0.0125,
];
const ARM_PATH = sampleCubicBezier(
  [0, 0, 0],
  [0.075 * Math.cos(0.28), 0.075 * Math.sin(0.28), -0.003],
  [ARM_END[0] - 0.075 * COS_BETA, ARM_END[1] + 0.075 * SIN_BETA, -0.0085],
  ARM_END,
  32,
);
const ARM_REST_PT = ARM_PATH[20]!;

const STROBE_POS: [number, number] = [-0.158, -0.16];
const STROBE_LAMP_POS: [number, number, number] = [
  STROBE_POS[0] + 0.7026 * 0.024,
  STROBE_POS[1] + 0.7115 * 0.024,
  -0.013,
];

const CHROME_ALBEDO: [number, number, number] = [0.62, 0.63, 0.66];
const RUBBER_BLACK: [number, number, number] = [0.012, 0.012, 0.013];
const AMBER_LED: [number, number, number] = [1.0, 0.55, 0.12];
const GREEN_LED: [number, number, number] = [0.2, 1.0, 0.35];
const ZERO_VEC3: [number, number, number] = [0, 0, 0];

interface DiscGpuMeta {
  rMin: number;
  rMax: number;
  rows: number;
  revEnd: number;
  warp: Float32Array;
  scratches: Float32Array;
  scratchCount: number;
  dust: number;
  ecc: [number, number];
}

interface ActiveCamera extends CameraBasis {
  eye: [number, number, number];
  aspect: number;
  viewProj: Float32Array;
}

interface DrawEntry {
  mesh: GpuMesh;
  model: Float32Array;
  albedo: [number, number, number];
  roughness: number;
  metallic: number;
  mode: number;
  emissive: [number, number, number];
}

export class TurntableRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private readonly deckProg: GpuProgram;
  private readonly discProg: GpuProgram;
  private readonly shadowProg: GpuProgram;
  private readonly meshes: Record<string, GpuMesh>;
  private readonly textures: {
    lut: WebGLTexture;
    mod: WebGLTexture;
    label: WebGLTexture;
    shadow: WebGLTexture;
  };
  private readonly shadowFbo: WebGLFramebuffer;
  private readonly lightViewProj: Float32Array;
  private discMeta: DiscGpuMeta | null = null;
  private activeCam: ActiveCamera | null = null;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) {
      throw new Error("WebGL2 context unavailable");
    }
    this.gl = gl;
    this.canvas = canvas;

    this.deckProg = compileProgram(
      gl,
      DECK_VERTEX_SHADER,
      DECK_FRAGMENT_SHADER,
    );
    this.discProg = compileProgram(
      gl,
      DISC_VERTEX_SHADER,
      DISC_FRAGMENT_SHADER,
    );
    this.shadowProg = compileProgram(
      gl,
      DECK_VERTEX_SHADER,
      SHADOW_FRAGMENT_SHADER,
    );

    const mesh = (d: Float32Array) => uploadMesh(gl, d);
    const offset = (
      d: Float32Array,
      x: number,
      y: number,
      z = 0,
    ): [Float32Array, [number, number, number]] => [d, [x, y, z]];

    const foot = buildLatheProfile(
      [
        [0, TABLE_Z],
        [0.026, TABLE_Z],
        [0.028, TABLE_Z + 0.002],
        [0.028, -0.066],
        [0.024, -0.062],
        [0, -0.062],
      ],
      32,
    );
    const ledCap = buildLatheProfile(
      [
        [0.0016, 0],
        [0.0016, 0.0006],
        [0, 0.0006],
      ],
      12,
    );

    const restX =
      PIVOT_X +
      ARM_REST_PT[0] * Math.cos(ARM_REST_ANGLE) -
      ARM_REST_PT[1] * Math.sin(ARM_REST_ANGLE);
    const restY =
      PIVOT_Y +
      ARM_REST_PT[0] * Math.sin(ARM_REST_ANGLE) +
      ARM_REST_PT[1] * Math.cos(ARM_REST_ANGLE);
    const restZ =
      PIVOT_HEIGHT +
      ARM_REST_PT[2] +
      (0.005 * ARM_REST_PT[0]) / TONEARM_LENGTH -
      0.0042;

    this.meshes = {
      floor: mesh(buildBox(-60, -60, TABLE_Z - 0.02, 60, 60, TABLE_Z)),
      feet: mesh(
        mergeMeshParts(
          offset(foot, -0.15, -0.155),
          offset(foot, 0.235, -0.155),
          offset(foot, -0.15, 0.155),
          offset(foot, 0.235, 0.155),
        ),
      ),
      body: mesh(
        buildChamferedBox(
          -0.185,
          -0.19,
          0.27,
          0.19,
          -0.062,
          -0.03,
          0.014,
          0.002,
        ),
      ),
      plate: mesh(
        buildChamferedBox(
          -0.183,
          -0.188,
          0.268,
          0.188,
          -0.03,
          DECK_TOP_Z,
          0.012,
          0.0018,
        ),
      ),
      platter: mesh(
        buildLatheProfile(
          [
            [0, -0.0215],
            [0.164, -0.0215],
            [0.1645, -0.0205],
            [0.1645, -0.0072],
            [0.1625, -0.0045],
            [0.1535, -0.0036],
            [0.1535, -0.0025],
            [0, -0.0025],
          ],
          160,
        ),
      ),
      mat: mesh(
        buildLatheProfile(
          [
            [0.1495, -0.0025],
            [0.1495, -0.0013],
            [0, -0.0013],
          ],
          96,
        ),
      ),
      spindle: mesh(
        buildLatheProfile(
          [
            [0.0036, -0.003],
            [0.0036, 0.009],
            [0.003, 0.0108],
            [0.0015, 0.0115],
            [0, 0.0115],
          ],
          24,
        ),
      ),
      edge: mesh(
        buildCylinder(DISC_RADIUS, DISC_RADIUS, -0.0013, 0, 128, false),
      ),
      disc: mesh(buildPolarAnnulus(0.0036, DISC_RADIUS, 56, 192)),
      strobe: mesh(
        mergeMeshParts(
          offset(
            buildLatheProfile(
              [
                [0.019, DECK_TOP_Z],
                [0.019, -0.006],
                [0.0175, -0.0045],
                [0, -0.0045],
              ],
              32,
            ),
            STROBE_POS[0],
            STROBE_POS[1],
          ),
        ),
      ),
      lens: mesh(buildBox(-0.0015, -0.006, -0.018, 0.0015, 0.006, -0.008)),
      buttons: mesh(
        mergeMeshParts(
          buildChamferedBox(
            -0.139,
            -0.184,
            -0.097,
            -0.158,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.004,
            0.003,
            0.0008,
          ),
          buildChamferedBox(
            -0.088,
            -0.186,
            -0.066,
            -0.174,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.003,
            0.002,
            0.0006,
          ),
          buildChamferedBox(
            -0.06,
            -0.186,
            -0.038,
            -0.174,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.003,
            0.002,
            0.0006,
          ),
          buildChamferedBox(
            0.2335,
            -0.118,
            0.2545,
            -0.102,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.009,
            0.002,
            0.001,
          ),
          buildChamferedBox(
            -0.125,
            0.172,
            -0.085,
            0.1885,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.011,
            0.002,
            0.001,
          ),
          buildChamferedBox(
            0.13,
            0.172,
            0.17,
            0.1885,
            DECK_TOP_Z,
            DECK_TOP_Z + 0.011,
            0.002,
            0.001,
          ),
        ),
      ),
      slot: mesh(
        buildChamferedBox(
          0.2385,
          -0.17,
          0.2495,
          -0.05,
          DECK_TOP_Z,
          DECK_TOP_Z + 0.0005,
          0.002,
          0.0002,
        ),
      ),
      ledStart: mesh(
        mergeMeshParts(offset(ledCap, -0.132, -0.1635, DECK_TOP_Z + 0.004)),
      ),
      led33: mesh(
        mergeMeshParts(offset(ledCap, -0.084, -0.18, DECK_TOP_Z + 0.003)),
      ),
      led45: mesh(
        mergeMeshParts(offset(ledCap, -0.056, -0.18, DECK_TOP_Z + 0.003)),
      ),
      ledPitch: mesh(mergeMeshParts(offset(ledCap, 0.229, -0.11, DECK_TOP_Z))),
      tower: mesh(
        mergeMeshParts(
          offset(
            buildLatheProfile(
              [
                [0.034, DECK_TOP_Z],
                [0.034, -0.0195],
                [0.031, -0.018],
                [0.021, -0.018],
                [0.021, 0.008],
                [0.0185, 0.01],
                [0.0185, 0.045],
                [0.017, 0.0465],
                [0, 0.0465],
              ],
              48,
            ),
            PIVOT_X,
            PIVOT_Y,
          ),
          offset(
            buildLatheProfile(
              [
                [0.0095, DECK_TOP_Z],
                [0.0095, -0.012],
                [0.0085, -0.011],
                [0, -0.011],
              ],
              24,
            ),
            PIVOT_X + 0.047,
            PIVOT_Y + 0.012,
          ),
          offset(
            buildLatheProfile(
              [
                [0.006, DECK_TOP_Z],
                [0.006, -0.015],
                [0, -0.015],
              ],
              20,
            ),
            PIVOT_X + 0.042,
            PIVOT_Y - 0.046,
          ),
          offset(
            buildLatheProfile(
              [
                [0.0035, DECK_TOP_Z],
                [0.0035, restZ - 0.003],
                [0.007, restZ - 0.003],
                [0.007, restZ],
                [0, restZ],
              ],
              20,
            ),
            restX,
            restY,
          ),
        ),
      ),
      towerCap: mesh(
        mergeMeshParts(
          offset(
            buildLatheProfile(
              [
                [0.012, 0.0466],
                [0.012, 0.0476],
                [0, 0.0476],
              ],
              32,
            ),
            PIVOT_X,
            PIVOT_Y,
          ),
          buildSweptTube(
            [
              [PIVOT_X + 0.042, PIVOT_Y - 0.046, -0.016],
              [PIVOT_X + 0.056, PIVOT_Y - 0.058, -0.004],
            ],
            0.0017,
            10,
          ),
        ),
      ),
      tube: mesh(
        mergeMeshParts(
          buildSweptTube(ARM_PATH, 0.0042, 20),
          buildCylinderX(0.005, -0.054, 0.002),
        ),
      ),
      weight: mesh(
        reorientZtoX(
          buildLatheProfile(
            [
              [0, -0.094],
              [0.016, -0.094],
              [0.0172, -0.0925],
              [0.0172, -0.062],
              [0.016, -0.0605],
              [0, -0.0605],
            ],
            40,
          ),
        ),
      ),
      dial: mesh(
        reorientZtoX(
          buildLatheProfile(
            [
              [0.0135, -0.0605],
              [0.0135, -0.054],
              [0.0125, -0.053],
              [0, -0.053],
            ],
            40,
          ),
        ),
      ),
      collar: mesh(
        mergeMeshParts(
          offset(
            reorientZtoX(
              buildLatheProfile(
                [
                  [0.0042, -0.047],
                  [0.006, -0.047],
                  [0.006, -0.036],
                  [0.0042, -0.036],
                ],
                24,
              ),
            ),
            0,
            0,
            -0.0125,
          ),
          offset(
            buildCylinder(0.0014, 0.0014, -0.0122, -0.0116, 10),
            -0.012,
            0.0045,
          ),
          offset(
            buildCylinder(0.0014, 0.0014, -0.0122, -0.0116, 10),
            -0.012,
            -0.0045,
          ),
          buildSweptTube(
            [
              [-0.0045, 0, -0.027],
              [0, 0, -0.0297],
            ],
            0.00035,
            8,
          ),
          buildCylinder(0.00004, 0.0004, -0.03, -0.0296, 8),
        ),
      ),
      shell: mesh(
        mergeMeshParts(
          buildChamferedBox(
            -0.037,
            -0.0095,
            0.012,
            0.0095,
            -0.0142,
            -0.0122,
            0.003,
            0.0005,
          ),
          buildSweptTube(
            [
              [-0.002, 0.009, -0.0132],
              [0.0, 0.022, -0.013],
              [0.002, 0.032, -0.0108],
              [0.003, 0.036, -0.006],
            ],
            0.0013,
            10,
          ),
          buildBox(-0.0225, -0.0068, -0.0246, 0.0035, 0.0068, -0.0142),
        ),
      ),
      holder: mesh(buildBox(-0.0075, -0.0052, -0.0272, 0.005, 0.0052, -0.0246)),
    };

    const lut = gl.createTexture();
    const mod = gl.createTexture();
    const label = gl.createTexture();
    const shadow = gl.createTexture();
    const shadowFbo = gl.createFramebuffer();
    if (!lut || !mod || !label || !shadow || !shadowFbo) {
      throw new Error("Could not allocate WebGL2 textures or FBO");
    }
    this.textures = { lut, mod, label, shadow };
    this.shadowFbo = shadowFbo;

    gl.bindTexture(gl.TEXTURE_2D, shadow);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      SHADOW_SIZE,
      SHADOW_SIZE,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_COMPARE_MODE,
      gl.COMPARE_REF_TO_TEXTURE,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      shadow,
      0,
    );
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const target: [number, number, number] = [0.04, 0, -0.02];
    const lightEye: [number, number, number] = [
      target[0] + KEY_LIGHT_DIR[0],
      target[1] + KEY_LIGHT_DIR[1],
      target[2] + KEY_LIGHT_DIR[2],
    ];
    this.lightViewProj = mat4Multiply(
      mat4Ortho(-0.46, 0.46, -0.46, 0.46, 0.3, 1.7),
      mat4LookAt(lightEye, target).matrix,
    );

    this.updateLabel([""]);
    gl.enable(gl.DEPTH_TEST);
  }

  updateLabel(titles: readonly string[], catalogNo = "SH-001"): void {
    if (this.disposed) return;
    const gl = this.gl;
    const canvas = renderLabelCanvas(titles, catalogNo);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.label);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  setRecord(rec: CutRecord, modMap: ModulationMap, catalogNo = "SH-001"): void {
    if (this.disposed) return;
    const gl = this.gl;
    const lut = new Float32Array(2048);
    const rMin = LOCK_GROOVE_RADIUS - 0.002;
    const rMax = LEADIN_RADIUS + 0.002;
    for (let i = 0; i < 2048; i++) {
      const r = rMin + ((rMax - rMin) * i) / 2047;
      lut[i] = grooveAngleForRadius(rec.rTab, r) / TAU;
    }

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.lut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 2048, 1, 0, gl.RED, gl.FLOAT, lut);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, this.textures.mod);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      modMap.cols,
      modMap.rows,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      modMap.data,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const warp = new Float32Array(9);
    rec.warp.slice(0, 3).forEach((w, idx) => {
      warp.set([w.k, w.amp, w.ph], idx * 3);
    });
    const scratches = new Float32Array(48);
    rec.scratches.slice(0, 12).forEach((s, idx) => {
      scratches.set([s.r0, s.r1, s.phi0, s.phi1], idx * 4);
    });

    this.discMeta = {
      rMin,
      rMax,
      rows: modMap.rows,
      revEnd: rec.thetaEnd / TAU,
      warp,
      scratches,
      scratchCount: Math.min(12, rec.scratches.length),
      dust: rec.condition.dust,
      ecc: rec.ecc,
    };

    this.updateLabel(
      rec.tracks.map((t) => t.title || "Untitled"),
      catalogNo,
    );
  }

  private computeCamera(st: RenderFrameState): ActiveCamera {
    const aspect = Math.max(
      0.25,
      this.canvas.width / Math.max(1, this.canvas.height),
    );
    const z = st.zoom;
    const zi = Math.max(0, z);
    const [sx, sy] = stylusWorldXY(st.al);
    const target: [number, number, number] = [
      lerp(0.042, sx, zi),
      lerp(0, sy, zi),
      lerp(-0.015, 0, zi),
    ];
    const baseDist = Math.max(0.95, (0.95 * 1.5) / aspect);
    const dist =
      z >= 0 ? lerp(baseDist, 0.06, z) : baseDist * Math.exp(-0.9 * z);
    const cosEl = Math.cos(st.el);
    const eye: [number, number, number] = [
      target[0] + dist * cosEl * Math.sin(st.az),
      target[1] - dist * cosEl * Math.cos(st.az),
      target[2] + dist * Math.sin(st.el),
    ];
    const basis = mat4LookAt(eye, target);
    const proj = mat4Perspective(
      CAMERA_FOV,
      aspect,
      lerp(0.05, 0.004, zi),
      150,
    );
    const viewProj = mat4Multiply(proj, basis.matrix);
    this.activeCam = { eye, aspect, ...basis, viewProj };
    return this.activeCam;
  }

  pickHorizontalPlane(
    clientX: number,
    clientY: number,
    planeZ = 0,
  ): [number, number] | null {
    const cam = this.activeCam;
    if (!cam) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const tanHalf = Math.tan(CAMERA_FOV / 2);
    const nx =
      (((clientX - rect.left) / rect.width) * 2 - 1) * tanHalf * cam.aspect;
    const ny = (1 - ((clientY - rect.top) / rect.height) * 2) * tanHalf;
    const dx = cam.forward[0] + nx * cam.right[0] + ny * cam.up[0];
    const dy = cam.forward[1] + nx * cam.right[1] + ny * cam.up[1];
    const dz = cam.forward[2] + nx * cam.right[2] + ny * cam.up[2];
    if (dz >= -1e-6) return null;
    const t = (planeZ - cam.eye[2]) / dz;
    return [cam.eye[0] + t * dx, cam.eye[1] + t * dy];
  }

  distanceToTonearm(worldPoint: [number, number], armAngle: number): number {
    const ca = Math.cos(armAngle);
    const sa = Math.sin(armAngle);
    const [sx, sy] = stylusWorldXY(armAngle);
    let best = Math.hypot(worldPoint[0] - sx, worldPoint[1] - sy) - 0.02;
    for (let i = 8; i < ARM_PATH.length; i++) {
      const pt = ARM_PATH[i]!;
      const wx = PIVOT_X + pt[0] * ca - pt[1] * sa;
      const wy = PIVOT_Y + pt[0] * sa + pt[1] * ca;
      best = Math.min(best, Math.hypot(worldPoint[0] - wx, worldPoint[1] - wy));
    }
    return best;
  }

  draw(st: RenderFrameState): void {
    if (this.disposed) return;
    const gl = this.gl;
    const canvas = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const cam = this.computeCamera(st);
    const meta = this.discMeta;
    const ecc = meta ? meta.ecc : ([0, 0] as [number, number]);
    const finish = DECK_FINISH_PALETTES[st.deckFinish];

    const ident = mat4Identity();
    const spin = mat4RotateZ(-st.thp);
    const discModel = mat4Chain(spin, mat4Translate(ecc[0], ecc[1], 0));
    const armPitch = -Math.asin(
      Math.max(-0.2, Math.min(0.2, st.zt / TONEARM_LENGTH)),
    );
    const armModel = mat4Chain(
      mat4Translate(PIVOT_X, PIVOT_Y, PIVOT_HEIGHT),
      mat4RotateZ(st.al),
      mat4RotateY(armPitch),
    );
    const headModel = mat4Chain(
      armModel,
      mat4Translate(TONEARM_LENGTH, 0, 0),
      mat4RotateZ(-HEADSHELL_OFFSET),
    );
    const lensModel = mat4Chain(
      mat4Translate(
        STROBE_POS[0] + 0.7026 * 0.0185,
        STROBE_POS[1] + 0.7115 * 0.0185,
        0,
      ),
      mat4RotateZ(0.7917),
    );

    const motorOn = st.motor ? 1 : 0;
    const is33 = st.rpm < 40 || st.rpm > 70;
    const is45 = st.rpm > 40;
    const ledGlow = (
      level: number,
      color: [number, number, number] = AMBER_LED,
    ): [number, number, number] => [
      color[0] * 2.2 * level,
      color[1] * 2.2 * level,
      color[2] * 2.2 * level,
    ];

    const tableAlbedo: [number, number, number] = st.isLightAppearance
      ? [0.46, 0.455, 0.445]
      : [0.02, 0.02, 0.022];

    const edgeColor: [number, number, number] = st.colorVinyl
      ? [
          st.vinylColorRgb[0] * 0.45,
          st.vinylColorRgb[1] * 0.45,
          st.vinylColorRgb[2] * 0.45,
        ]
      : [0.008, 0.008, 0.008];

    const m = this.meshes;
    const items: DrawEntry[] = [
      {
        mesh: m.floor!,
        model: ident,
        albedo: tableAlbedo,
        roughness: 0.58,
        metallic: 0,
        mode: 5,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.feet!,
        model: ident,
        albedo: RUBBER_BLACK,
        roughness: 0.8,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.body!,
        model: ident,
        albedo: finish.body,
        roughness: 0.62,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.plate!,
        model: ident,
        albedo: finish.plate,
        roughness: finish.plateRoughness,
        metallic: finish.plateMetalness,
        mode: 2,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.platter!,
        model: spin,
        albedo: finish.platter,
        roughness: 0.36,
        metallic: 1,
        mode: 3,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.mat!,
        model: spin,
        albedo: [0.01, 0.01, 0.01],
        roughness: 0.9,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.spindle!,
        model: ident,
        albedo: CHROME_ALBEDO,
        roughness: 0.14,
        metallic: 1,
        mode: 1,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.strobe!,
        model: ident,
        albedo: finish.strobe,
        roughness: 0.4,
        metallic: 0.5,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.lens!,
        model: lensModel,
        albedo: [0.15, 0.01, 0.01],
        roughness: 0.3,
        metallic: 0,
        mode: 0,
        emissive: [2.4 * motorOn, 0.16 * motorOn, 0.05 * motorOn],
      },
      {
        mesh: m.buttons!,
        model: ident,
        albedo: finish.buttons,
        roughness: 0.42,
        metallic: 0.3,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.slot!,
        model: ident,
        albedo: [0.004, 0.004, 0.004],
        roughness: 0.25,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.ledStart!,
        model: ident,
        albedo: [0.05, 0.03, 0.01],
        roughness: 0.3,
        metallic: 0,
        mode: 0,
        emissive: ledGlow(motorOn),
      },
      {
        mesh: m.led33!,
        model: ident,
        albedo: [0.05, 0.03, 0.01],
        roughness: 0.3,
        metallic: 0,
        mode: 0,
        emissive: ledGlow(is33 ? 1 : 0),
      },
      {
        mesh: m.led45!,
        model: ident,
        albedo: [0.05, 0.03, 0.01],
        roughness: 0.3,
        metallic: 0,
        mode: 0,
        emissive: ledGlow(is45 ? 1 : 0),
      },
      {
        mesh: m.ledPitch!,
        model: ident,
        albedo: [0.01, 0.05, 0.02],
        roughness: 0.3,
        metallic: 0,
        mode: 0,
        emissive: ledGlow(1, GREEN_LED),
      },
      {
        mesh: m.tower!,
        model: ident,
        albedo: finish.tower,
        roughness: 0.38,
        metallic: 0.6,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.towerCap!,
        model: ident,
        albedo: CHROME_ALBEDO,
        roughness: 0.16,
        metallic: 1,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.tube!,
        model: armModel,
        albedo: finish.armTube,
        roughness: 0.16,
        metallic: 1,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.weight!,
        model: armModel,
        albedo: [0.022, 0.022, 0.024],
        roughness: 0.42,
        metallic: 0.7,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.dial!,
        model: armModel,
        albedo: CHROME_ALBEDO,
        roughness: 0.28,
        metallic: 1,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.collar!,
        model: headModel,
        albedo: CHROME_ALBEDO,
        roughness: 0.2,
        metallic: 1,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.shell!,
        model: headModel,
        albedo: finish.shell,
        roughness: 0.4,
        metallic: 0.2,
        mode: 0,
        emissive: ZERO_VEC3,
      },
      {
        mesh: m.holder!,
        model: headModel,
        albedo: finish.holder,
        roughness: 0.42,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      },
    ];
    if (meta) {
      items.push({
        mesh: m.edge!,
        model: discModel,
        albedo: edgeColor,
        roughness: 0.22,
        metallic: 0,
        mode: 0,
        emissive: ZERO_VEC3,
      });
    }

    // 1. Key-light shadow map pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg.program);
    gl.uniformMatrix4fv(
      this.shadowProg.uniforms.uViewProj ?? null,
      false,
      this.lightViewProj,
    );
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 4);
    for (let i = 1; i < items.length; i++) {
      const entry = items[i]!;
      gl.uniformMatrix4fv(
        this.shadowProg.uniforms.uModel ?? null,
        false,
        entry.model,
      );
      gl.bindVertexArray(entry.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, entry.mesh.count);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 2. Main studio pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    if (st.isLightAppearance) {
      gl.clearColor(0.92, 0.915, 0.905, 1);
    } else {
      gl.clearColor(0.004, 0.004, 0.005, 1);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.shadow);

    const studioLight = st.isLightAppearance ? 1.0 : 0.0;
    const bindCommon = (u: Record<string, WebGLUniformLocation | null>) => {
      gl.uniformMatrix4fv(u.uViewProj ?? null, false, cam.viewProj);
      gl.uniformMatrix4fv(u.uLightViewProj ?? null, false, this.lightViewProj);
      gl.uniform3fv(u.uCameraPos ?? null, cam.eye);
      gl.uniform1i(u.uShadowMap ?? null, 3);
      gl.uniform4f(
        u.uStrobeLamp ?? null,
        STROBE_LAMP_POS[0],
        STROBE_LAMP_POS[1],
        STROBE_LAMP_POS[2],
        motorOn,
      );
      gl.uniform1f(u.uStudioLight ?? null, studioLight);
    };

    const du = this.deckProg.uniforms;
    gl.useProgram(this.deckProg.program);
    bindCommon(du);
    gl.uniform2f(du.uPivotXY ?? null, PIVOT_X, PIVOT_Y);
    for (const entry of items) {
      gl.uniformMatrix4fv(du.uModel ?? null, false, entry.model);
      gl.uniform3fv(du.uAlbedo ?? null, entry.albedo);
      gl.uniform3fv(du.uEmissive ?? null, entry.emissive);
      gl.uniform1f(du.uRoughness ?? null, entry.roughness);
      gl.uniform1f(du.uMetallic ?? null, entry.metallic);
      gl.uniform1i(du.uSurfaceMode ?? null, entry.mode);
      gl.bindVertexArray(entry.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, entry.mesh.count);
    }

    if (!meta) return;

    const ru = this.discProg.uniforms;
    gl.useProgram(this.discProg.program);
    bindCommon(ru);
    gl.uniformMatrix4fv(ru.uModel ?? null, false, discModel);
    gl.uniform3fv(ru.uWarpHarmonics ?? null, meta.warp);
    gl.uniform4fv(ru.uScratches ?? null, meta.scratches);
    gl.uniform1i(ru.uScratchCount ?? null, meta.scratchCount);
    gl.uniform1f(ru.uRadiusMin ?? null, meta.rMin);
    gl.uniform1f(ru.uRadiusMax ?? null, meta.rMax);
    gl.uniform1f(ru.uModRows ?? null, meta.rows);
    gl.uniform1f(ru.uRevEnd ?? null, meta.revEnd);
    gl.uniform1f(ru.uGrooveHalfWidth ?? null, GROOVE_HALF_WIDTH);
    gl.uniform1f(ru.uDustLevel ?? null, meta.dust);
    gl.uniform3fv(ru.uVinylColor ?? null, st.vinylColorRgb);
    gl.uniform1f(ru.uColorBlend ?? null, st.colorVinyl ? 1.0 : 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.lut);
    gl.uniform1i(ru.uRadiusLut ?? null, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.mod);
    gl.uniform1i(ru.uModulationTex ?? null, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.label);
    gl.uniform1i(ru.uLabelTex ?? null, 2);

    gl.bindVertexArray(m.disc!.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.disc!.count);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    for (const mesh of Object.values(this.meshes)) {
      gl.deleteVertexArray(mesh.vao);
      gl.deleteBuffer(mesh.buffer);
    }
    gl.deleteTexture(this.textures.lut);
    gl.deleteTexture(this.textures.mod);
    gl.deleteTexture(this.textures.label);
    gl.deleteTexture(this.textures.shadow);
    gl.deleteFramebuffer(this.shadowFbo);
    gl.deleteProgram(this.deckProg.program);
    gl.deleteProgram(this.discProg.program);
    gl.deleteProgram(this.shadowProg.program);
  }
}
