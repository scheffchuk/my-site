import * as THREE from "three";
import type { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import type { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import type { OutputPass } from "three/addons/postprocessing/OutputPass.js";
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
  mergeMeshParts,
  reorientZtoX,
  sampleCubicBezier,
  toBufferGeometry,
  type RawMeshData,
  type Vec3,
} from "./mesh-builders";
import {
  buildStudioEnvironment,
  createDeckPlateTextures,
  createDeckSilkscreenTexture,
  createRadialBrushedTexture,
  createStrobeRimTextures,
  createTableContactAoTexture,
  DISC_FRAGMENT_SHADER,
  DISC_VERTEX_SHADER,
  FILL_LIGHT_DIR,
  KEY_LIGHT_DIR,
  RIM_LIGHT_DIR,
} from "./shaders";
import type {
  CutRecord,
  DeckControlId,
  DeckFinishId,
  ModulationMap,
  RenderFrameState,
  VinylPressingStyle,
} from "./types";

const PIVOT_HEIGHT = 0.03;
const DECK_TOP_Z = -0.022;
const TABLE_Z = -0.08;
const CAMERA_FOV_DEG = 30;
const SHADOW_SIZE_DESKTOP = 2048;
const SHADOW_SIZE_MOBILE = 1024;

const PITCH_CENTER_Y = -0.11;
const PITCH_HALF_TRAVEL = 0.05; // y = -0.06 (-8%) to y = -0.16 (+8%)

const COS_BETA = Math.cos(HEADSHELL_OFFSET);
const SIN_BETA = Math.sin(HEADSHELL_OFFSET);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const ARM_END: Vec3 = [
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
const STROBE_LAMP_POS: Vec3 = [
  STROBE_POS[0] + 0.7026 * 0.024,
  STROBE_POS[1] + 0.7115 * 0.024,
  -0.013,
];

const DARK_BG_COLOR = new THREE.Color(0x101114);
const LIGHT_BG_COLOR = new THREE.Color(0xdeddd9);

const VINYL_STYLE_INDEX: Record<VinylPressingStyle, number> = {
  solid: 0,
  translucent: 1,
  smoked: 2,
  splatter: 3,
};

const setLinearRgb = (
  target: THREE.Color,
  rgb: readonly [number, number, number],
  scale = 1,
) => {
  target.setRGB(rgb[0] * scale, rgb[1] * scale, rgb[2] * scale);
};

// Attenuate studio IBL inside key-light shadows so metallic deck surfaces show grounded cast shadows
function applyStudioShadowOcclusion(mat: THREE.MeshPhysicalMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        if ( receiveShadow ) {
          float studioKeySh = getShadow(
            directionalShadowMap[ 0 ],
            directionalLightShadows[ 0 ].shadowMapSize,
            directionalLightShadows[ 0 ].shadowIntensity,
            directionalLightShadows[ 0 ].shadowBias,
            directionalLightShadows[ 0 ].shadowRadius,
            vDirectionalShadowCoord[ 0 ]
          );
          reflectedLight.indirectSpecular *= mix( 0.38, 1.0, studioKeySh );
          reflectedLight.indirectDiffuse *= mix( 0.68, 1.0, studioKeySh );
        }
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => "vinyl-studio-shadow-occlusion";
}

interface ManagedMaterials {
  floor: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  silkscreen: THREE.MeshBasicMaterial;
  body: THREE.MeshStandardMaterial;
  plate: THREE.MeshPhysicalMaterial;
  platter: THREE.MeshPhysicalMaterial;
  buttons: THREE.MeshStandardMaterial;
  tower: THREE.MeshStandardMaterial;
  armTube: THREE.MeshStandardMaterial;
  shell: THREE.MeshStandardMaterial;
  holder: THREE.MeshStandardMaterial;
  strobe: THREE.MeshStandardMaterial;
  lens: THREE.MeshStandardMaterial;
  ledStart: THREE.MeshStandardMaterial;
  led33: THREE.MeshStandardMaterial;
  led45: THREE.MeshStandardMaterial;
  ledPitch: THREE.MeshStandardMaterial;
  discEdge: THREE.MeshPhysicalMaterial;
  discSurface: THREE.ShaderMaterial;
}

export class TurntableRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.Fog;

  private composer: EffectComposer | null = null;
  private bokehPass: BokehPass | null = null;
  private outputPass: OutputPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private postProcessingPromise: Promise<void> | null = null;
  private readonly onInvalidate?: () => void;

  private darkEnvTex: THREE.Texture | null = null;
  private lightEnvTex: THREE.Texture | null = null;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly strobeLight: THREE.PointLight;

  private readonly platterGroup: THREE.Group;
  private readonly discGroup: THREE.Group;
  private readonly discEdgeMesh: THREE.Mesh;
  private readonly discSurfaceMesh: THREE.Mesh;
  private readonly armGroup: THREE.Group;
  private readonly cantileverGroup: THREE.Group;

  // Interactive 3D hardware controls
  private readonly startStopGroup: THREE.Group;
  private readonly btn33Group: THREE.Group;
  private readonly btn45Group: THREE.Group;
  private readonly pitchKnobGroup: THREE.Group;
  private readonly cueLeverGroup: THREE.Group;
  private readonly interactiveControls: THREE.Object3D[] = [];
  private cueTilt = 1; // 1 = cue up, 0 = cue down

  private readonly mats: ManagedMaterials;

  private lutTex: THREE.DataTexture;
  private modTex: THREE.DataTexture;
  private labelTex: THREE.Texture | null = null;
  private lastLabelKey = "";
  private hasRecord = false;
  private discEcc: [number, number] = [0, 0];

  private lastFinish: DeckFinishId | null = null;
  private lastAppearanceLight: boolean | null = null;
  private lastCanvasWidth = 0;
  private lastCanvasHeight = 0;
  private disposed = false;

  // Reusable picking & focus scratch objects (zero per-frame allocation)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly pickPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly pickHit = new THREE.Vector3();
  private readonly stylusVec = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    initialIsLight = false,
    onInvalidate?: () => void,
  ) {
    this.canvas = canvas;
    this.onInvalidate = onInvalidate;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const maxAnisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    this.scene = new THREE.Scene();
    const initialBg = initialIsLight ? LIGHT_BG_COLOR : DARK_BG_COLOR;
    this.scene.background = initialBg.clone();
    this.fog = new THREE.Fog(initialBg.getHex(), 1.9, 6.2);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV_DEG,
      16 / 9,
      0.05,
      150,
    );
    this.camera.up.set(0, 0, 1);

    // Bake only the active appearance's PMREM studio environment upfront;
    // the alternate appearance is baked lazily if the user switches theme.
    if (initialIsLight) {
      this.lightEnvTex = buildStudioEnvironment(this.renderer, true);
      this.scene.environment = this.lightEnvTex;
      this.scene.environmentIntensity = 0.72;
    } else {
      this.darkEnvTex = buildStudioEnvironment(this.renderer, false);
      this.scene.environment = this.darkEnvTex;
      this.scene.environmentIntensity = 0.88;
    }

    // Studio lighting rig (Z-up)
    const keyTarget = new THREE.Object3D();
    keyTarget.position.set(0.04, 0, -0.02);
    this.scene.add(keyTarget);

    const shadowSize =
      Math.min(window.innerWidth, window.innerHeight) < 640
        ? SHADOW_SIZE_MOBILE
        : SHADOW_SIZE_DESKTOP;

    this.keyLight = new THREE.DirectionalLight(0xfff4e4, 2.75);
    this.keyLight.position.set(
      0.04 + KEY_LIGHT_DIR[0] * 1.4,
      KEY_LIGHT_DIR[1] * 1.4,
      -0.02 + KEY_LIGHT_DIR[2] * 1.4,
    );
    this.keyLight.target = keyTarget;
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.left = -0.36;
    this.keyLight.shadow.camera.right = 0.36;
    this.keyLight.shadow.camera.top = 0.36;
    this.keyLight.shadow.camera.bottom = -0.36;
    this.keyLight.shadow.camera.near = 0.85;
    this.keyLight.shadow.camera.far = 1.95;
    this.keyLight.shadow.bias = -0.00012;
    this.keyLight.shadow.normalBias = 0.00035;
    this.keyLight.shadow.radius = 1.2;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0xd2e1fa, 0.95);
    rimLight.position.set(
      RIM_LIGHT_DIR[0] * 1.5,
      RIM_LIGHT_DIR[1] * 1.5,
      RIM_LIGHT_DIR[2] * 1.5,
    );
    this.scene.add(rimLight);

    this.fillLight = new THREE.DirectionalLight(0xdbe2ee, 0.2);
    this.fillLight.position.set(
      FILL_LIGHT_DIR[0] * 1.5,
      FILL_LIGHT_DIR[1] * 1.5,
      FILL_LIGHT_DIR[2] * 1.5,
    );
    this.scene.add(this.fillLight);

    this.hemiLight = new THREE.HemisphereLight(0x1f2330, 0x0a0a0d, 0.3);
    this.hemiLight.position.set(0, 0, 1);
    this.scene.add(this.hemiLight);

    this.strobeLight = new THREE.PointLight(0xff280e, 0, 0.22, 2);
    this.strobeLight.position.set(
      STROBE_LAMP_POS[0],
      STROBE_LAMP_POS[1],
      STROBE_LAMP_POS[2],
    );
    this.scene.add(this.strobeLight);

    // Procedural PBR surface detail textures
    const strobeTextures = createStrobeRimTextures(maxAnisotropy);
    const plateTextures = createDeckPlateTextures(maxAnisotropy);
    const silkscreenTex = createDeckSilkscreenTexture(maxAnisotropy);
    const radialBrushedTex = createRadialBrushedTexture(maxAnisotropy);
    const contactShadowTex = createTableContactAoTexture(maxAnisotropy);

    // Placeholder 1x1 DataTextures until setRecord() runs
    this.lutTex = new THREE.DataTexture(
      new Float32Array([0]),
      1,
      1,
      THREE.RedFormat,
      THREE.FloatType,
    );
    this.lutTex.internalFormat = "R32F";
    this.lutTex.minFilter = THREE.NearestFilter;
    this.lutTex.magFilter = THREE.NearestFilter;
    this.lutTex.generateMipmaps = false;
    this.lutTex.needsUpdate = true;

    this.modTex = new THREE.DataTexture(
      new Uint8Array([0]),
      1,
      1,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    this.modTex.minFilter = THREE.LinearFilter;
    this.modTex.magFilter = THREE.LinearFilter;
    this.modTex.generateMipmaps = false;
    this.modTex.needsUpdate = true;

    // Materials
    const chromeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.62, 0.63, 0.66),
      roughness: 0.16,
      metalness: 1.0,
    });
    const chromeBrushedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.62, 0.63, 0.66),
      roughness: 0.18,
      metalness: 1.0,
      bumpMap: radialBrushedTex,
      bumpScale: 0.00035,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.012, 0.012, 0.013),
      roughness: 0.82,
      metalness: 0.0,
    });
    const slipmatMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.01, 0.01, 0.011),
      roughness: 0.92,
      metalness: 0.0,
    });
    const slotMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.004, 0.004, 0.005),
      roughness: 0.28,
      metalness: 0.0,
    });
    const weightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.022, 0.022, 0.024),
      roughness: 0.42,
      metalness: 0.72,
    });
    const indexLineMat = new THREE.MeshBasicMaterial({
      color: 0xf4f4f0,
    });
    const strobeRimMat = new THREE.MeshStandardMaterial({
      map: strobeTextures.map,
      roughnessMap: strobeTextures.roughnessMap,
      bumpMap: strobeTextures.bumpMap,
      bumpScale: 0.0009,
      roughness: 1.0,
      metalness: 0.92,
    });

    const discUniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.lights,
      {
        uWarpHarmonics: {
          value: [
            new THREE.Vector3(),
            new THREE.Vector3(),
            new THREE.Vector3(),
          ],
        },
        uRadiusLut: { value: null },
        uModulationTex: { value: null },
        uLabelTex: { value: null },
        uRadiusMin: { value: LOCK_GROOVE_RADIUS - 0.002 },
        uRadiusMax: { value: LEADIN_RADIUS + 0.002 },
        uModRows: { value: 1 },
        uRevEnd: { value: 1 },
        uGrooveHalfWidth: { value: GROOVE_HALF_WIDTH },
        uDustLevel: { value: 0.25 },
        uScratches: {
          value: Array.from({ length: 12 }, () => new THREE.Vector4()),
        },
        uScratchCount: { value: 0 },
        uVinylColor: { value: new THREE.Vector3(0.48515, 0.01161, 0.01161) },
        uVinylAlpha: { value: 1 },
        uColorBlend: { value: 0 },
        uVinylStyle: { value: 1 },
        uStrobeLamp: {
          value: new THREE.Vector4(
            STROBE_LAMP_POS[0],
            STROBE_LAMP_POS[1],
            STROBE_LAMP_POS[2],
            0,
          ),
        },
        uStudioLight: { value: 0 },
        uSkipOutputTransform: { value: 0 },
      },
    ]);
    discUniforms.uRadiusLut!.value = this.lutTex;
    discUniforms.uModulationTex!.value = this.modTex;

    const discSurfaceMat = new THREE.ShaderMaterial({
      uniforms: discUniforms,
      vertexShader: DISC_VERTEX_SHADER,
      fragmentShader: DISC_FRAGMENT_SHADER,
      lights: true,
    });

    this.mats = {
      floor: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.02, 0.02, 0.023),
        roughness: 0.68,
        metalness: 0.0,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      }),
      silkscreen: new THREE.MeshBasicMaterial({
        map: silkscreenTex,
        color: new THREE.Color(0xf2f2ef),
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      body: new THREE.MeshStandardMaterial({
        roughness: 0.62,
        metalness: 0.0,
      }),
      plate: new THREE.MeshPhysicalMaterial({
        roughness: 0.46,
        metalness: 0.75,
        clearcoat: 0.08,
        clearcoatRoughness: 0.45,
        aoMap: plateTextures.aoMap,
        aoMapIntensity: 0.75,
        bumpMap: plateTextures.bumpMap,
        bumpScale: 0.00028,
      }),
      platter: new THREE.MeshPhysicalMaterial({
        roughness: 0.34,
        metalness: 1.0,
        bumpMap: radialBrushedTex,
        bumpScale: 0.00045,
        clearcoat: 0.06,
        clearcoatRoughness: 0.3,
      }),
      buttons: new THREE.MeshStandardMaterial({
        roughness: 0.42,
        metalness: 0.3,
      }),
      tower: new THREE.MeshStandardMaterial({
        roughness: 0.38,
        metalness: 0.6,
      }),
      armTube: new THREE.MeshStandardMaterial({
        roughness: 0.16,
        metalness: 1.0,
      }),
      shell: new THREE.MeshStandardMaterial({
        roughness: 0.4,
        metalness: 0.2,
      }),
      holder: new THREE.MeshStandardMaterial({
        roughness: 0.42,
        metalness: 0.0,
      }),
      strobe: new THREE.MeshStandardMaterial({
        roughness: 0.4,
        metalness: 0.5,
      }),
      lens: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.15, 0.01, 0.01),
        roughness: 0.25,
        metalness: 0.0,
        emissive: new THREE.Color(0x000000),
      }),
      ledStart: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.05, 0.03, 0.01),
        roughness: 0.3,
        metalness: 0.0,
        emissive: new THREE.Color(0x000000),
      }),
      led33: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.05, 0.03, 0.01),
        roughness: 0.3,
        metalness: 0.0,
        emissive: new THREE.Color(0x000000),
      }),
      led45: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.05, 0.03, 0.01),
        roughness: 0.3,
        metalness: 0.0,
        emissive: new THREE.Color(0x000000),
      }),
      ledPitch: new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(0.01, 0.05, 0.02),
        roughness: 0.3,
        metalness: 0.0,
        emissive: new THREE.Color().setRGB(0.44, 2.2, 0.77),
      }),
      discEdge: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color().setRGB(0.008, 0.008, 0.008),
        roughness: 0.18,
        metalness: 0.0,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
      }),
      discSurface: discSurfaceMat,
    };

    applyStudioShadowOcclusion(this.mats.plate);
    applyStudioShadowOcclusion(this.mats.platter);

    // Geometry assembly helpers
    const offset = (
      d: RawMeshData,
      x: number,
      y: number,
      z = 0,
    ): [RawMeshData, Vec3] => [d, [x, y, z]];

    const addPart = (
      parent: THREE.Object3D,
      data: RawMeshData,
      material: THREE.Material,
      castShadow = true,
      receiveShadow = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(toBufferGeometry(data), material);
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      parent.add(m);
      return m;
    };

    const registerControl = (obj: THREE.Object3D, id: DeckControlId) => {
      obj.userData.controlId = id;
      obj.traverse((child) => {
        child.userData.controlId = id;
      });
      this.interactiveControls.push(obj);
    };

    // Studio tabletop + grounded contact shadow decal
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      this.mats.floor,
    );
    floorMesh.position.set(0.04, 0, TABLE_Z);
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    const contactMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.0),
      this.mats.contactShadow,
    );
    contactMesh.position.set(0.0425, 0, TABLE_Z + 0.0003);
    this.scene.add(contactMesh);

    // Static plinth, feet, plate, silkscreen legends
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
    addPart(
      this.scene,
      mergeMeshParts(
        offset(foot, -0.15, -0.155),
        offset(foot, 0.235, -0.155),
        offset(foot, -0.15, 0.155),
        offset(foot, 0.235, 0.155),
      ),
      rubberMat,
    );

    addPart(
      this.scene,
      buildChamferedBox(-0.185, -0.19, 0.27, 0.19, -0.062, -0.03, 0.014, 0.002),
      this.mats.body,
    );

    addPart(
      this.scene,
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
      this.mats.plate,
    );

    // Silk-screened hardware legends flush on top deck plate
    const silkscreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.268 - -0.183, 0.188 - -0.188),
      this.mats.silkscreen,
    );
    silkscreenMesh.position.set((-0.183 + 0.268) / 2, 0, DECK_TOP_Z + 0.00018);
    this.scene.add(silkscreenMesh);

    addPart(
      this.scene,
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
      chromeBrushedMat,
    );

    addPart(
      this.scene,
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
      this.mats.strobe,
    );

    const lensMesh = addPart(
      this.scene,
      buildBox(-0.0015, -0.006, -0.018, 0.0015, 0.006, -0.008),
      this.mats.lens,
      false,
      false,
    );
    lensMesh.position.set(
      STROBE_POS[0] + 0.7026 * 0.0185,
      STROBE_POS[1] + 0.7115 * 0.0185,
      0,
    );
    lensMesh.rotation.z = 0.7917;

    // Rear dust-cover hinge brackets (static)
    addPart(
      this.scene,
      mergeMeshParts(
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
      this.mats.buttons,
    );

    // Interactive hardware buttons & LEDs
    const ledCap = buildLatheProfile(
      [
        [0.0016, 0],
        [0.0016, 0.0006],
        [0, 0.0006],
      ],
      12,
    );

    this.startStopGroup = new THREE.Group();
    addPart(
      this.startStopGroup,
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
      this.mats.buttons,
    );
    addPart(
      this.startStopGroup,
      mergeMeshParts(offset(ledCap, -0.132, -0.1635, DECK_TOP_Z + 0.004)),
      this.mats.ledStart,
      false,
      false,
    );
    this.scene.add(this.startStopGroup);
    registerControl(this.startStopGroup, "startStop");

    this.btn33Group = new THREE.Group();
    addPart(
      this.btn33Group,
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
      this.mats.buttons,
    );
    addPart(
      this.btn33Group,
      mergeMeshParts(offset(ledCap, -0.084, -0.18, DECK_TOP_Z + 0.003)),
      this.mats.led33,
      false,
      false,
    );
    this.scene.add(this.btn33Group);
    registerControl(this.btn33Group, "speed33");

    this.btn45Group = new THREE.Group();
    addPart(
      this.btn45Group,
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
      this.mats.buttons,
    );
    addPart(
      this.btn45Group,
      mergeMeshParts(offset(ledCap, -0.056, -0.18, DECK_TOP_Z + 0.003)),
      this.mats.led45,
      false,
      false,
    );
    this.scene.add(this.btn45Group);
    registerControl(this.btn45Group, "speed45");

    // Recessed pitch fader track + draggable 3D pitch knob + quartz-lock LED
    const pitchSlotMesh = addPart(
      this.scene,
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
      slotMat,
      false,
      true,
    );
    registerControl(pitchSlotMesh, "pitch");

    this.pitchKnobGroup = new THREE.Group();
    this.pitchKnobGroup.position.set(0, PITCH_CENTER_Y, 0);
    addPart(
      this.pitchKnobGroup,
      buildChamferedBox(
        0.2335,
        -0.008,
        0.2545,
        0.008,
        DECK_TOP_Z,
        DECK_TOP_Z + 0.009,
        0.002,
        0.001,
      ),
      this.mats.buttons,
    );
    // Crisp center index line across top of pitch slider cap
    addPart(
      this.pitchKnobGroup,
      buildBox(
        0.2355,
        -0.0007,
        DECK_TOP_Z + 0.0088,
        0.2525,
        0.0007,
        DECK_TOP_Z + 0.0093,
      ),
      indexLineMat,
      false,
      false,
    );
    this.scene.add(this.pitchKnobGroup);
    registerControl(this.pitchKnobGroup, "pitch");

    addPart(
      this.scene,
      mergeMeshParts(offset(ledCap, 0.229, PITCH_CENTER_Y, DECK_TOP_Z)),
      this.mats.ledPitch,
      false,
      false,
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

    addPart(
      this.scene,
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
      this.mats.tower,
    );

    addPart(
      this.scene,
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
      ),
      chromeMat,
    );

    // Interactive animated cueing lever next to tonearm base
    this.cueLeverGroup = new THREE.Group();
    this.cueLeverGroup.position.set(PIVOT_X + 0.042, PIVOT_Y - 0.046, -0.0155);
    addPart(
      this.cueLeverGroup,
      buildSweptTube(
        [
          [0, 0, 0],
          [0.014, -0.012, 0.0115],
        ],
        0.0019,
        10,
      ),
      chromeMat,
    );
    // Slightly larger invisible hit pad around the fine cue lever so clicking feels effortless
    const cueHitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    cueHitMesh.position.set(0.007, -0.006, 0.006);
    this.cueLeverGroup.add(cueHitMesh);
    this.scene.add(this.cueLeverGroup);
    registerControl(this.cueLeverGroup, "cueLever");

    // Spinning platter hierarchy
    this.platterGroup = new THREE.Group();
    this.scene.add(this.platterGroup);

    addPart(
      this.platterGroup,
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
      this.mats.platter,
    );

    addPart(
      this.platterGroup,
      buildCylinder(0.1647, 0.1647, -0.02, -0.0075, 160, false),
      strobeRimMat,
      false,
      true,
    );

    addPart(
      this.platterGroup,
      buildLatheProfile(
        [
          [0.1495, -0.0025],
          [0.1495, -0.0013],
          [0, -0.0013],
        ],
        96,
      ),
      slipmatMat,
    );

    // Eccentricity-shifted vinyl disc inside platterGroup
    this.discGroup = new THREE.Group();
    this.platterGroup.add(this.discGroup);

    this.discEdgeMesh = addPart(
      this.discGroup,
      buildCylinder(DISC_RADIUS, DISC_RADIUS, -0.0013, 0, 128, false),
      this.mats.discEdge,
      true,
      true,
    );
    this.discEdgeMesh.visible = false;

    this.discSurfaceMesh = addPart(
      this.discGroup,
      buildPolarAnnulus(0.0036, DISC_RADIUS, 56, 192),
      this.mats.discSurface,
      false,
      true,
    );
    this.discSurfaceMesh.visible = false;

    // Articulated 9-inch S-shaped tonearm hierarchy
    this.armGroup = new THREE.Group();
    this.armGroup.position.set(PIVOT_X, PIVOT_Y, PIVOT_HEIGHT);
    this.armGroup.rotation.order = "ZYX";
    this.scene.add(this.armGroup);

    addPart(
      this.armGroup,
      mergeMeshParts(
        buildSweptTube(ARM_PATH, 0.0042, 20),
        buildCylinderX(0.005, -0.054, 0.002),
      ),
      this.mats.armTube,
    );

    addPart(
      this.armGroup,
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
      weightMat,
    );

    addPart(
      this.armGroup,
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
      chromeMat,
    );

    // Headshell & cartridge assembly mounted at Baerwald offset angle
    const headshellGroup = new THREE.Group();
    headshellGroup.position.set(TONEARM_LENGTH, 0, 0);
    headshellGroup.rotation.z = -HEADSHELL_OFFSET;
    this.armGroup.add(headshellGroup);

    // Static bayonet collar & mounting screws
    addPart(
      headshellGroup,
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
      ),
      chromeMat,
    );

    // Live flexing cantilever & diamond stylus tip pivoted at the suspension bushing
    this.cantileverGroup = new THREE.Group();
    this.cantileverGroup.position.set(-0.0045, 0, -0.027);
    headshellGroup.add(this.cantileverGroup);

    addPart(
      this.cantileverGroup,
      mergeMeshParts(
        buildSweptTube(
          [
            [0, 0, 0],
            [0.0045, 0, -0.0027],
          ],
          0.00035,
          8,
        ),
        offset(buildCylinder(0.00004, 0.0004, -0.003, -0.0026, 8), 0.0045, 0),
      ),
      chromeMat,
    );

    addPart(
      headshellGroup,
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
      this.mats.shell,
    );

    addPart(
      headshellGroup,
      buildBox(-0.0075, -0.0052, -0.0272, 0.005, 0.0052, -0.0246),
      this.mats.holder,
    );

    // 1x1 placeholder label until setRecord() renders the active pressing's label
    const placeholderLabel = new THREE.DataTexture(
      new Uint8Array([48, 48, 50, 255]),
      1,
      1,
      THREE.RGBAFormat,
    );
    placeholderLabel.needsUpdate = true;
    this.labelTex = placeholderLabel;
    this.mats.discSurface.uniforms.uLabelTex!.value = placeholderLabel;
  }

  private ensurePostProcessing(): void {
    if (this.composer || this.postProcessingPromise || this.disposed) return;
    this.postProcessingPromise = Promise.all([
      import("three/addons/postprocessing/EffectComposer.js"),
      import("three/addons/postprocessing/RenderPass.js"),
      import("three/addons/postprocessing/BokehPass.js"),
      import("three/addons/postprocessing/OutputPass.js"),
    ])
      .then(
        ([
          { EffectComposer },
          { RenderPass },
          { BokehPass },
          { OutputPass },
        ]) => {
          if (this.disposed) return;
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const w = Math.max(
            1,
            this.lastCanvasWidth || this.canvas.clientWidth || 1280,
          );
          const h = Math.max(
            1,
            this.lastCanvasHeight || this.canvas.clientHeight || 800,
          );
          const target = new THREE.WebGLRenderTarget(w, h, {
            type: THREE.HalfFloatType,
            samples: 4,
          });
          const composer = new EffectComposer(this.renderer, target);
          composer.setPixelRatio(dpr);
          composer.setSize(w, h);
          composer.addPass(new RenderPass(this.scene, this.camera));
          const bokehPass = new BokehPass(this.scene, this.camera, {
            focus: 0.25,
            aperture: 0.002,
            maxblur: 0.008,
          });
          composer.addPass(bokehPass);
          const outputPass = new OutputPass();
          composer.addPass(outputPass);
          this.composerTarget = target;
          this.composer = composer;
          this.bokehPass = bokehPass;
          this.outputPass = outputPass;
          this.onInvalidate?.();
        },
      )
      .catch(() => {
        this.postProcessingPromise = null;
      });
  }

  isCueSettled(cueUp: boolean): boolean {
    const target = cueUp ? 1 : 0;
    return Math.abs(target - this.cueTilt) < 1e-3;
  }

  async compileShadersAsync(): Promise<void> {
    if (this.disposed) return;
    if (
      !this.renderer.getContext().getExtension("KHR_parallel_shader_compile")
    ) {
      return;
    }
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // Fallback: first render() compiles synchronously if compileAsync is unavailable
    }
  }

  updateLabel(titles: readonly string[], catalogNo = "KID-A01"): void {
    if (this.disposed) return;
    const key = `${catalogNo}\0${titles.join("\0")}`;
    if (key === this.lastLabelKey && this.labelTex) return;
    this.lastLabelKey = key;

    const labelCanvas = renderLabelCanvas(titles, catalogNo);
    const nextTex = new THREE.CanvasTexture(labelCanvas);
    nextTex.colorSpace = THREE.NoColorSpace;
    nextTex.anisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    nextTex.minFilter = THREE.LinearMipmapLinearFilter;
    nextTex.magFilter = THREE.LinearFilter;
    nextTex.needsUpdate = true;

    this.labelTex?.dispose();
    this.labelTex = nextTex;
    this.mats.discSurface.uniforms.uLabelTex!.value = nextTex;
  }

  setRecord(
    rec: CutRecord,
    modMap: ModulationMap,
    catalogNo = "KID-A01",
  ): void {
    if (this.disposed) return;

    const lut = new Float32Array(2048);
    const rMin = LOCK_GROOVE_RADIUS - 0.002;
    const rMax = LEADIN_RADIUS + 0.002;
    for (let i = 0; i < 2048; i++) {
      const r = rMin + ((rMax - rMin) * i) / 2047;
      lut[i] = grooveAngleForRadius(rec.rTab, r) / TAU;
    }

    const nextLut = new THREE.DataTexture(
      lut,
      2048,
      1,
      THREE.RedFormat,
      THREE.FloatType,
    );
    nextLut.internalFormat = "R32F";
    nextLut.minFilter = THREE.NearestFilter;
    nextLut.magFilter = THREE.NearestFilter;
    nextLut.wrapS = THREE.ClampToEdgeWrapping;
    nextLut.wrapT = THREE.ClampToEdgeWrapping;
    nextLut.generateMipmaps = false;
    nextLut.unpackAlignment = 1;
    nextLut.flipY = false;
    nextLut.needsUpdate = true;

    const nextMod = new THREE.DataTexture(
      modMap.data,
      modMap.cols,
      modMap.rows,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    nextMod.minFilter = THREE.LinearFilter;
    nextMod.magFilter = THREE.LinearFilter;
    nextMod.wrapS = THREE.RepeatWrapping;
    nextMod.wrapT = THREE.ClampToEdgeWrapping;
    nextMod.generateMipmaps = false;
    nextMod.unpackAlignment = 1;
    nextMod.flipY = false;
    nextMod.needsUpdate = true;

    this.lutTex.dispose();
    this.modTex.dispose();
    this.lutTex = nextLut;
    this.modTex = nextMod;

    const u = this.mats.discSurface.uniforms;
    u.uRadiusLut!.value = nextLut;
    u.uModulationTex!.value = nextMod;
    u.uRadiusMin!.value = rMin;
    u.uRadiusMax!.value = rMax;
    u.uModRows!.value = modMap.rows;
    u.uRevEnd!.value = rec.thetaEnd / TAU;
    u.uDustLevel!.value = rec.condition.dust;

    const warpArr = u.uWarpHarmonics!.value as THREE.Vector3[];
    for (let i = 0; i < 3; i++) {
      const w = rec.warp[i];
      if (w) {
        warpArr[i]!.set(w.k, w.amp, w.ph);
      } else {
        warpArr[i]!.set(0, 0, 0);
      }
    }

    const scratchArr = u.uScratches!.value as THREE.Vector4[];
    const scratchCount = Math.min(12, rec.scratches.length);
    for (let i = 0; i < 12; i++) {
      const s = rec.scratches[i];
      if (s) {
        scratchArr[i]!.set(s.r0, s.r1, s.phi0, s.phi1);
      } else {
        scratchArr[i]!.set(0, 0, 0, 0);
      }
    }
    u.uScratchCount!.value = scratchCount;

    this.discEcc = rec.ecc;
    this.hasRecord = true;
    this.discEdgeMesh.visible = true;
    this.discSurfaceMesh.visible = true;

    this.updateLabel(
      rec.tracks.map((t) => t.title || "Untitled"),
      catalogNo,
    );
  }

  private updateCamera(st: RenderFrameState, aspect: number): void {
    const z = st.zoom;
    const zi = Math.max(0, z);
    const [sx, sy] = stylusWorldXY(st.al);
    const targetX = lerp(0.042, sx, zi);
    const targetY = lerp(0, sy, zi);
    const targetZ = lerp(-0.015, 0, zi);

    const baseDist = Math.max(0.95, (0.95 * 1.5) / aspect);
    const dist =
      z >= 0 ? lerp(baseDist, 0.06, z) : baseDist * Math.exp(-0.9 * z);
    const cosEl = Math.cos(st.el);

    this.camera.position.set(
      targetX + dist * cosEl * Math.sin(st.az),
      targetY - dist * cosEl * Math.cos(st.az),
      targetZ + dist * Math.sin(st.el),
    );
    this.camera.aspect = aspect;
    this.camera.near = lerp(0.05, 0.004, zi);
    this.camera.far = 150;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(targetX, targetY, targetZ);
    this.camera.updateMatrixWorld();
  }

  pickHorizontalPlane(
    clientX: number,
    clientY: number,
    planeZ = 0,
  ): [number, number] | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.raycaster.ray.direction.z >= -1e-6) return null;
    this.pickPlane.constant = -planeZ;
    const hit = this.raycaster.ray.intersectPlane(this.pickPlane, this.pickHit);
    return hit ? [hit.x, hit.y] : null;
  }

  pickControl(clientX: number, clientY: number): DeckControlId | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(
      this.interactiveControls,
      true,
    );
    for (const hit of hits) {
      const id = hit.object.userData.controlId as DeckControlId | undefined;
      if (id) return id;
    }
    return null;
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

  private applyFinish(finishId: DeckFinishId): void {
    if (this.lastFinish === finishId) return;
    this.lastFinish = finishId;
    const f = DECK_FINISH_PALETTES[finishId];
    setLinearRgb(this.mats.body.color, f.body);
    setLinearRgb(this.mats.plate.color, f.plate);
    this.mats.plate.roughness = f.plateRoughness;
    this.mats.plate.metalness = f.plateMetalness;
    setLinearRgb(this.mats.platter.color, f.platter);
    setLinearRgb(this.mats.buttons.color, f.buttons);
    setLinearRgb(this.mats.tower.color, f.tower);
    setLinearRgb(this.mats.armTube.color, f.armTube);
    setLinearRgb(this.mats.shell.color, f.shell);
    setLinearRgb(this.mats.holder.color, f.holder);
    setLinearRgb(this.mats.strobe.color, f.strobe);

    // Flip silkscreen ink between charcoal on light plates and crisp white on dark/orange plates
    const isLightPlate =
      finishId === "silver" ||
      finishId === "sand" ||
      finishId === "anodized-silver";
    if (isLightPlate) {
      this.mats.silkscreen.color.setHex(0x16181d);
      this.mats.silkscreen.opacity = 0.66;
    } else {
      this.mats.silkscreen.color.setHex(0xf4f4f0);
      this.mats.silkscreen.opacity = 0.72;
    }
  }

  private applyAppearance(isLight: boolean): void {
    if (this.lastAppearanceLight === isLight) return;
    this.lastAppearanceLight = isLight;

    const bg = isLight ? LIGHT_BG_COLOR : DARK_BG_COLOR;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(bg);
    }
    this.fog.color.copy(bg);
    this.fog.near = isLight ? 2.2 : 1.7;
    this.fog.far = isLight ? 7.5 : 5.8;

    if (isLight) {
      if (!this.lightEnvTex) {
        this.lightEnvTex = buildStudioEnvironment(this.renderer, true);
      }
      this.scene.environment = this.lightEnvTex;
    } else {
      if (!this.darkEnvTex) {
        this.darkEnvTex = buildStudioEnvironment(this.renderer, false);
      }
      this.scene.environment = this.darkEnvTex;
    }

    if (isLight) {
      this.mats.floor.color.setRGB(0.57, 0.565, 0.555);
      this.mats.contactShadow.opacity = 0.48;
      this.scene.environmentIntensity = 0.72;
      this.keyLight.intensity = 2.65;
      this.fillLight.intensity = 0.38;
      this.hemiLight.color.setHex(0xf7f6f2);
      this.hemiLight.groundColor.setHex(0xc9c6be);
      this.hemiLight.intensity = 0.58;
    } else {
      this.mats.floor.color.setRGB(0.02, 0.02, 0.023);
      this.mats.contactShadow.opacity = 0.85;
      this.scene.environmentIntensity = 0.88;
      this.keyLight.intensity = 2.75;
      this.fillLight.intensity = 0.2;
      this.hemiLight.color.setHex(0x1f2330);
      this.hemiLight.groundColor.setHex(0x0a0a0d);
      this.hemiLight.intensity = 0.3;
    }

    this.mats.discSurface.uniforms.uStudioLight!.value = isLight ? 1.0 : 0.0;
  }

  draw(st: RenderFrameState): void {
    if (this.disposed) return;

    const cssWidth = Math.max(1, this.canvas.clientWidth);
    const cssHeight = Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      cssWidth !== this.lastCanvasWidth ||
      cssHeight !== this.lastCanvasHeight
    ) {
      this.lastCanvasWidth = cssWidth;
      this.lastCanvasHeight = cssHeight;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(cssWidth, cssHeight, false);
      if (this.composer) {
        this.composer.setPixelRatio(dpr);
        this.composer.setSize(cssWidth, cssHeight);
      }
    }

    const aspect = Math.max(0.25, cssWidth / cssHeight);
    this.updateCamera(st, aspect);
    this.applyFinish(st.deckFinish);
    this.applyAppearance(st.isLightAppearance);

    // Kinematic updates: platter, eccentric disc, tonearm, live cantilever flex
    this.platterGroup.rotation.z = -st.thp;
    this.discGroup.position.set(this.discEcc[0], this.discEcc[1], 0);

    const armPitch = -Math.asin(clamp(st.zt / TONEARM_LENGTH, -0.2, 0.2));
    this.armGroup.rotation.z = st.al;
    this.armGroup.rotation.y = armPitch;

    // Live cantilever suspension flex driven by real AudioWorklet stylus deflection
    this.cantileverGroup.rotation.y = clamp(st.ze * 650, -0.18, 0.18);
    this.cantileverGroup.rotation.z = clamp(st.xi * 950, -0.22, 0.22);

    // Physical 3D button depression, cue lever tilt, and pitch fader slider travel
    this.startStopGroup.position.z =
      st.pressedControl === "startStop" ? -0.0018 : 0;
    this.btn33Group.position.z = st.pressedControl === "speed33" ? -0.0014 : 0;
    this.btn45Group.position.z = st.pressedControl === "speed45" ? -0.0014 : 0;

    const targetCueTilt = st.cueUp ? 1 : 0;
    this.cueTilt += (targetCueTilt - this.cueTilt) * 0.22;
    this.cueLeverGroup.rotation.x = -0.52 * this.cueTilt;

    this.pitchKnobGroup.position.y =
      PITCH_CENTER_Y - (clamp(st.pitchPercent, -8, 8) / 8) * PITCH_HALF_TRAVEL;

    // Indicators, optical strobe lamp pulse, and quartz-lock green LED
    const motorOn = st.motor ? 1 : 0;
    const strobePulse =
      motorOn * (0.88 + 0.12 * Math.sin(st.timeSec * TAU * 12.5));
    const is33 = st.rpm < 40 || st.rpm > 70;
    const is45 = st.rpm > 40;
    const quartzLocked = Math.abs(st.pitchPercent) < 0.15 ? 1 : 0;

    this.strobeLight.intensity = 0.0058 * strobePulse;
    this.mats.lens.emissive.setRGB(
      2.6 * strobePulse,
      0.18 * strobePulse,
      0.05 * strobePulse,
    );
    this.mats.ledStart.emissive.setRGB(
      2.2 * motorOn,
      1.21 * motorOn,
      0.264 * motorOn,
    );
    this.mats.led33.emissive.setRGB(
      is33 ? 2.2 : 0,
      is33 ? 1.21 : 0,
      is33 ? 0.264 : 0,
    );
    this.mats.led45.emissive.setRGB(
      is45 ? 2.2 : 0,
      is45 ? 1.21 : 0,
      is45 ? 0.264 : 0,
    );
    this.mats.ledPitch.emissive.setRGB(
      0.44 * quartzLocked,
      2.2 * quartzLocked,
      0.77 * quartzLocked,
    );

    // Colored vinyl toggle, specialty pressing style, and beveled rim sheen
    if (st.colorVinyl) {
      const isTranslucent =
        st.vinylStyle !== "solid" || st.vinylColorAlpha < 0.98;
      const pigmentScale = 0.28 + 0.72 * st.vinylColorAlpha;
      setLinearRgb(
        this.mats.discEdge.color,
        st.vinylColorRgb,
        (isTranslucent ? 0.68 : 0.48) * pigmentScale,
      );
      this.mats.discEdge.roughness = isTranslucent ? 0.12 : 0.2;
      this.mats.discEdge.clearcoat = isTranslucent ? 0.9 : 0.55;
      setLinearRgb(
        this.mats.discEdge.emissive,
        st.vinylColorRgb,
        isTranslucent ? 0.07 * pigmentScale : 0,
      );
    } else {
      this.mats.discEdge.color.setRGB(0.008, 0.008, 0.008);
      this.mats.discEdge.roughness = 0.18;
      this.mats.discEdge.clearcoat = 0.55;
      this.mats.discEdge.emissive.setRGB(0, 0, 0);
    }

    const du = this.mats.discSurface.uniforms;
    (du.uVinylColor!.value as THREE.Vector3).set(
      st.vinylColorRgb[0],
      st.vinylColorRgb[1],
      st.vinylColorRgb[2],
    );
    du.uVinylAlpha!.value = st.vinylColorAlpha;
    du.uColorBlend!.value = st.colorVinyl ? 1.0 : 0.0;
    du.uVinylStyle!.value = VINYL_STYLE_INDEX[st.vinylStyle];
    (du.uStrobeLamp!.value as THREE.Vector4).w = strobePulse;

    this.discEdgeMesh.visible = this.hasRecord;
    this.discSurfaceMesh.visible = this.hasRecord;

    // Engage creamy macro depth-of-field focused on the diamond stylus when zoomed in
    const dofAmount = smoothstep(0.28, 0.9, st.zoom);
    if (dofAmount > 0.01) {
      this.ensurePostProcessing();
      if (this.composer && this.bokehPass) {
        const [sx, sy] = stylusWorldXY(st.al);
        this.stylusVec.set(sx, sy, 0);
        const focusDist = this.camera.position.distanceTo(this.stylusVec);
        const bokehUniforms = this.bokehPass.uniforms as Record<
          string,
          THREE.IUniform<number>
        >;
        bokehUniforms.focus!.value = focusDist;
        bokehUniforms.aperture!.value = dofAmount * 0.014;
        bokehUniforms.maxblur!.value = dofAmount * 0.013;

        du.uSkipOutputTransform!.value = 1.0;
        this.composer.render();
        return;
      }
    }

    du.uSkipOutputTransform!.value = 0.0;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material)
          ? obj.material
          : [obj.material];
        for (const mat of mats) {
          if (!mat || disposedMats.has(mat)) continue;
          disposedMats.add(mat);
          for (const val of Object.values(mat)) {
            if (val instanceof THREE.Texture && !disposedTexs.has(val)) {
              disposedTexs.add(val);
              val.dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    if (this.darkEnvTex && !disposedTexs.has(this.darkEnvTex)) {
      this.darkEnvTex.dispose();
    }
    if (this.lightEnvTex && !disposedTexs.has(this.lightEnvTex)) {
      this.lightEnvTex.dispose();
    }
    if (!disposedTexs.has(this.lutTex)) this.lutTex.dispose();
    if (!disposedTexs.has(this.modTex)) this.modTex.dispose();
    if (this.labelTex && !disposedTexs.has(this.labelTex)) {
      this.labelTex.dispose();
    }

    this.bokehPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.renderer.dispose();
  }
}
