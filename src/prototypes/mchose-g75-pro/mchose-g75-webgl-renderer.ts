import * as THREE from "three";
import type { KeyboardAudioEngine } from "./audio";
import { BOARD_DIMS, COLORWAYS, SWITCHES } from "./data";
import {
  getKeyboardMeshes,
  getKeycapWorldTravel,
  VERTEX_FLOATS,
  type RawMesh,
} from "./geometry";
import { attachKeyboardPointerControls } from "./pointer-controls";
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

const OPAQUE_VERT = `
attribute vec4 meta;
attribute vec4 surface;
uniform vec4 uKeyStates[${KEY_STATE_COUNT}];
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];
uniform float uTravel;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vMeta;
varying vec4 vSurface;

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
  vLocalPos = position;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vMeta = meta;
  vSurface = surface;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const OPAQUE_FRAG = `
precision highp float;
uniform sampler2D uAlbedoTex;
uniform float uUseTex;
uniform float uRoughness;
uniform float uGrain;
uniform float uIsDark;
uniform float uDarkKeyset;
uniform float uExposure;
uniform mat3 uNormalMat;
uniform vec3 uCaseTop;
uniform vec3 uCaseBottom;
uniform vec3 uCaseAccent;
uniform vec3 uStemColor;
uniform vec3 uHousingColor;
uniform vec4 uKeyStates[${KEY_STATE_COUNT}];
uniform vec4 uLayerStates[${LAYER_STATE_COUNT}];

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vMeta;
varying vec4 vSurface;

vec3 srgbToLin(vec3 c) {
  return pow(max(c, vec3(0.00001)), vec3(2.2));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float hash3(vec3 p) {
  vec3 q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float valueNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = hash3(i);
  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float pbtGrain(vec3 p) {
  vec3 r1 = vec3(
    p.x * 0.80 - p.y * 0.60,
    p.x * 0.48 + p.y * 0.64 - p.z * 0.60,
    p.x * 0.36 + p.y * 0.48 + p.z * 0.80
  );
  return valueNoise3(r1 * 230.0) * 0.62 + valueNoise3(r1 * 480.0) * 0.38;
}

float brushedGrain(vec3 p) {
  return valueNoise3(vec3(p.x * 55.0, p.y * 540.0, p.z * 540.0)) * 0.7 +
    valueNoise3(vec3(p.x * 110.0, p.y * 960.0, p.z * 960.0)) * 0.3;
}

vec3 perturbNormal3(vec3 N, vec3 lp, float g0, float bumpScale, bool isBrushed) {
  if (bumpScale <= 0.00001) return N;
  float eps = isBrushed ? 0.0009 : 0.0018;
  float gx = 0.0;
  float gy = 0.0;
  float gz = 0.0;
  if (isBrushed) {
    gx = brushedGrain(lp + vec3(eps, 0.0, 0.0)) - g0;
    gy = brushedGrain(lp + vec3(0.0, eps, 0.0)) - g0;
    gz = brushedGrain(lp + vec3(0.0, 0.0, eps)) - g0;
  } else {
    gx = pbtGrain(lp + vec3(eps, 0.0, 0.0)) - g0;
    gy = pbtGrain(lp + vec3(0.0, eps, 0.0)) - g0;
    gz = pbtGrain(lp + vec3(0.0, 0.0, eps)) - g0;
  }
  vec3 gradWorld = uNormalMat * (vec3(gx, gy, gz) / eps);
  vec3 surfGrad = gradWorld - N * dot(gradWorld, N);
  return normalize(N - surfGrad * bumpScale);
}

void main() {
  int keyIdx = int(floor(vMeta.x + 0.5));
  int layerIdx = clamp(int(floor(vMeta.y + 0.5)), 0, 8);
  float hl = uLayerStates[layerIdx].y;
  if (hl < 0.05) {
    discard;
  }
  int shadeId = int(floor(vMeta.w + 0.5));
  float flag = vMeta.z;
  float ao = clamp(vSurface.x, 0.28, 1.0);
  float topMask = clamp(vSurface.y, 0.0, 1.0);
  float localZ = vSurface.z;

  vec3 texCol = srgbToLin(texture2D(uAlbedoTex, vUv).rgb);
  vec3 albedo = uCaseTop;
  float rough = uRoughness;
  float met = 0.02;
  float grainStrength = uGrain;
  float bumpScale = 0.00055 * grainStrength;
  bool isBrushed = false;

  if (uUseTex > 0.5) {
    if (layerIdx == 8) {
      if (shadeId == 9) { albedo = texCol; met = 0.56; rough = 0.28; grainStrength = 0.14; bumpScale = 0.00018; isBrushed = true; }
      else if (shadeId == 12) { albedo = texCol; rough = clamp(rough + 0.04, 0.22, 0.9); bumpScale = 0.00078 * grainStrength; }
      else if (shadeId == 8) { albedo = uCaseBottom; bumpScale = 0.00078 * grainStrength; }
      else if (shadeId == 3) { albedo = vec3(0.78, 0.80, 0.84); met = 0.90; rough = 0.22; grainStrength = 0.16; bumpScale = 0.00024; isBrushed = true; }
      else { albedo = vec3(0.055, 0.062, 0.075); rough = 0.82; bumpScale = 0.00035; }
    } else if (layerIdx == 1) {
      if (shadeId == 12) { albedo = texCol; bumpScale = 0.00042 * grainStrength; }
      else if (shadeId == 13) { albedo = mix(uCaseBottom * 0.84, vec3(0.36, 0.39, 0.43), 0.16); rough = 0.56; bumpScale = 0.00095 * max(grainStrength, 0.15); }
      else if (shadeId == 2) { albedo = uCaseAccent; rough = 0.20; bumpScale = 0.0; }
      else if (shadeId == 5) { albedo = vec3(0.05, 0.055, 0.068); rough = 0.84; bumpScale = 0.00048; }
      else { albedo = uCaseTop; bumpScale = 0.00074 * grainStrength; }
    } else if (layerIdx == 3 || layerIdx == 4 || layerIdx == 5 || layerIdx == 7) {
      if (shadeId == 11) { albedo = texCol; rough = 0.72; bumpScale = 0.0004; }
      else if (shadeId == 6) { albedo = vec3(0.90, 0.91, 0.93); rough = 0.78; bumpScale = 0.0011; }
      else if (shadeId == 5) { albedo = vec3(0.11, 0.12, 0.15); rough = 0.88; bumpScale = 0.0012; }
      else { albedo = vec3(0.28, 0.31, 0.35); rough = 0.80; bumpScale = 0.0007; }
    } else if (layerIdx == 6 && shadeId == 5) {
      albedo = vec3(0.08, 0.09, 0.11);
      bumpScale = 0.0002;
    } else {
      albedo = texCol;
      bumpScale = layerIdx == 0 ? 0.00062 * grainStrength : 0.00025;
    }
  } else {
    if (shadeId == 14) { albedo = vec3(0.88, 0.93, 0.92); rough = 0.18; grainStrength = 0.04; bumpScale = 0.00012; }
    else if (shadeId == 3) { albedo = uStemColor; rough = 0.32; grainStrength = 0.06; bumpScale = 0.00016; }
    else if (shadeId == 4) { albedo = uHousingColor; rough = 0.42; grainStrength = 0.16; bumpScale = 0.00032; }
    else if (shadeId == 5) { albedo = vec3(0.09, 0.10, 0.12); rough = 0.84; grainStrength = 0.24; bumpScale = 0.0004; }
    else { albedo = vec3(0.88, 0.90, 0.92); rough = 0.68; bumpScale = 0.0003; }
  }

  if (flag > 2.5 && flag < 3.5 && shadeId != 9 && shadeId != 8) {
    albedo = vec3(0.86, 0.71, 0.34);
    met = 0.94;
    rough = 0.20;
    grainStrength = 0.06;
    bumpScale = 0.00014;
    isBrushed = true;
  }

  vec3 keyGlow = vec3(0.0);
  float hovered = 0.0;
  float keyPress = 0.0;
  if (keyIdx >= 0 && keyIdx < 82) {
    vec4 ks = uKeyStates[keyIdx];
    keyGlow = ks.yzw;
    hovered = ks.x >= 1.5 ? 1.0 : 0.0;
    keyPress = clamp(ks.x >= 1.5 ? ks.x - 2.0 : ks.x, 0.0, 1.0);
  }
  if (hovered > 0.5 && layerIdx == 0) {
    albedo = mix(albedo, albedo * 1.12 + vec3(0.025), 0.7);
  }

  vec3 N = normalize(vWorldNormal);
  if (grainStrength > 0.002 || bumpScale > 0.00001) {
    float n0 = isBrushed ? brushedGrain(vLocalPos) : pbtGrain(vLocalPos);
    float gAmt = max(grainStrength, bumpScale > 0.00001 ? 0.14 : 0.0);
    rough = clamp(rough + (n0 - 0.5) * gAmt * 0.28, 0.14, 0.95);
    albedo *= 1.0 + (n0 - 0.5) * (isBrushed ? 0.055 : 0.032 * min(1.0, gAmt * 3.0));
    N = perturbNormal3(N, vLocalPos, n0, bumpScale, isBrushed);
  }
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);

  float studioDim = mix(1.0, 0.44, uIsDark);
  vec3 L1 = normalize(vec3(-2.4, 4.8, 3.2));
  vec3 L2 = normalize(vec3(4.2, 2.4, 2.6));
  vec3 L3 = normalize(vec3(1.8, 3.6, -4.4));

  float d1 = max(dot(N, L1), 0.0);
  float d2 = max(dot(N, L2), 0.0);
  float d3 = max(dot(N, L3), 0.0);

  vec3 H1 = normalize(V + L1);
  vec3 H3 = normalize(V + L3);
  float specExp = mix(44.0, 8.0, rough);
  float s1 = pow(max(dot(N, H1), 0.00001), specExp) * (0.24 + met * 0.45);
  float s3 = pow(max(dot(N, H3), 0.00001), specExp) * (0.16 + met * 0.3);

  vec3 hemi = mix(
    mix(vec3(0.24, 0.25, 0.26), vec3(0.06, 0.07, 0.09), uIsDark),
    mix(vec3(0.52, 0.53, 0.54), vec3(0.18, 0.20, 0.24), uIsDark),
    N.y * 0.5 + 0.5
  );

  vec3 color = albedo * (hemi + (d1 * 0.60 + d2 * 0.24 + d3 * 0.34) * studioDim) + vec3(s1 + s3) * studioDim;

  float explode = uLayerStates[layerIdx].z;
  if (layerIdx == 0) {
    color *= 1.0 + topMask * clamp(N.y, 0.0, 1.0) * (-0.036 * localZ - 0.012);
    color *= ao;
    color *= 1.0 - 0.14 * pow(max(0.00001, 1.0 - N.y), 1.6);
    float facing = clamp(N.y, 0.0, 1.0);
    color += vec3(0.115 * exp(-169.0 * (facing - 0.832) * (facing - 0.832)) * ao * studioDim);
    color += vec3(0.022 * abs(N.x) * ao * studioDim);
    color = mix(color, color * 0.88, keyPress * 0.6);
  } else {
    color *= ao;
    if (layerIdx >= 2 && layerIdx <= 7) {
      color *= mix(0.12, 1.0, smoothstep(0.02, 0.28, explode));
    }
  }

  if (flag > 1.5 && flag < 2.5) {
    float ledPower = mix(1.4, 3.0, uIsDark);
    color = mix(vec3(0.28), keyGlow * ledPower, clamp(length(keyGlow) * 1.4, 0.0, 1.0));
  } else if (shadeId == 14 && layerIdx == 2) {
    float glowLen = clamp(length(keyGlow) * 1.45, 0.0, 1.0);
    float diffPower = mix(1.35, 2.25, uIsDark);
    color = mix(color * 1.05, keyGlow * diffPower + vec3(0.06) * glowLen, glowLen * 0.90);
    color += vec3(0.10) * pow(max(0.00001, 1.0 - NdotV), 2.4) * mix(1.0, 0.65, uIsDark);
  } else if (layerIdx == 0 && keyIdx >= 0 && keyIdx < 82) {
    float skirtMask = pow(max(0.00001, 1.0 - ao), 1.35);
    float wallMask = 1.0 - max(0.0, N.y);
    float southBias = clamp(dot(N, vec3(0.0, -0.25, 0.92)) * 0.55 + 0.45, 0.0, 1.0);
    float lightModeGlow = mix(0.08, 0.48, uDarkKeyset);
    float glowBoost = mix(lightModeGlow, 1.95, uIsDark);
    vec3 halo = keyGlow * (skirtMask * 0.88 + wallMask * 0.12) * (0.45 + southBias * 0.55) * glowBoost;
    color += mix(halo, halo + vec3(0.08) * length(halo), uIsDark * 0.4);
  }

  color += uIsDark * pow(max(0.00001, 1.0 - NdotV), 3.4) * 0.085 * ao * vec3(0.84, 0.90, 1.0);

  if (hl > 1.05) {
    color = color * 1.15 + vec3(0.18, 0.30, 0.42) * pow(max(0.00001, 1.0 - NdotV), 2.5) * 0.24;
  } else if (hl < 0.95) {
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(gray), color, 0.45) * hl;
  }

  vec3 mapped = aces(color * uExposure);
  float dither = (hash2(gl_FragCoord.xy) - 0.5) * (0.008 * (1.0 - 0.5 * uIsDark));
  gl_FragColor = vec4(clamp(pow(max(mapped, vec3(0.00001)), vec3(1.0 / 2.2)) + vec3(dither), 0.0, 1.0), 1.0);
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
  float hl = uLayerStates[layerIdx].y;
  if (hl < 0.05) {
    discard;
  }
  int kind = int(floor(vMeta.w + 0.5));
  float explode = uLayerStates[layerIdx].z;
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(abs(dot(N, V)), 0.001);
  float fresnel = 0.08 + 0.52 * pow(1.0 - NdotV, 3.2);
  vec3 H = normalize(V + normalize(vec3(-0.35, 0.78, 0.52)));
  float spec = pow(max(dot(N, H), 0.0), 64.0) * 0.38;

  vec3 tint = vec3(0.84, 0.90, 0.94);
  float baseAlpha = 0.34;
  if (kind == 2) { tint = vec3(0.82, 0.89, 0.95); baseAlpha = 0.38; }
  else if (kind == 3) {
    float irid = 0.5 + 0.5 * sin(vWorldPos.x * 4.5 + vWorldPos.z * 5.0 + NdotV * 4.0);
    tint = mix(vec3(0.74, 0.88, 0.98), vec3(0.92, 0.82, 0.98), irid);
    baseAlpha = 0.24;
  }

  float cavityReveal = smoothstep(0.02, 0.28, explode);
  float cavityDim = mix(0.1, 1.0, cavityReveal);

  vec3 col = (tint * mix(0.92, 0.58, uIsDark) + vec3(spec)) * cavityDim + uDeskRgb * mix(0.06, 0.55, uIsDark);
  float alpha = clamp((baseAlpha + fresnel * 0.42 + spec * 0.32) * mix(0.18, 1.0, cavityReveal), 0.04, 0.78);
  if (hl > 1.05) { col *= 1.24; alpha = min(0.84, alpha + 0.14); }
  else if (hl < 0.95) { alpha *= max(0.28, hl); }
  gl_FragColor = vec4(col, alpha);
}
`;

const SHADOW_VERT = `
varying vec2 vLocalXZ;
void main() {
  vLocalXZ = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHADOW_FRAG = `
precision highp float;
uniform float uExplode;
uniform float uIsDark;
uniform vec2 uHalfSize;
uniform vec3 uDeskRgb;
varying vec2 vLocalXZ;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 pt = vLocalXZ;
  float t = clamp(0.53 - 0.5 * pt.y / max(uHalfSize.y, 0.1), 0.0, 1.0);
  float spread = 1.0 + uExplode * 1.45;
  float a = 1.0 - smoothstep(-0.06 * spread, (0.045 + t * 0.055) * spread, sdRoundedBox(pt - vec2(0.015, 0.016), uHalfSize, 0.06));
  float b = 1.0 - smoothstep(-0.13 * spread, (0.14 + t * 0.08) * spread, sdRoundedBox(pt - vec2(0.036, 0.038), uHalfSize, 0.07));
  float c = 1.0 - smoothstep(-0.28 * spread, 0.34 * spread, sdRoundedBox(pt - vec2(0.085, 0.08), uHalfSize, 0.11));
  float d = 1.0 - smoothstep(-0.46 * spread, 0.65 * spread, sdRoundedBox(pt - vec2(0.12, 0.14), uHalfSize, 0.18));

  float shadowRaw = ((0.35 - 0.13 * t) * a + 0.18 * b + 0.12 * c + 0.065 * d) * (1.0 - uExplode * 0.38);
  float shadowAlpha = clamp(shadowRaw * mix(0.95, 1.35, uIsDark), 0.0, 0.68);
  float dEdge = max(0.0, sdRoundedBox(pt, uHalfSize, 0.06));
  float glowHalo = exp(-dEdge * 3.8) * (1.0 - smoothstep(0.45, 0.95, dEdge));
  float glowAlpha = clamp(glowHalo * length(uDeskRgb) * mix(0.06, 0.26, uIsDark) * (1.0 - uExplode * 0.25), 0.0, 0.34);
  vec3 shadowCol = mix(vec3(0.09, 0.10, 0.125), vec3(0.01, 0.012, 0.02), uIsDark);
  float outAlpha = clamp(shadowAlpha + glowAlpha * 0.55, 0.0, 0.72);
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
  const surfaces = new Float32Array(count * 4);
  const src = raw.vertices;
  for (let i = 0; i < count; i++) {
    const s = i * VERTEX_FLOATS;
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
    surfaces[m] = src[s + 12];
    surfaces[m + 1] = src[s + 13];
    surfaces[m + 2] = src[s + 14];
    surfaces[m + 3] = src[s + 15];
  }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("meta", new THREE.BufferAttribute(metas, 4));
  geo.setAttribute("surface", new THREE.BufferAttribute(surfaces, 4));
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
  return new THREE.Color(hex);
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
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.4, 36);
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
  const batteryCanvas = renderBatteryPackCanvas(curKnobs.colorway);
  const foamCanvas = renderFoamTextureCanvas();

  const keycapTex = makeCanvasTexture(keycapCanvas);
  const pcbTex = makeCanvasTexture(pcbCanvas);
  const batteryTex = makeCanvasTexture(batteryCanvas);
  const foamTex = makeCanvasTexture(foamCanvas);

  const keyVecs = toVec4Array(KEY_STATE_COUNT);
  const layerVecs = toVec4Array(LAYER_STATE_COUNT);
  const boardNormalMat3 = new THREE.Matrix3().setFromMatrix4(
    new THREE.Matrix4().makeRotationX(BOARD_DIMS.typingAngleRad),
  );

  const makeOpaqueMat = (tex: THREE.Texture, useTex: number) =>
    new THREE.ShaderMaterial({
      vertexShader: OPAQUE_VERT,
      fragmentShader: OPAQUE_FRAG,
      uniforms: {
        uAlbedoTex: { value: tex },
        uUseTex: { value: useTex },
        uRoughness: { value: curKnobs.roughness },
        uGrain: { value: curKnobs.grain },
        uIsDark: { value: curIsDark ? 1 : 0 },
        uDarkKeyset: {
          value: COLORWAYS[curKnobs.colorway].sidePrinted ? 1 : 0,
        },
        uExposure: { value: curKnobs.exposure },
        uNormalMat: { value: boardNormalMat3 },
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
    makeOpaqueMat(foamTex, 1),
    makeOpaqueMat(pcbTex, 1),
    makeOpaqueMat(foamTex, 0),
    makeOpaqueMat(batteryTex, 1),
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
      uHalfSize: {
        value: new THREE.Vector2(
          BOARD_DIMS.widthWorld * 0.5,
          BOARD_DIMS.depthWorld * 0.5,
        ),
      },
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
    const fitScale = aspect < 1.25 ? 1.52 / aspect : 1;
    const dist = sim.distance * Math.min(3.9, fitScale);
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

    const darkKeysetFloat = pal.sidePrinted ? 1 : 0;

    for (const mat of opaqueMats) {
      mat.uniforms.uRoughness.value = curKnobs.roughness;
      mat.uniforms.uGrain.value = curKnobs.grain;
      mat.uniforms.uIsDark.value = darkFloat;
      mat.uniforms.uDarkKeyset.value = darkKeysetFloat;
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

  const detachPointerControls = attachKeyboardPointerControls({
    canvas,
    sim,
    computeLocalRay,
    getCurrentView: () => curKnobs.view,
    getReducedMotion: () => reducedMotion,
    onHoverKeyChange,
    onDraggingChange,
    onLayerPick,
  });

  rafId = requestAnimationFrame(tick);

  return {
    setKnobs(next) {
      const colorwayChanged = curKnobs.colorway !== next.colorway;
      curKnobs = { ...next };
      if (colorwayChanged) {
        renderKeycapAtlasCanvas(next.colorway, keycapCanvas);
        keycapTex.needsUpdate = true;
        renderBatteryPackCanvas(next.colorway, batteryCanvas);
        batteryTex.needsUpdate = true;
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
      sim.releaseKey(code, performance.now(), true);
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
      detachPointerControls();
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
