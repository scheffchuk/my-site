import * as THREE from "three";
import type { KeyboardAudioEngine } from "./audio";
import { BOARD_DIMS, COLORWAYS, SWITCHES } from "./data";
import {
  getKeyboardMeshes,
  getKeycapWorldTravel,
  type RawMesh,
} from "./geometry";
import {
  KEY_STATE_COUNT,
  KeyboardSimulation,
  LAYER_STATE_COUNT,
} from "./simulation";
import {
  renderBatteryPackCanvas,
  renderFoamTextureCanvas,
  renderKeycapAtlasCanvas,
  renderPcbTextureCanvas,
} from "./textures";
import type {
  KeyboardKnobs,
  KeyboardRendererHandle,
  KeyboardViewId,
} from "./types";

const CAMERA_FOV_DEG = 26;
const DRAG_THRESHOLD_PX = 6;

const OPAQUE_VERT = `
attribute vec4 meta;
uniform vec4 uKeyStates[${KEY_STATE_COUNT}];
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];
uniform float uTravel;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vMeta;

void main() {
  int keyIdx = int(floor(meta.x + 0.5));
  int layerIdx = clamp(int(floor(meta.y + 0.5)), 0, 8);
  vec3 localP = position;
  localP.y += uLayerStates[layerIdx].x;
  if (meta.z > 0.5 && meta.z < 1.5 && keyIdx >= 0 && keyIdx < 82) {
    float packedPress = uKeyStates[keyIdx].x;
    float cleanPress = packedPress >= 1.5 ? packedPress - 2.0 : packedPress;
    localP.y -= clamp(cleanPress, 0.0, 1.0) * uTravel;
  }
  vec4 wp = modelMatrix * vec4(localP, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vMeta = meta;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const OPAQUE_FRAG = `
precision highp float;
uniform sampler2D uAlbedoTex;
uniform float uUseTex;
uniform float uRoughness;
uniform float uIsDark;
uniform float uExposure;
uniform vec3 uCaseTop;
uniform vec3 uCaseBottom;
uniform vec3 uCaseAccent;
uniform vec3 uStemColor;
uniform vec3 uHousingColor;
uniform vec4 uKeyStates[${KEY_STATE_COUNT}];
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vMeta;

vec3 srgbToLin(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  int keyIdx = int(floor(vMeta.x + 0.5));
  int layerIdx = clamp(int(floor(vMeta.y + 0.5)), 0, 8);
  int shadeId = int(floor(vMeta.w + 0.5));
  float flag = vMeta.z;

  vec3 texCol = srgbToLin(texture2D(uAlbedoTex, vUv).rgb);
  vec3 albedo = uCaseTop;
  float rough = uRoughness;
  float met = 0.02;

  if (uUseTex > 0.5) {
    if (layerIdx == 8 && shadeId != 9) {
      if (shadeId == 8) albedo = uCaseBottom;
      else if (shadeId == 2) albedo = uCaseAccent;
      else if (shadeId == 3) { albedo = vec3(0.75, 0.77, 0.82); met = 0.85; rough = 0.26; }
      else { albedo = vec3(0.14, 0.15, 0.17); rough = 0.82; }
    } else if (layerIdx == 6 && shadeId == 5) {
      albedo = vec3(0.09, 0.10, 0.12);
    } else {
      albedo = texCol;
      if (layerIdx == 8 && shadeId == 9) { met = 0.52; rough = 0.30; }
    }
  } else {
    if (shadeId == 0) albedo = uCaseTop;
    else if (shadeId == 2) albedo = uCaseAccent;
    else if (shadeId == 3) { albedo = uStemColor; rough = 0.32; }
    else if (shadeId == 4) albedo = uHousingColor;
    else if (shadeId == 5) { albedo = vec3(0.14, 0.15, 0.18); rough = 0.86; }
    else if (shadeId == 6) { albedo = vec3(0.86, 0.89, 0.91); rough = 0.74; }
    else if (shadeId == 7) { albedo = vec3(0.35, 0.38, 0.42); rough = 0.76; }
    else if (shadeId == 8) albedo = uCaseBottom;
  }

  if (flag > 2.5 && flag < 3.5 && shadeId != 9) {
    albedo = vec3(0.84, 0.69, 0.34);
    met = 0.9;
    rough = 0.24;
  }

  vec3 keyGlow = vec3(0.0);
  float hovered = 0.0;
  if (keyIdx >= 0 && keyIdx < 82) {
    vec4 ks = uKeyStates[keyIdx];
    keyGlow = ks.yzw;
    hovered = ks.x >= 1.5 ? 1.0 : 0.0;
  }
  if (hovered > 0.5 && layerIdx == 0) {
    albedo = mix(albedo, albedo * 1.15 + vec3(0.03), 0.75);
  }

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);

  float studioDim = mix(1.0, 0.58, uIsDark);
  vec3 L1 = normalize(vec3(-2.2, 4.6, 3.8));
  vec3 L2 = normalize(vec3(4.0, 2.2, 2.8));
  vec3 L3 = normalize(vec3(2.0, 3.8, -4.2));

  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float d3 = max(dot(N, L3), 0.0);

  vec3 H1 = normalize(V + L1);
  vec3 H3 = normalize(V + L3);
  float specExp = mix(48.0, 8.0, rough);
  float s1 = pow(max(dot(N, H1), 0.0), specExp) * (0.28 + met * 0.45);
  float s3 = pow(max(dot(N, H3), 0.0), specExp) * (0.18 + met * 0.3);

  vec3 hemi = mix(
    mix(vec3(0.32, 0.32, 0.31), vec3(0.11, 0.12, 0.15), uIsDark),
    mix(vec3(0.58, 0.58, 0.56), vec3(0.24, 0.26, 0.30), uIsDark),
    N.y * 0.5 + 0.5
  );

  vec3 color = albedo * (hemi + (d1 * 0.65 + d2 * 0.28 + d3 * 0.38) * studioDim) + vec3(s1 + s3) * studioDim;

  if (flag > 1.5 && flag < 2.5) {
    float ledPower = mix(1.35, 2.7, uIsDark);
    color = mix(vec3(0.32), keyGlow * ledPower, clamp(length(keyGlow) * 1.4, 0.0, 1.0));
  } else if (layerIdx == 0 && keyIdx >= 0 && keyIdx < 82) {
    float southBias = clamp(dot(N, vec3(0.0, -0.35, 0.85)) * 0.6 + 0.4, 0.0, 1.0);
    float skirtMask = shadeId == 1 ? 0.22 : 1.0;
    color += keyGlow * skirtMask * (0.35 + southBias * 0.65) * mix(0.22, 0.72, uIsDark);
  }

  float hl = uLayerStates[layerIdx].y;
  if (hl > 1.05) {
    color = color * 1.15 + vec3(0.18, 0.32, 0.24) * pow(1.0 - NdotV, 2.5) * 0.24;
  } else if (hl < 0.95) {
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(gray), color, 0.45) * hl;
  }

  vec3 mapped = aces(color * uExposure);
  gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
}
`;

const TRANSLUCENT_VERT = `
attribute vec4 meta;
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vMeta;

void main() {
  int layerIdx = clamp(int(floor(meta.y + 0.5)), 0, 8);
  vec3 localP = position;
  localP.y += uLayerStates[layerIdx].x;
  vec4 wp = modelMatrix * vec4(localP, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vMeta = meta;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TRANSLUCENT_FRAG = `
precision highp float;
uniform float uIsDark;
uniform vec3 uDeskRgb;
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vMeta;

void main() {
  int layerIdx = clamp(int(floor(vMeta.y + 0.5)), 0, 8);
  int kind = int(floor(vMeta.w + 0.5));
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(abs(dot(N, V)), 0.001);
  float fresnel = 0.08 + 0.55 * pow(1.0 - NdotV, 3.2);
  vec3 H = normalize(V + normalize(vec3(-0.35, 0.78, 0.52)));
  float spec = pow(max(dot(N, H), 0.0), 64.0) * 0.42;

  vec3 tint = vec3(0.84, 0.90, 0.94);
  float baseAlpha = 0.34;
  if (kind == 1) { tint = vec3(0.90, 0.93, 0.89); baseAlpha = 0.44; }
  else if (kind == 2) { tint = vec3(0.82, 0.89, 0.96); baseAlpha = 0.36; }
  else if (kind == 3) {
    float irid = 0.5 + 0.5 * sin(vWorldPos.x * 4.5 + vWorldPos.z * 5.0 + NdotV * 4.0);
    tint = mix(vec3(0.74, 0.88, 0.98), vec3(0.92, 0.82, 0.98), irid);
    baseAlpha = 0.22;
  }

  vec3 col = tint * mix(0.95, 0.62, uIsDark) + vec3(spec) + uDeskRgb * mix(0.14, 0.45, uIsDark);
  float alpha = clamp(baseAlpha + fresnel * 0.42 + spec * 0.32, 0.14, 0.76);
  float hl = uLayerStates[layerIdx].y;
  if (hl > 1.05) { col *= 1.22; alpha = min(0.84, alpha + 0.12); }
  else if (hl < 0.95) { alpha *= max(0.28, hl); }
  gl_FragColor = vec4(col, alpha);
}
`;

const SHADOW_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHADOW_FRAG = `
precision highp float;
uniform float uExplode;
uniform float uIsDark;
uniform vec3 uDeskRgb;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  vec2 q = max(abs(p) - vec2(0.42, 0.34), vec2(0.0));
  float dist = length(q * vec2(1.15, 1.45));
  float core = exp(-dist * dist * (7.5 - uExplode * 3.8));
  float spread = exp(-dist * dist * 2.1) * 0.36;
  float shadowAlpha = clamp((core * 0.78 + spread) * mix(0.24, 0.46, uIsDark) * (1.0 - uExplode * 0.42), 0.0, 0.56);
  float glowHalo = exp(-dist * dist * 3.2) * (1.0 - core * 0.45);
  float glowAlpha = clamp(glowHalo * length(uDeskRgb) * mix(0.06, 0.24, uIsDark) * (1.0 - uExplode * 0.3), 0.0, 0.32);
  vec3 shadowCol = mix(vec3(0.09, 0.10, 0.12), vec3(0.01, 0.01, 0.02), uIsDark);
  float outAlpha = clamp(shadowAlpha + glowAlpha * 0.65, 0.0, 0.65);
  vec3 outCol = outAlpha > 0.001 ? (shadowCol * shadowAlpha + uDeskRgb * glowAlpha) / outAlpha : vec3(0.0);
  gl_FragColor = vec4(outCol, outAlpha);
}
`;

function toThreeGeometry(raw: RawMesh): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const count = raw.vertexCount;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const metas = new Float32Array(count * 4);
  const src = raw.vertices;
  for (let i = 0; i < count; i++) {
    const s = i * 12;
    const p = i * 3;
    positions[p] = src[s];
    positions[p + 1] = src[s + 1];
    positions[p + 2] = src[s + 2];
    normals[p] = src[s + 3];
    normals[p + 1] = src[s + 4];
    normals[p + 2] = src[s + 5];
    const u = i * 2;
    uvs[u] = src[s + 6];
    uvs[u + 1] = src[s + 7];
    const m = i * 4;
    metas[m] = src[s + 8];
    metas[m + 1] = src[s + 9];
    metas[m + 2] = src[s + 10];
    metas[m + 3] = src[s + 11];
  }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("meta", new THREE.BufferAttribute(metas, 4));
  geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
  return geo;
}

function makeCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function toVec4Array(count: number): THREE.Vector4[] {
  return Array.from({ length: count }, () => new THREE.Vector4());
}

function syncVec4Array(target: THREE.Vector4[], flat: Float32Array): void {
  for (let i = 0; i < target.length; i++) {
    const b = i * 4;
    target[i].set(flat[b], flat[b + 1], flat[b + 2], flat[b + 3]);
  }
}

function colorFromHexLinear(hex: string): THREE.Color {
  return new THREE.Color(hex).convertSRGBToLinear();
}

export interface MountKeyboardWebGLOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: KeyboardKnobs;
  initialIsDark: boolean;
  audio: KeyboardAudioEngine;
  onPlayingChange: (playing: boolean) => void;
  onHoverKeyChange: (hovered: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
  onLayerPick: (layerId: number) => void;
  onUnavailable: () => void;
}

export function mountKeyboardWebGL({
  container,
  canvas,
  initialKnobs,
  initialIsDark,
  audio,
  onPlayingChange,
  onHoverKeyChange,
  onDraggingChange,
  onLayerPick,
  onUnavailable,
}: MountKeyboardWebGLOptions): KeyboardRendererHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch {
    onUnavailable();
    return null;
  }

  let curKnobs: KeyboardKnobs = { ...initialKnobs };
  let curIsDark = initialIsDark;

  const onContextLost = (e: Event) => {
    e.preventDefault();
    onUnavailable();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 45);
  const boardGroup = new THREE.Group();
  boardGroup.rotation.x = BOARD_DIMS.typingAngleRad;
  scene.add(boardGroup);

  const raw = getKeyboardMeshes();
  const geos = {
    keycaps: toThreeGeometry(raw.keycaps),
    topFrame: toThreeGeometry(raw.topFrame),
    switches: toThreeGeometry(raw.switches),
    pcb: toThreeGeometry(raw.pcb),
    internalFoam: toThreeGeometry(raw.internalFoam),
    bottomShell: toThreeGeometry(raw.bottomShell),
    translucent: toThreeGeometry(raw.translucent),
    shadowPlane: toThreeGeometry(raw.shadowPlane),
  };

  const keycapCanvas = renderKeycapAtlasCanvas(curKnobs.colorway);
  const pcbCanvas = renderPcbTextureCanvas();
  const batteryCanvas = renderBatteryPackCanvas();
  const foamCanvas = renderFoamTextureCanvas();

  const keycapTex = makeCanvasTexture(keycapCanvas);
  const pcbTex = makeCanvasTexture(pcbCanvas);
  const batteryTex = makeCanvasTexture(batteryCanvas);
  const foamTex = makeCanvasTexture(foamCanvas);

  const keyVecs = toVec4Array(KEY_STATE_COUNT);
  const layerVecs = toVec4Array(LAYER_STATE_COUNT);

  const makeOpaqueMat = (tex: THREE.Texture, useTex: number) =>
    new THREE.ShaderMaterial({
      vertexShader: OPAQUE_VERT,
      fragmentShader: OPAQUE_FRAG,
      uniforms: {
        uAlbedoTex: { value: tex },
        uUseTex: { value: useTex },
        uRoughness: { value: curKnobs.roughness },
        uIsDark: { value: curIsDark ? 1 : 0 },
        uExposure: { value: curKnobs.exposure },
        uTravel: {
          value: getKeycapWorldTravel(SWITCHES[curKnobs.switchType].travelMm),
        },
        uCaseTop: {
          value: colorFromHexLinear(COLORWAYS[curKnobs.colorway].caseTop),
        },
        uCaseBottom: {
          value: colorFromHexLinear(COLORWAYS[curKnobs.colorway].caseBottom),
        },
        uCaseAccent: {
          value: colorFromHexLinear(COLORWAYS[curKnobs.colorway].caseAccent),
        },
        uStemColor: {
          value: colorFromHexLinear(SWITCHES[curKnobs.switchType].stemHex),
        },
        uHousingColor: {
          value: colorFromHexLinear(SWITCHES[curKnobs.switchType].housingHex),
        },
        uKeyStates: { value: keyVecs },
        uLayerStates: { value: layerVecs },
      },
    });

  const opaqueMats = [
    makeOpaqueMat(batteryTex, 1),
    makeOpaqueMat(foamTex, 0),
    makeOpaqueMat(pcbTex, 1),
    makeOpaqueMat(foamTex, 0),
    makeOpaqueMat(foamTex, 0),
    makeOpaqueMat(keycapTex, 1),
  ];

  const translucentMat = new THREE.ShaderMaterial({
    vertexShader: TRANSLUCENT_VERT,
    fragmentShader: TRANSLUCENT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uIsDark: { value: curIsDark ? 1 : 0 },
      uDeskRgb: { value: new THREE.Vector3() },
      uLayerStates: { value: layerVecs },
    },
  });

  const shadowMat = new THREE.ShaderMaterial({
    vertexShader: SHADOW_VERT,
    fragmentShader: SHADOW_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uExplode: { value: 0 },
      uIsDark: { value: curIsDark ? 1 : 0 },
      uDeskRgb: { value: new THREE.Vector3() },
    },
  });

  const shadowMesh = new THREE.Mesh(geos.shadowPlane, shadowMat);
  shadowMesh.renderOrder = 0;
  boardGroup.add(shadowMesh);

  const opaquePairs: [THREE.BufferGeometry, THREE.ShaderMaterial][] = [
    [geos.bottomShell, opaqueMats[0]],
    [geos.internalFoam, opaqueMats[1]],
    [geos.pcb, opaqueMats[2]],
    [geos.switches, opaqueMats[3]],
    [geos.topFrame, opaqueMats[4]],
    [geos.keycaps, opaqueMats[5]],
  ];
  for (const [geo, mat] of opaquePairs) {
    boardGroup.add(new THREE.Mesh(geo, mat));
  }
  const translucentMesh = new THREE.Mesh(geos.translucent, translucentMat);
  translucentMesh.renderOrder = 2;
  boardGroup.add(translucentMesh);

  const sim = new KeyboardSimulation(curKnobs.view, curKnobs.explode, audio, {
    onPlayingChange,
    onLayerPick,
  });

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  let reducedMotion = reducedMotionQuery.matches;
  const onRmChange = () => {
    reducedMotion = reducedMotionQuery.matches;
  };
  reducedMotionQuery.addEventListener("change", onRmChange);

  let disposed = false;
  let isVisible = true;
  let rafId = 0;
  let lastTimeMs = 0;
  let cssW = 960;
  let cssH = 640;

  const raycaster = new THREE.Raycaster();
  const invBoardMat = new THREE.Matrix4();
  const localOrigin = new THREE.Vector3();
  const localDir = new THREE.Vector3();
  const ndc = new THREE.Vector2();

  const computeLocalRay = (
    clientX: number,
    clientY: number,
  ): [number, number, number, number, number, number] | null => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(ndc, camera);
    boardGroup.updateMatrixWorld();
    invBoardMat.copy(boardGroup.matrixWorld).invert();
    localOrigin.copy(raycaster.ray.origin).applyMatrix4(invBoardMat);
    localDir
      .copy(raycaster.ray.direction)
      .transformDirection(invBoardMat)
      .normalize();
    return [
      localOrigin.x,
      localOrigin.y,
      localOrigin.z,
      localDir.x,
      localDir.y,
      localDir.z,
    ];
  };

  const syncSize = () => {
    const rect = container.getBoundingClientRect();
    cssW = Math.max(300, Math.round(rect.width));
    cssH = Math.max(300, Math.round(rect.height));
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(cssW, cssH, false);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
  };

  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(container);
  syncSize();

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;

    sim.step(dt, nowMs, curKnobs, reducedMotion);

    const aspect = Math.max(0.38, cssW / Math.max(1, cssH));
    const fitScale = aspect < 1.25 ? 1.25 / aspect : 1;
    const dist = sim.distance * Math.min(3.1, fitScale);
    const targetX = aspect > 1.2 ? -0.22 * sim.explode : 0;
    const cp = Math.cos(sim.pitch);
    camera.position.set(
      targetX + Math.sin(sim.yaw) * cp * dist,
      sim.targetY + Math.sin(sim.pitch) * dist,
      Math.cos(sim.yaw) * cp * dist,
    );
    camera.lookAt(targetX, sim.targetY, 0);

    syncVec4Array(keyVecs, sim.keyStates);
    syncVec4Array(layerVecs, sim.layerStates);

    const pal = COLORWAYS[curKnobs.colorway];
    const sw = SWITCHES[curKnobs.switchType];
    const travel = getKeycapWorldTravel(sw.travelMm);
    const darkFloat = curIsDark ? 1 : 0;

    for (const mat of opaqueMats) {
      mat.uniforms.uRoughness.value = curKnobs.roughness;
      mat.uniforms.uIsDark.value = darkFloat;
      mat.uniforms.uExposure.value = curKnobs.exposure;
      mat.uniforms.uTravel.value = travel;
      mat.uniforms.uCaseTop.value.copy(colorFromHexLinear(pal.caseTop));
      mat.uniforms.uCaseBottom.value.copy(colorFromHexLinear(pal.caseBottom));
      mat.uniforms.uCaseAccent.value.copy(colorFromHexLinear(pal.caseAccent));
      mat.uniforms.uStemColor.value.copy(colorFromHexLinear(sw.stemHex));
      mat.uniforms.uHousingColor.value.copy(colorFromHexLinear(sw.housingHex));
    }

    translucentMat.uniforms.uIsDark.value = darkFloat;
    translucentMat.uniforms.uDeskRgb.value.set(
      sim.deskRgb[0],
      sim.deskRgb[1],
      sim.deskRgb[2],
    );
    shadowMat.uniforms.uExplode.value = sim.explode;
    shadowMat.uniforms.uIsDark.value = darkFloat;
    shadowMat.uniforms.uDeskRgb.value.set(
      sim.deskRgb[0],
      sim.deskRgb[1],
      sim.deskRgb[2],
    );

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  };

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      isVisible = Boolean(entries[0]?.isIntersecting);
      if (isVisible && rafId === 0 && !disposed) {
        lastTimeMs = 0;
        rafId = requestAnimationFrame(tick);
      } else if (!isVisible && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let moved = false;
  let pressedCode: string | null = null;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || activePointerId !== null) return;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = performance.now();
    moved = false;
    pressedCode = null;
    sim.velYaw = 0;
    sim.velPitch = 0;

    const ray = computeLocalRay(e.clientX, e.clientY);
    if (ray) {
      const hitKey = sim.raycastKeyInLocalSpace(
        ray[0],
        ray[1],
        ray[2],
        ray[3],
        ray[4],
        ray[5],
      );
      if (hitKey) {
        pressedCode = hitKey.code;
        sim.pressKey(hitKey.code, performance.now(), true);
      }
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointerId === e.pointerId) {
      if (
        !moved &&
        Math.hypot(e.clientX - startX, e.clientY - startY) >= DRAG_THRESHOLD_PX
      ) {
        moved = true;
        if (pressedCode) {
          sim.releaseKey(pressedCode, false);
          pressedCode = null;
        }
        sim.camMode = "drag";
        onDraggingChange(true);
      }
      if (moved) {
        const now = performance.now();
        const dt = Math.max(0.008, (now - lastMoveTime) / 1000);
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        const nextYaw = sim.yaw - dx * 0.0068;
        const nextPitch = Math.max(
          0.16,
          Math.min(1.55, sim.pitch + dy * 0.0068),
        );
        sim.velYaw = (nextYaw - sim.yaw) / dt;
        sim.velPitch = (nextPitch - sim.pitch) / dt;
        sim.yaw = nextYaw;
        sim.pitch = nextPitch;
        lastX = e.clientX;
        lastY = e.clientY;
        lastMoveTime = now;
      }
    } else if (e.pointerType === "mouse") {
      const ray = computeLocalRay(e.clientX, e.clientY);
      const hit = ray
        ? sim.raycastKeyInLocalSpace(
            ray[0],
            ray[1],
            ray[2],
            ray[3],
            ray[4],
            ray[5],
          )
        : null;
      const nextIdx = hit ? hit.index : -1;
      if (sim.hoverKeyIndex !== nextIdx) {
        sim.hoverKeyIndex = nextIdx;
        onHoverKeyChange(nextIdx !== -1);
      }
    }
  };

  const finishPointer = (e: PointerEvent, cancelled: boolean) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {}
    if (pressedCode) {
      sim.releaseKey(pressedCode, !cancelled);
      pressedCode = null;
    }
    if (moved) {
      onDraggingChange(false);
      sim.camMode = "coast";
    } else if (!cancelled && sim.explode > 0.18) {
      const ray = computeLocalRay(e.clientX, e.clientY);
      if (ray) {
        const hitKey = sim.raycastKeyInLocalSpace(
          ray[0],
          ray[1],
          ray[2],
          ray[3],
          ray[4],
          ray[5],
        );
        if (!hitKey) {
          const layer = sim.raycastAnatomyLayerInLocalSpace(
            ray[0],
            ray[1],
            ray[2],
            ray[3],
            ray[4],
            ray[5],
          );
          if (layer >= 0) onLayerPick(layer);
        }
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => finishPointer(e, false);
  const onPointerCancel = (e: PointerEvent) => finishPointer(e, true);
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    sim.goalDistance = Math.max(
      3.1,
      Math.min(8.4, sim.goalDistance * Math.exp(e.deltaY * 0.0012)),
    );
  };
  const onDoubleClick = () => {
    sim.applyViewPreset(curKnobs.view, reducedMotion);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);

  rafId = requestAnimationFrame(tick);

  return {
    setKnobs(next) {
      const colorwayChanged = curKnobs.colorway !== next.colorway;
      curKnobs = { ...next };
      if (colorwayChanged) {
        renderKeycapAtlasCanvas(next.colorway, keycapCanvas);
        keycapTex.needsUpdate = true;
      }
    },
    setAppearance(dark) {
      curIsDark = dark;
    },
    setView(view: KeyboardViewId) {
      sim.applyViewPreset(view, reducedMotion);
    },
    pressKey(code, fromUser = true) {
      if (fromUser && sim.isDemoRunning()) sim.stopDemo();
      sim.pressKey(code, performance.now(), true);
    },
    releaseKey(code) {
      sim.releaseKey(code, true);
    },
    releaseAllKeys() {
      sim.releaseAllKeys();
    },
    startDemo(customText) {
      sim.startDemo(performance.now(), customText);
    },
    stopDemo() {
      sim.stopDemo();
    },
    resetCamera() {
      sim.applyViewPreset(curKnobs.view, reducedMotion);
    },
    dispose() {
      disposed = true;
      sim.stopDemo();
      if (rafId !== 0) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onRmChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      for (const geo of Object.values(geos)) geo.dispose();
      for (const mat of opaqueMats) mat.dispose();
      translucentMat.dispose();
      shadowMat.dispose();
      keycapTex.dispose();
      pcbTex.dispose();
      batteryTex.dispose();
      foamTex.dispose();
      renderer.dispose();
    },
  };
}
