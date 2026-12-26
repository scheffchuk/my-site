import * as THREE from "three";
import { PIVOT_X, PIVOT_Y } from "./data";
import { vecNormalize } from "./mesh-builders";

export const KEY_LIGHT_DIR = vecNormalize([-0.38, 0.3, 0.87]);
export const RIM_LIGHT_DIR = vecNormalize([0.55, 0.78, 0.3]);
export const FILL_LIGHT_DIR = vecNormalize([0.3, -0.8, 0.5]);
const STRIP_LIGHT_DIR = vecNormalize([-0.92, -0.1, 0.38]);

const toGlslVec3 = (v: readonly [number, number, number]) =>
  `vec3(${v.map((c) => c.toFixed(5)).join(", ")})`;

export const DISC_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>

uniform vec3 uWarpHarmonics[3];

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec2 vDiscXY;
varying vec3 vWorldAxisX;
varying vec3 vWorldAxisY;

void main() {
  float r = length(position.xy);
  float phi = atan(position.y, position.x);
  float t = max(0.0, (r - 0.0532) / (0.1508 - 0.0532));

  float z = 0.0;
  float dzDr = 0.0;
  float dzDphi = 0.0;
  for (int i = 0; i < 3; i++) {
    float angle = uWarpHarmonics[i].x * phi + uWarpHarmonics[i].z;
    float amp = uWarpHarmonics[i].y;
    z += amp * t * t * cos(angle);
    dzDr += amp * 2.0 * t / 0.0976 * cos(angle);
    dzDphi -= amp * t * t * uWarpHarmonics[i].x * sin(angle);
  }

  vec2 er = position.xy / max(r, 1e-5);
  vec2 ep = vec2(-er.y, er.x);
  vec3 localNorm = normalize(vec3(-dzDr * er - (dzDphi / max(r, 1e-3)) * ep, 1.0));

  vec4 worldPosition = modelMatrix * vec4(position.xy, z, 1.0);
  vec3 transformedNormal = normalize(normalMatrix * localNorm);
  #include <shadowmap_vertex>

  vWorldPos = worldPosition.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * localNorm);
  vWorldAxisX = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  vWorldAxisY = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  vDiscXY = position.xy;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const DISC_FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>

uniform sampler2D uRadiusLut;
uniform sampler2D uModulationTex;
uniform sampler2D uLabelTex;
uniform float uRadiusMin;
uniform float uRadiusMax;
uniform float uModRows;
uniform float uRevEnd;
uniform float uGrooveHalfWidth;
uniform float uDustLevel;
uniform vec4 uScratches[12];
uniform int uScratchCount;
uniform vec3 uVinylColor;
uniform float uVinylAlpha;
uniform float uColorBlend;
uniform int uVinylStyle; // 0: solid, 1: translucent, 2: smoked, 3: splatter
uniform vec4 uStrobeLamp;
uniform float uStudioLight;
uniform float uSkipOutputTransform;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec2 vDiscXY;
varying vec3 vWorldAxisX;
varying vec3 vWorldAxisY;

const vec3 LIGHT_KEY = ${toGlslVec3(KEY_LIGHT_DIR)};
const vec3 LIGHT_FILL = ${toGlslVec3(FILL_LIGHT_DIR)};
const vec3 LIGHT_RIM = ${toGlslVec3(RIM_LIGHT_DIR)};
const vec3 LIGHT_STRIP = ${toGlslVec3(STRIP_LIGHT_DIR)};

const vec3 KEY_RADIANCE = vec3(2.55, 2.42, 2.24);
const vec3 RIM_RADIANCE = vec3(0.58, 0.65, 0.78);
const vec3 FILL_RADIANCE = vec3(0.06, 0.06, 0.07);

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise(p);
    p = rot * p * 2.05;
    a *= 0.5;
  }
  return v;
}

float softboxResponse(vec3 refl, vec3 dir, vec3 upAxis, vec2 halfExtents, float softness) {
  float denom = dot(refl, dir);
  if (denom <= 0.02) return 0.0;
  vec3 u = normalize(upAxis - dir * dot(upAxis, dir));
  vec3 w = cross(dir, u);
  vec3 proj = refl / denom - dir;
  vec2 edge = smoothstep(halfExtents + softness, halfExtents - softness, abs(vec2(dot(proj, u), dot(proj, w))));
  return edge.x * edge.y;
}

vec3 sampleStudioEnv(vec3 refl, float roughness) {
  float soft = 0.02 + 0.9 * roughness;
  float energy = 1.0 / (1.0 + 7.0 * roughness * roughness);
  vec3 darkRoom = vec3(0.012, 0.012, 0.016) + 0.024 * smoothstep(-0.3, 0.7, refl.z);
  vec3 lightRoom = vec3(0.25, 0.255, 0.26) + 0.22 * smoothstep(-0.2, 0.8, refl.z);
  vec3 envCol = mix(darkRoom, lightRoom, uStudioLight);
  envCol += 7.0 * energy * softboxResponse(refl, LIGHT_KEY, vec3(1.0, 0.0, 0.0), vec2(0.55, 0.30), soft) * vec3(1.0, 0.95, 0.88);
  envCol += 3.0 * energy * softboxResponse(refl, LIGHT_STRIP, vec3(0.0, 1.0, 0.0), vec2(0.60, 0.07), soft) * vec3(0.80, 0.88, 1.0);
  envCol += 4.0 * energy * softboxResponse(refl, LIGHT_RIM, vec3(0.0, 0.0, 1.0), vec2(0.34, 0.10), soft) * vec3(0.85, 0.92, 1.0);
  return envCol;
}

float keyPoolFalloff(vec3 worldPos) {
  float darkPool = mix(0.05, 1.0, smoothstep(0.95, 0.20, length(worldPos.xy - vec2(0.04, 0.0))));
  float lightPool = mix(0.58, 1.0, smoothstep(1.35, 0.25, length(worldPos.xy - vec2(0.04, 0.0))));
  return mix(darkPool, lightPool, uStudioLight);
}

vec3 evalGgxBrdf(vec3 N, vec3 V, vec3 L, vec3 F0, vec3 diffuseAlb, float roughness) {
  float ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) return vec3(0.0);
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float ndv = max(dot(N, V), 1e-3);
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = min(a2 / (3.14159265 * denom * denom), 40.0);
  float k = (roughness + 1.0) * (roughness + 1.0) / 8.0;
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  float vis = 4.0 * (ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k);
  return (diffuseAlb + (D * F) / vis) * ndl;
}

vec3 shadePaperLabel(vec3 P, vec3 N, vec3 albedo, float sh) {
  vec3 V = normalize(cameraPosition - P);
  vec3 F0 = vec3(0.04);
  float ndv = max(dot(N, V), 1e-3);
  vec3 fillRad = mix(FILL_RADIANCE, vec3(0.28, 0.285, 0.30), uStudioLight);

  vec3 col = evalGgxBrdf(N, V, LIGHT_KEY, F0, albedo, 0.75) * KEY_RADIANCE * sh * keyPoolFalloff(P)
    + evalGgxBrdf(N, V, LIGHT_RIM, F0, albedo, 0.75) * RIM_RADIANCE
    + evalGgxBrdf(N, V, LIGHT_FILL, F0, albedo, 0.75) * fillRad;

  vec3 lampVec = uStrobeLamp.xyz - P;
  float lampDist = length(lampVec);
  col += evalGgxBrdf(N, V, lampVec / max(lampDist, 1e-5), F0, albedo, 0.75)
    * vec3(1.0, 0.10, 0.04) * uStrobeLamp.w * 1.4 / (1.0 + (lampDist * lampDist) / 0.0012);

  vec3 fresnel = F0 + (vec3(0.25) - F0) * pow(1.0 - ndv, 5.0);
  float ambientDiff = mix(0.015, 0.18, uStudioLight);
  return col
    + sampleStudioEnv(reflect(-V, N), 0.75) * fresnel * (0.45 + 0.55 * sh)
    + albedo * ambientDiff;
}

float lookupRevolutions(float r) {
  float idx = clamp((r - uRadiusMin) / (uRadiusMax - uRadiusMin), 0.0, 1.0) * 2047.0;
  int i = int(floor(idx));
  float a = texelFetch(uRadiusLut, ivec2(i, 0), 0).r;
  float b = texelFetch(uRadiusLut, ivec2(min(i + 1, 2047), 0), 0).r;
  return mix(a, b, idx - float(i));
}

void main() {
  float r = length(vDiscXY);
  float phi = atan(vDiscXY.y, vDiscXY.x);
  float turnFrac = phi / 6.28318531;

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 tangentWorld = normalize(-sin(phi) * vWorldAxisX + cos(phi) * vWorldAxisY);

  float px = fwidth(vDiscXY.x) + fwidth(vDiscXY.y);

  float sh = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    sh = getShadow(
      directionalShadowMap[0],
      directionalLightShadows[0].shadowMapSize,
      directionalLightShadows[0].shadowIntensity,
      directionalLightShadows[0].shadowBias,
      directionalLightShadows[0].shadowRadius,
      vDirectionalShadowCoord[0]
    );
  #endif
  float keyFactor = sh * keyPoolFalloff(vWorldPos);

  vec3 col;
  if (r < 0.050) {
    vec3 texLabel = texture2D(uLabelTex, vDiscXY / 0.1 + 0.5).rgb;
    col = shadePaperLabel(vWorldPos, N, texLabel * texLabel, sh);
  } else {
    float revs = lookupRevolutions(r);
    float pitch = 2e-4 / max(1e-5, abs(lookupRevolutions(r - 1e-4) - lookupRevolutions(r + 1e-4)));
    float g = revs - turnFrac;
    float revIdx = floor(g + 0.5);
    float inside = step(0.01, revs) * step(revs, uRevEnd - 0.01) * step(r, 0.1492);
    float distToGroove = abs(fract(g + 0.5) - 0.5) * pitch;
    float sharpMask = clamp((uGrooveHalfWidth - distToGroove) / max(px, 1e-7) + 0.5, 0.0, 1.0);
    float coverage = inside * mix(
      sharpMask,
      min(1.0, (2.0 * uGrooveHalfWidth) / pitch),
      smoothstep(0.25, 0.9, px / pitch)
    );

    float modAmp = texture2D(uModulationTex, vec2(fract(turnFrac), (revIdx + floor(turnFrac) + 0.5) / uModRows)).r;
    float sigma = 0.014 + 0.085 * modAmp;

    // Specialty colored vinyl pattern & optical transmission
    vec3 waxTint = uVinylColor;
    float translucency = 0.0;
    if (uColorBlend > 0.5) {
      if (uVinylStyle == 1) {
        // Translucent jewel-tone PVC
        translucency = 0.85;
      } else if (uVinylStyle == 2) {
        // Smoked marble with swirling organic veins
        vec2 swirlP = vDiscXY * 16.0;
        float n1 = fbm2(swirlP + vec2(fbm2(swirlP * 1.4), fbm2(swirlP * 1.4 + 3.7)));
        float smoke = smoothstep(0.26, 0.78, n1);
        waxTint = mix(vec3(0.018, 0.018, 0.022), uVinylColor * 1.35, smoke);
        translucency = mix(0.22, 0.72, smoke);
      } else if (uVinylStyle == 3) {
        // Radial pressed splatter streaks over milky translucent wax
        float angKey = phi * 5.0;
        float streak1 = fbm2(vec2(sin(angKey) * 2.8 + cos(angKey * 1.7) * 1.5, r * 14.0));
        float streak2 = fbm2(vec2(cos(phi * 11.0) * 3.2, r * 22.0 + 5.1));
        float splash = smoothstep(0.56, 0.76, streak1 * 0.65 + streak2 * 0.45);
        float fleck = smoothstep(0.73, 0.83, streak2);
        vec3 milkyBase = mix(vec3(0.55, 0.53, 0.49), uVinylColor * 0.55 + vec3(0.22), 0.42);
        vec3 accent = mix(uVinylColor * 1.45, vec3(0.02, 0.02, 0.025), fleck * 0.55);
        waxTint = mix(milkyBase, accent, splash);
        translucency = mix(0.65, 0.25, splash);
      }
    }

    float ndv = max(dot(N, V), 0.12);
    float opticalPath = 1.0 / max(0.32, ndv);
    float effectiveTranslucency = mix(0.95, translucency, uVinylAlpha);
    float pigmentDensity = mix(0.22, 1.0, uVinylAlpha);
    float transmitFactor = effectiveTranslucency * uColorBlend * exp(-0.55 * opticalPath);

    // Subtle platter mat concentric ribs & outer aluminum platter rim visible through translucent wax
    float matRibs = 0.5 + 0.5 * sin(r * 220.0);
    float matStep = smoothstep(0.072, 0.074, r) * (1.0 - smoothstep(0.147, 0.1495, r));
    vec3 underMat = mix(vec3(0.014, 0.014, 0.016), vec3(0.036, 0.036, 0.040), matRibs * 0.55 * matStep);
    float outerAluminumRim = smoothstep(0.1482, 0.1502, r);
    vec3 underSurface = mix(underMat, vec3(0.32, 0.33, 0.36), outerAluminumRim) * (0.25 + 0.75 * keyFactor);
    vec3 transmittedLight = transmitFactor * (
      underSurface * (0.35 + 1.45 * waxTint * pigmentDensity)
      + waxTint * pigmentDensity * (0.20 + 0.22 * uStudioLight) * (0.40 + 0.60 * keyFactor)
    );

    // Classic jet-black PVC vs colored vinyl groove body
    vec3 coloredBody = waxTint * pigmentDensity * (0.20 + 0.18 * modAmp);
    vec3 grooveBase = mix(
      vec3(0.0016) + modAmp * 0.003,
      coloredBody * (0.16 + 0.84 * keyFactor) + coloredBody * 0.08 + transmittedLight,
      uColorBlend
    );
    vec3 groove = grooveBase;

    for (int i = 0; i < 3; i++) {
      vec3 L = i == 0 ? LIGHT_KEY : (i == 1 ? LIGHT_RIM : LIGHT_STRIP);
      vec3 H = normalize(L + V);
      vec3 lc = i == 0 ? KEY_RADIANCE * keyFactor : (i == 1 ? RIM_RADIANCE * 1.6 : vec3(0.5, 0.56, 0.66));
      float th = dot(tangentWorld, H);
      float aniso = exp((-th * th) / (2.0 * sigma * sigma)) * (0.0085 / sigma) * (0.3 + 0.7 * max(dot(N, H), 0.0));
      vec3 iridescence = vec3(0.72, 0.70, 0.67) + 0.28 * cos(6.2832 * (th * 9.0 + r * 55.0 + vec3(0.0, 0.33, 0.67)));
      vec3 streakTint = mix(iridescence, mix(iridescence, normalize(waxTint + vec3(0.18)) * 1.18, 0.48 * pigmentDensity), uColorBlend);
      groove += aniso * lc * streakTint;
    }

    // Subsurface color scatter inside modulated groove walls
    groove += uColorBlend * waxTint * pigmentDensity * (0.06 + 0.15 * modAmp) * (1.0 + 0.65 * effectiveTranslucency) * (0.35 + 0.65 * keyFactor);

    // Red strobe lamp specular + translucent internal edge glow when motor is on
    vec3 lampVec = uStrobeLamp.xyz - vWorldPos;
    float lampDist = length(lampVec);
    groove += evalGgxBrdf(N, V, lampVec / max(lampDist, 1e-5), vec3(0.045), vec3(0.0), 0.22)
      * vec3(1.0, 0.10, 0.04) * uStrobeLamp.w * 0.9 / (1.0 + (lampDist * lampDist) / 0.0016);
    float edgeSubsurface = smoothstep(0.125, 0.1508, r) / (1.0 + (lampDist * lampDist) / 0.0065);
    groove += transmitFactor * uStrobeLamp.w * vec3(1.0, 0.16, 0.06) * (0.35 + waxTint * pigmentDensity) * edgeSubsurface * 0.85;

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 landDiff = mix(vec3(0.002), waxTint * pigmentDensity * 0.26, uColorBlend);
    vec3 landAmbient = mix(vec3(0.0012), waxTint * pigmentDensity * (0.045 + 0.05 * uStudioLight) + transmittedLight * 0.85, uColorBlend);
    vec3 land = landAmbient
      + sampleStudioEnv(reflect(-V, N), 0.07) * (0.045 + 0.955 * fresnel) * (0.5 + 0.5 * sh)
      + evalGgxBrdf(N, V, LIGHT_KEY, vec3(0.045), landDiff, 0.12) * KEY_RADIANCE * keyFactor
      + uColorBlend * evalGgxBrdf(N, V, LIGHT_RIM, vec3(0.045), landDiff * 0.6, 0.18) * RIM_RADIANCE;

    col = mix(land, groove, coverage);

    for (int i = 0; i < 12; i++) {
      if (i >= uScratchCount) break;
      vec4 sc = uScratches[i];
      if (r > sc.x && r < sc.y) {
        float targetPhi = mix(sc.z, sc.w, (r - sc.x) / (sc.y - sc.x));
        float d = abs(mod(phi - targetPhi + 3.14159265, 6.28318531) - 3.14159265) * r;
        col += 0.03 * (0.3 + keyFactor) * (1.0 - smoothstep(0.0, 40e-6 + px, d));
      }
    }

    vec2 cell = floor(vDiscXY / 4e-4);
    if (hash21(cell) < uDustLevel * 0.0016) {
      float dustDist = length(vDiscXY / 4e-4 - cell - 0.5) * 4e-4;
      col += 0.05 * (0.3 + keyFactor) * (1.0 - smoothstep(0.0, 6e-5 + px, dustDist));
    }
  }

  gl_FragColor = vec4(col, 1.0);
  if (uSkipOutputTransform < 0.5) {
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  }
}
`;

// Procedural studio softbox HDRI baked via PMREMGenerator directly in Z-up space
export function buildStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  isLight: boolean,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(isLight ? 0xdad9d5 : 0x0a0b0e);

  const addSoftbox = (
    dir: readonly [number, number, number],
    dist: number,
    width: number,
    height: number,
    colorHex: number,
    intensity: number,
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    plane.position.set(dir[0] * dist, dir[1] * dist, dir[2] * dist);
    plane.up.set(0, 0, 1);
    plane.lookAt(0, 0, 0);
    envScene.add(plane);
  };

  addSoftbox(KEY_LIGHT_DIR, 4.0, 3.6, 2.2, 0xfff5e6, isLight ? 4.2 : 5.4);
  addSoftbox(STRIP_LIGHT_DIR, 4.0, 4.2, 0.7, 0xd4e6ff, isLight ? 2.8 : 3.2);
  addSoftbox(RIM_LIGHT_DIR, 4.0, 2.6, 1.0, 0xe0eeff, isLight ? 3.0 : 3.8);
  addSoftbox([0, 0, 1], 5.0, 9.0, 9.0, isLight ? 0xf2f1ed : 0x1a1d26, 1.2);
  addSoftbox(
    [0, 0, -1],
    5.0,
    9.0,
    9.0,
    isLight ? 0xc8c5be : 0x0b0c0f,
    isLight ? 0.9 : 0.4,
  );

  const renderTarget = pmrem.fromScene(envScene, 0.038);

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) {
        obj.material.dispose();
      }
    }
  });
  pmrem.dispose();

  return renderTarget.texture;
}

// 4-row Technics optical 60 Hz strobe-lock platter rim
// Row 1 (0% nominal 33 1/3 RPM) has 216 dots -> exact 2 dots/frame at 60 Hz (optically freezes at 0% pitch)
export function createStrobeRimTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = 2048;
  const height = 64;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext("2d")!;

  cCtx.fillStyle = "#18191d";
  cCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = "rgb(142, 142, 142)";
  rCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = "rgb(32, 32, 32)";
  bCtx.fillRect(0, 0, width, height);

  // Calibrated for 60 Hz strobe lock: -3.3%, 0% (large), +3.3%, +6.0%
  const dotCounts = [223, 216, 209, 204] as const;
  const rowHeight = height / 4;
  const aspectCorrection = width / (Math.PI * 2 * 0.1645) / (height / 0.0125);

  // Pre-render bump dot stamps once per size instead of 852 radial gradient allocations
  const makeBumpStamp = (radiusX: number, radiusY: number) => {
    const rx = radiusX * 1.12;
    const ry = radiusY * 1.12;
    const sw = Math.max(4, Math.ceil(rx * 2 + 2));
    const sh = Math.max(4, Math.ceil(ry * 2 + 2));
    const stamp = document.createElement("canvas");
    stamp.width = sw;
    stamp.height = sh;
    const sCtx = stamp.getContext("2d")!;
    const cx = sw / 2;
    const cy = sh / 2;
    const grad = sCtx.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      Math.max(radiusX, radiusY),
    );
    grad.addColorStop(0, "rgb(252, 252, 252)");
    grad.addColorStop(0.7, "rgb(218, 218, 218)");
    grad.addColorStop(1, "rgba(32, 32, 32, 0)");
    sCtx.fillStyle = grad;
    sCtx.beginPath();
    sCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    sCtx.fill();
    return { stamp, halfW: sw / 2, halfH: sh / 2 };
  };

  const largeRadiusY = rowHeight * 0.34;
  const smallRadiusY = rowHeight * 0.24;
  const largeStamp = makeBumpStamp(
    largeRadiusY * aspectCorrection,
    largeRadiusY,
  );
  const smallStamp = makeBumpStamp(
    smallRadiusY * aspectCorrection,
    smallRadiusY,
  );

  rCtx.fillStyle = "rgb(42, 42, 42)";
  for (let row = 0; row < 4; row++) {
    const dotsInRow = dotCounts[row]!;
    const cy = height - (row + 0.5) * rowHeight;
    const radiusY = row === 1 ? largeRadiusY : smallRadiusY;
    const radiusX = radiusY * aspectCorrection;
    const { stamp, halfW, halfH } = row === 1 ? largeStamp : smallStamp;

    cCtx.fillStyle = row === 1 ? "#eaedf2" : "#d8dce4";
    cCtx.beginPath();
    rCtx.beginPath();

    for (let i = 0; i < dotsInRow; i++) {
      const cx = ((i + 0.5) / dotsInRow) * width;
      cCtx.moveTo(cx + radiusX, cy);
      cCtx.ellipse(cx, cy, radiusX, radiusY, 0, 0, Math.PI * 2);
      rCtx.moveTo(cx + radiusX, cy);
      rCtx.ellipse(cx, cy, radiusX, radiusY, 0, 0, Math.PI * 2);
      bCtx.drawImage(stamp, cx - halfW, cy - halfH);
    }

    cCtx.fill();
    rCtx.fill();
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = maxAnisotropy;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

// Top deck plate ambient occlusion (platter well + tonearm base) + fine micro-bead texture
export function createDeckPlateTextures(maxAnisotropy: number): {
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const aoCanvas = document.createElement("canvas");
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aoCtx = aoCanvas.getContext("2d")!;

  aoCtx.fillStyle = "#ffffff";
  aoCtx.fillRect(0, 0, size, size);

  const toU = (x: number) => ((x - -0.183) / (0.268 - -0.183)) * size;
  const toV = (y: number) => (1 - (y - -0.188) / (0.188 - -0.188)) * size;
  const scaleX = size / (0.268 - -0.183);

  const px = toU(0);
  const py = toV(0);
  const platterGrad = aoCtx.createRadialGradient(
    px,
    py,
    0.158 * scaleX,
    px,
    py,
    0.205 * scaleX,
  );
  platterGrad.addColorStop(0, "rgba(65, 65, 65, 1)");
  platterGrad.addColorStop(0.45, "rgba(150, 150, 150, 0.55)");
  platterGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  aoCtx.fillStyle = platterGrad;
  aoCtx.fillRect(0, 0, size, size);

  const tx = toU(PIVOT_X);
  const ty = toV(PIVOT_Y);
  const towerGrad = aoCtx.createRadialGradient(
    tx,
    ty,
    0.026 * scaleX,
    tx,
    ty,
    0.062 * scaleX,
  );
  towerGrad.addColorStop(0, "rgba(85, 85, 85, 1)");
  towerGrad.addColorStop(0.5, "rgba(165, 165, 165, 0.5)");
  towerGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  aoCtx.fillStyle = towerGrad;
  aoCtx.fillRect(0, 0, size, size);

  const bumpSize = 256;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = bumpSize;
  bumpCanvas.height = bumpSize;
  const bCtx = bumpCanvas.getContext("2d")!;
  const img = bCtx.createImageData(bumpSize, bumpSize);
  let s = 1337;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(112 + rand() * 32);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  bCtx.putImageData(img, 0, 0);

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.anisotropy = maxAnisotropy;
  aoMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 8);
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  return { aoMap, bumpMap };
}

// High-DPI white silkscreen decal texture mapped onto top plate [-0.183..0.268, -0.188..0.188]
// Material color dynamically tints ink to titanium white on dark finishes or charcoal on light finishes
export function createDeckSilkscreenTexture(
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = 2048;
  const height = 1708;
  const canvas = document.createElement("canvas");
  canvas.width = width / 2;
  canvas.height = height / 2;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.textBaseline = "middle";

  const x0 = -0.183;
  const x1 = 0.268;
  const y0 = -0.188;
  const y1 = 0.188;
  const toX = (x: number) => ((x - x0) / (x1 - x0)) * width;
  const toY = (y: number) => (1 - (y - y0) / (y1 - y0)) * height;
  const scale = width / (x1 - x0);

  const sans = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const mono = "ui-monospace, SFMono-Regular, Menlo, monospace";

  // Start / Stop label above the start button (-0.139..-0.097, -0.184..-0.158)
  ctx.textAlign = "center";
  ctx.font = `600 22px ${sans}`;
  ctx.fillText("START · STOP", toX(-0.118), toY(-0.149));

  // Speed selector legends above 33 & 45 buttons
  ctx.font = `700 21px ${mono}`;
  ctx.fillText("33", toX(-0.077), toY(-0.167));
  ctx.fillText("45", toX(-0.049), toY(-0.167));

  // Strobe illuminator pitch reference legend (open left margin above strobe tower)
  ctx.textAlign = "left";
  ctx.font = `600 15px ${mono}`;
  ctx.fillText("STROBE", toX(-0.175), toY(-0.088));
  const strobeLegend = [
    ["+6%", 2.6],
    ["+3.3%", 2.6],
    ["0%", 4.2],
    ["-3.3%", 2.6],
  ] as const;
  strobeLegend.forEach(([label, dotR], idx) => {
    const lx = toX(-0.174);
    const ly = toY(-0.097 - idx * 0.0068);
    ctx.beginPath();
    ctx.arc(lx + 4, ly, dotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `500 13px ${mono}`;
    ctx.fillText(label, lx + 14, ly);
  });

  // Pitch fader track scale (slot x: 0.2385..0.2495, y: -0.17..-0.05, center y = -0.11)
  ctx.textAlign = "center";
  ctx.font = `600 18px ${sans}`;
  ctx.fillText("PITCH", toX(0.244), toY(-0.036));
  ctx.font = `500 14px ${mono}`;
  ctx.fillText("-8%", toX(0.244), toY(-0.0445));
  ctx.fillText("+8%", toX(0.244), toY(-0.177));

  for (let i = -8; i <= 8; i++) {
    // Top of slot (-0.06) = -8%, center (-0.11) = 0%, bottom (-0.16) = +8%
    const ty = toY(-0.11 - (i / 8) * 0.05);
    const isMajor = i % 4 === 0;
    const isZero = i === 0;
    const tickLen = isZero ? 0.0085 : isMajor ? 0.0065 : 0.0038;

    ctx.lineWidth = isZero ? 3.2 : isMajor ? 2.2 : 1.4;
    // Left side ticks
    ctx.beginPath();
    ctx.moveTo(toX(0.2365), ty);
    ctx.lineTo(toX(0.2365 - tickLen), ty);
    ctx.stroke();
    // Right side ticks
    ctx.beginPath();
    ctx.moveTo(toX(0.2515), ty);
    ctx.lineTo(toX(0.2515 + tickLen), ty);
    ctx.stroke();

    if (isMajor) {
      ctx.textAlign = "right";
      ctx.font = `600 16px ${mono}`;
      const text = i === 0 ? "0" : i > 0 ? `+${i}` : `${i}`;
      ctx.fillText(text, toX(0.2255), ty);
    }
  }

  // Quartz lock legend beside the green center LED (x = 0.229, y = -0.11)
  ctx.textAlign = "right";
  ctx.font = `600 14px ${sans}`;
  ctx.fillText("QUARTZ", toX(0.223), toY(-0.098));

  // Anti-skate scale ticks around anti-skate dial (PIVOT_X + 0.047, PIVOT_Y + 0.012)
  const asX = toX(PIVOT_X + 0.047);
  const asY = toY(PIVOT_Y + 0.012);
  const asR = 0.0135 * scale;
  ctx.textAlign = "center";
  ctx.font = `600 13px ${mono}`;
  for (let n = 0; n <= 3; n++) {
    const ang = -Math.PI * 0.78 + (n / 3) * Math.PI * 1.15;
    const xA = asX + Math.cos(ang) * (asR - 6);
    const yA = asY + Math.sin(ang) * (asR - 6);
    const xB = asX + Math.cos(ang) * (asR + 3);
    const yB = asY + Math.sin(ang) * (asR + 3);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(xB, yB);
    ctx.stroke();
    ctx.fillText(
      String(n),
      asX + Math.cos(ang) * (asR + 15),
      asY + Math.sin(ang) * (asR + 15),
    );
  }
  ctx.font = `600 12px ${sans}`;
  ctx.fillText("ANTI-SKATE", asX, asY + asR + 28);

  // Subtle model badge in front-right clean zone
  ctx.textAlign = "right";
  ctx.font = `700 22px ${sans}`;
  ctx.fillText("SH-1200 MK2", toX(0.214), toY(-0.166));
  ctx.font = `500 13px ${mono}`;
  ctx.fillText("QUARTZ DIRECT DRIVE", toX(0.214), toY(-0.1755));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Radial lathe-brushed aluminum texture for platter top & spindle
export function createRadialBrushedTexture(
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = "rgb(128, 128, 128)";
  ctx.fillRect(0, 0, size, size);

  let s = 9001;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let r = 2; r < size / 2; r++) {
    const shade = Math.round(108 + rand() * 40);
    ctx.strokeStyle = `rgb(${shade}, ${shade}, ${shade})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Soft grounded contact shadow plane texture (1.0m × 1.0m centered on plinth at x=0.0425, y=0)
export function createTableContactAoTexture(
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, size, size);

  const w = 0.455 * size;
  const h = 0.38 * size;
  const x0 = (size - w) / 2;
  const y0 = (size - h) / 2;
  const off = size * 2;

  // Cast soft shadows via shadowBlur off-canvas (avoids slow CPU ctx.filter blur on Safari/WebKit).
  // Canvas shadowBlur is ~2x Gaussian sigma, so 38/14 at 256px matches the prior blur(38px)/blur(14px) at 512px.
  ctx.save();
  ctx.fillStyle = "#000000";
  ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
  ctx.shadowBlur = 38;
  ctx.shadowOffsetX = off;
  ctx.shadowOffsetY = 0;
  ctx.beginPath();
  ctx.roundRect(x0 + 3 - off, y0 + 3, w - 6, h - 6, 12);
  ctx.fill();

  ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.roundRect(x0 + 6 - off, y0 + 6, w - 12, h - 12, 8);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
