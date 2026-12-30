import * as THREE from "three";
import { CAMERA_DEFAULTS, displayModeIndex } from "./data";
import {
  EYE_VERTEX_STRIDE,
  getEyeballMesh,
  getHairMesh,
  getHeadBustMesh,
  HAIR_VERTEX_STRIDE,
  HEAD_VERTEX_STRIDE,
} from "./geometry";
import {
  computeEyeTransform,
  computeStudioLightDirs,
  eulerYxzMatrix,
  normalize3,
} from "./math";
import { attachNobodyPointerControls } from "./pointer-controls";
import { MAX_PARTICLES, NobodySimulation, PARTICLE_FLOATS } from "./simulation";
import { getSkinReflectanceLut } from "./skin-optics";
import type { NobodyKnobs, NobodyRendererHandle } from "./types";

const BACKDROP_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

const BACKDROP_FRAG = `
precision highp float;
uniform vec4 uParams;
uniform vec4 uFlash;
varying vec2 vUv;

float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  float isDark = uParams.x;
  float cold = uParams.y;
  float heat = uParams.z;
  float timeSec = uParams.w;

  vec2 centered = (vUv - vec2(0.5, 0.48)) * vec2(1.25, 1.0);
  float dist = length(centered);
  float vignette = smoothstep(0.05, 1.05, dist);

  vec3 darkBg = mix(vec3(0.052, 0.054, 0.060), vec3(0.011, 0.012, 0.015), vignette);
  vec3 lightBg = mix(vec3(0.78, 0.77, 0.75), vec3(0.58, 0.57, 0.55), vignette);
  vec3 col = mix(lightBg, darkBg, isDark);

  vec3 coldTint = mix(vec3(0.0, 0.012, 0.028), vec3(0.0, 0.008, 0.018), isDark);
  vec3 heatTint = mix(vec3(0.022, 0.010, 0.0), vec3(0.016, 0.007, 0.0), isDark);
  col += coldTint * cold * (1.0 - vignette * 0.5);
  col += heatTint * heat * (1.0 - vignette * 0.5);

  if (uFlash.w > 0.01) {
    vec2 flashUv = vec2(uFlash.x * 0.5 + 0.5, 0.5 + uFlash.y * 0.5);
    float fd = length((vUv - flashUv) * vec2(1.4, 1.0));
    col += vec3(1.0, 0.84, 0.64) * exp(-fd * fd * 9.0) * 0.14 * uFlash.w;
  }

  float grain = (hash21(gl_FragCoord.xy + fract(timeSec * 13.7)) - 0.5) * 0.008;
  gl_FragColor = vec4(max(col + grain, vec3(0.0)), 1.0);
}
`;

const HEAD_VERT = `
attribute vec4 aAnatomy;
attribute vec3 aYoungDelta;
attribute vec3 aOldDelta;

uniform mat4 uHeadModel;
uniform mat4 uHeadNormal;
uniform vec4 uAgeA;
uniform vec4 uStateA;
uniform vec4 uPullAnchor;
uniform vec4 uPullDelta;
uniform vec4 uDryerPos;
uniform vec4 uDryerDir;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vAnatomy;
varying float vStrain;

void main() {
  float youngBlend = uAgeA.x;
  float oldBlend = uAgeA.y;
  float eyelidDroop = uAgeA.w;
  float blink = uStateA.x;
  float squint = uStateA.y;
  float gazePitch = uStateA.z;
  float timeSec = uStateA.w;

  vec3 p = position + aYoungDelta * youngBlend + aOldDelta * oldBlend;
  vec3 n = normal;

  float eyelidSign = aAnatomy.x;
  if (abs(eyelidSign) > 0.001) {
    float side = p.x >= 0.0 ? 1.0 : -1.0;
    vec3 eyeCenter = vec3(side * 0.0315, 0.0172, 0.0728);
    if (eyelidSign > 0.0) {
      float drop = (blink * 0.0088 + squint * 0.0022 + eyelidDroop - gazePitch * 0.002) * eyelidSign;
      p.y -= drop;
      vec3 rel = p - eyeCenter;
      float r = length(rel);
      if (r > 0.005) {
        p = eyeCenter + rel * (max(r, 0.0128) / r);
      }
    } else {
      float rise = (blink * 0.0016 + squint * 0.002 - gazePitch * 0.001) * (-eyelidSign);
      p.y += rise;
    }
  }

  float softness = aAnatomy.y;
  float strain = 0.0;
  if (uPullAnchor.w > 0.01 && softness > 0.01) {
    vec3 dAnchor = p - uPullAnchor.xyz;
    float influence = exp(-dot(dAnchor, dAnchor) / (2.0 * 0.044 * 0.044)) * softness;
    vec3 disp = uPullDelta.xyz * influence;
    p += disp;
    strain = clamp(length(disp) * 75.0, 0.0, 1.0);
    n = normalize(n - disp * 10.0);
  }

  if (uDryerPos.w > 0.01 && softness > 0.05) {
    vec3 toP = p - uDryerPos.xyz;
    float proj = dot(toP, uDryerDir.xyz);
    if (proj > 0.0) {
      vec3 perp = toP - uDryerDir.xyz * proj;
      float cone = exp(-dot(perp, perp) / (2.0 * 0.055 * 0.055));
      float flutter = sin(timeSec * 42.0 + p.y * 90.0) * 0.0012;
      p += uDryerDir.xyz * (cone * softness * (0.0042 + flutter) * uDryerPos.w);
    }
  }

  vec4 worldPos4 = uHeadModel * vec4(p, 1.0);
  vWorldPos = worldPos4.xyz;
  vLocalPos = p;
  vWorldNormal = normalize((uHeadNormal * vec4(n, 0.0)).xyz);
  vUv = uv;
  vAnatomy = aAnatomy;
  vStrain = strain;
  gl_Position = projectionMatrix * viewMatrix * worldPos4;
}
`;

const HEAD_FRAG = `
precision highp float;

uniform sampler2D uSkinLut;
uniform vec4 uCameraPos;
uniform vec4 uAgeA;
uniform vec4 uAgeB;
uniform vec4 uSkinParams;
uniform vec4 uLightIntensity;
uniform vec4 uKeyDir;
uniform vec4 uFillDir;
uniform vec4 uRimDir;
uniform vec4 uStateA;
uniform vec4 uStateB;
uniform vec4 uPullDelta;
uniform vec4 uFlashPos;
uniform vec4 uFlashDir;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec4 vAnatomy;
varying float vStrain;

const float PI = 3.14159265359;

float hash3(vec3 p) {
  vec3 q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float valueNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

float fbm3(vec3 p) {
  float v = 0.0;
  float amp = 0.5;
  vec3 q = p;
  for (int i = 0; i < 3; i++) {
    v += amp * valueNoise3(q);
    q = q * 2.07 + vec3(17.3, 9.1, 23.7);
    amp *= 0.5;
  }
  return v;
}

vec3 sampleSkinLut(float melanin, float blood, float oxy) {
  float mU = clamp(log(clamp(melanin, 0.005, 0.15) / 0.005) / log(0.15 / 0.005), 0.0, 1.0);
  float bV = clamp(log(clamp(blood, 0.001, 0.15) / 0.001) / log(0.15 / 0.001), 0.0, 1.0);
  float oT = clamp((oxy - 0.3) / (0.95 - 0.3), 0.0, 1.0) * 3.0;
  float o0 = floor(oT);
  float o1 = min(3.0, o0 + 1.0);
  float ofrac = oT - o0;

  float insetU = (mU * 62.0 + 1.0) / 64.0;
  float u0 = (o0 + insetU) * 0.25;
  float u1 = (o1 + insetU) * 0.25;
  float vCoord = (bV * 62.0 + 1.0) / 64.0;

  vec3 c0 = texture2D(uSkinLut, vec2(u0, vCoord)).rgb;
  vec3 c1 = texture2D(uSkinLut, vec2(u1, vCoord)).rgb;
  return mix(c0, c1, ofrac);
}

float ggxD(float nDotH, float rough) {
  float a = max(0.04, rough * rough);
  float a2 = a * a;
  float d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-5);
}

float fresnelSchlick(float vDotH, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - vDotH, 0.0, 1.0), 5.0);
}

float revSmooth(float hi, float lo, float x) {
  return 1.0 - smoothstep(lo, hi, x);
}

float sq(float x) {
  return x * x;
}

vec3 evalStudioLight(
  vec3 n,
  vec3 v,
  vec3 l,
  vec3 radiance,
  vec3 albedo,
  float sssMask,
  float roughA,
  float roughB,
  float specWeight,
  float wetLayer,
  float translucency
) {
  float nDotL = dot(n, l);
  float diff = max(0.0, nDotL);

  float wrapR = clamp((nDotL + 0.36 * sssMask) / (1.0 + 0.36 * sssMask), 0.0, 1.0);
  float wrapG = clamp((nDotL + 0.16 * sssMask) / (1.0 + 0.16 * sssMask), 0.0, 1.0);
  float wrapB = clamp((nDotL + 0.07 * sssMask) / (1.0 + 0.07 * sssMask), 0.0, 1.0);
  float scatterBand = smoothstep(-0.32, 0.12, nDotL) * revSmooth(0.5, 0.0, nDotL);
  vec3 sssTint = vec3(0.24, 0.06, 0.025) * scatterBand * sssMask;
  vec3 diffuseTerm = (vec3(wrapR, wrapG, wrapB) + sssTint) * albedo / PI;

  vec3 h = normalize(l + v);
  float nDotH = max(0.0, dot(n, h));
  float vDotH = max(0.0, dot(v, h));
  float f = fresnelSchlick(vDotH, mix(0.024, 0.052, wetLayer));
  float specDual =
    0.26 * ggxD(nDotH, roughA) +
    0.74 * ggxD(nDotH, roughB) +
    wetLayer * 1.9 * ggxD(nDotH, 0.058);
  vec3 specTerm = vec3(f * specDual * 0.11 * specWeight * diff);

  float backWrap = pow(clamp(dot(-l, v) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  vec3 backScatter =
    vec3(0.92, 0.16, 0.05) *
    translucency *
    sssMask *
    backWrap *
    smoothstep(-0.85, 0.2, -nDotL) *
    0.48;

  return radiance * (diffuseTerm + specTerm + backScatter);
}

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
}

void main() {
  int displayMode = int(floor(uLightIntensity.w + 0.5));
  float wrinkleDepth = uAgeA.z;
  float hairSilvering = uAgeB.x;
  float stubbleDensity = uAgeB.y;
  float freckleStrength = uAgeB.z;
  float ageSpotStrength = uAgeB.w;

  vec3 pMm = vLocalPos * 1000.0;
  float absX = abs(pMm.x);
  float yMm = pMm.y;
  float zMm = pMm.z;
  float materialPart = vAnatomy.w;
  float translucency = vAnatomy.z;

  float noseMask = exp(-((absX * absX) / 130.0 + ((yMm + 16.0) * (yMm + 16.0)) / 220.0)) * smoothstep(60.0, 96.0, zMm);
  float foreheadMask = smoothstep(38.0, 62.0, yMm) * revSmooth(106.0, 74.0, yMm) * smoothstep(42.0, 78.0, zMm);
  float neckMask = revSmooth(-98.0, -138.0, yMm);

  float warp = (fbm3(pMm * 0.055) - 0.5) * 4.2;
  float foreheadBreak = smoothstep(0.28, 0.72, valueNoise3(pMm * 0.07 + vec3(2.1, 0.0, 5.3)));
  float foreheadWave = sin((yMm + warp) * 0.58 + sin(pMm.x * 0.08) * 1.1) * 0.5 + 0.5;
  float foreheadCrease = pow(foreheadWave, 8.0) * foreheadMask * revSmooth(54.0, 22.0, absX) * foreheadBreak;
  float frownCrease = exp(-sq(absX - 6.0) / 2.6) * smoothstep(23.0, 29.0, yMm) * revSmooth(46.0, 39.0, yMm) * smoothstep(82.0, 96.0, zMm);
  float crowAngle = atan(yMm - 16.0, absX - 45.5);
  float crowWave = pow(sin(crowAngle * 5.0) * 0.5 + 0.5, 6.0);
  float crowFeet = crowWave * exp(-sq(absX - 52.0) / 50.0 - sq(yMm - 16.0) / 62.0) * smoothstep(48.0, 72.0, zMm);
  float neckLine = pow(sin((yMm + warp * 0.6) * 0.25) * 0.5 + 0.5, 8.0) * neckMask * smoothstep(20.0, 50.0, zMm);
  float totalWrinkle = (foreheadCrease * 0.68 + frownCrease * 0.62 + crowFeet * 0.55 + neckLine * 0.52) * wrinkleDepth;

  float poreA = valueNoise3(pMm * 1.85) - 0.5;
  float poreB = valueNoise3(pMm * 4.1) - 0.5;
  float poreHeight = (poreA * 0.55 + poreB * 0.45) * 0.13 * uSkinParams.w - totalWrinkle * 0.26;

  float sweatZone = (foreheadMask + noseMask * 0.8 + revSmooth(-32.0, -48.0, yMm) * revSmooth(22.0, 0.0, absX) * 0.7);
  float activeWet = clamp(uStateB.x + uStateB.y * sweatZone * 0.78, 0.0, 1.0);
  vec3 dropSlide = pMm + vec3(0.0, uStateA.w * (4.5 + activeWet * 11.0), 0.0);
  float dropBead = smoothstep(0.74, 0.86, valueNoise3(dropSlide * 0.28)) * activeWet;

  vec3 dPx = dFdx(vWorldPos);
  vec3 dPy = dFdy(vWorldPos);
  vec3 poreGrad = dPx * dFdx(poreHeight) + dPy * dFdy(poreHeight);
  vec3 dropGrad = dPx * dFdx(dropBead) + dPy * dFdy(dropBead);

  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(uCameraPos.xyz - vWorldPos);

  if (materialPart > 1.5) {
    float knit = sin(pMm.x * 1.85) * 0.5 + cos(pMm.y * 2.1 + sin(pMm.x * 0.75)) * 0.5;
    float micro = (valueNoise3(pMm * 0.65) - 0.5) * 0.06;
    vec3 clothCol = displayMode == 1
      ? vec3(0.52, 0.51, 0.49)
      : vec3(0.015, 0.016, 0.019) * (1.0 + knit * 0.08 + micro);
    vec3 keyL = normalize(uKeyDir.xyz);
    vec3 fillL = normalize(uFillDir.xyz);
    vec3 rimL = normalize(uRimDir.xyz);
    float sheen = pow(1.0 - max(0.0, dot(n, v)), 4.2) * 0.045;
    vec3 lit =
      clothCol * (0.12 + max(0.0, dot(n, keyL)) * uLightIntensity.x * 0.85 + max(0.0, dot(n, fillL)) * uLightIntensity.y * 0.65) +
      vec3(sheen) * (0.35 + max(0.0, dot(n, rimL)) * uLightIntensity.z * 1.4);

    if (displayMode == 2) {
      lit = clothCol * 1.4;
    } else if (displayMode == 3) {
      float gx = abs(fract(vUv.x * 96.0) - 0.5);
      float gy = abs(fract(vUv.y * 28.0) - 0.5);
      float wire = 1.0 - smoothstep(0.03, 0.075, min(gx, gy));
      lit = mix(vec3(0.02, 0.022, 0.026), vec3(0.6, 0.62, 0.68), wire * 0.75);
    }

    gl_FragColor = vec4(pow(acesFilm(lit * uKeyDir.w), vec3(1.0 / 2.2)), 1.0);
    return;
  }

  float cheekMask = exp(-(((absX - 38.0) * (absX - 38.0)) / 560.0 + ((yMm + 18.0) * (yMm + 18.0)) / 500.0)) * smoothstep(42.0, 82.0, zMm);
  float underEyeMask = exp(-(((absX - 30.5) * (absX - 30.5)) / 170.0 + ((yMm - 8.5) * (yMm - 8.5)) / 34.0)) * smoothstep(60.0, 82.0, zMm);
  float lipMask = clamp(materialPart, 0.0, 1.0);
  float earMask = smoothstep(64.0, 76.0, absX) * smoothstep(-32.0, -5.0, yMm) * revSmooth(35.0, 12.0, yMm);

  float skinMottle = fbm3(pMm * 0.048) - 0.5;
  float melanin = (0.0185 + 0.004 * foreheadMask + 0.006 * neckMask - 0.004 * earMask + skinMottle * 0.0038) * uSkinParams.x;
  float blood = (0.0175 + 0.013 * noseMask + 0.0075 * cheekMask + 0.042 * lipMask + 0.014 * earMask + skinMottle * 0.0028) * uSkinParams.y;
  float oxy = clamp(0.74 - 0.22 * underEyeMask - 0.05 * lipMask + 0.04 * cheekMask, 0.34, 0.94);

  blood *= 1.0 - vStrain * 0.58;
  blood += uPullDelta.w * 0.032 * vAnatomy.y;
  blood += uStateB.z * (0.036 * noseMask + 0.022 * cheekMask + 0.016 * earMask);
  blood += uStateB.w * (0.014 * foreheadMask + 0.012 * cheekMask);

  float freckleMask = smoothstep(0.68, 0.84, valueNoise3(pMm * 0.44)) * (noseMask + cheekMask * 0.85) * freckleStrength;
  melanin += freckleMask * 0.034;

  float spotMask = smoothstep(0.73, 0.87, valueNoise3(pMm * 0.14 + vec3(4.2, 8.7, 1.9))) * (foreheadMask + cheekMask + smoothstep(45.0, 68.0, absX) * 0.55) * ageSpotStrength;
  melanin += spotMask * 0.038;

  vec3 albedo = sampleSkinLut(melanin, blood, oxy);

  float nostrilShadow = exp(-(((absX - 7.1) * (absX - 7.1)) / 9.2 + ((yMm + 25.8) * (yMm + 25.8)) / 5.5)) * smoothstep(94.0, 108.0, zMm);
  float mouthCrease = exp(-((yMm + 54.5) * (yMm + 54.5)) / 1.9) * revSmooth(26.0, 12.0, absX) * smoothstep(78.0, 96.0, zMm);
  float eyeSocketAo = exp(-(((absX - 31.5) * (absX - 31.5)) / 290.0 + ((yMm - 17.2) * (yMm - 17.2)) / 135.0)) * smoothstep(64.0, 82.0, zMm) * 0.28;
  float submentalAo = exp(-((yMm + 110.0) * (yMm + 110.0)) / 240.0) * revSmooth(56.0, 16.0, absX) * smoothstep(22.0, 62.0, zMm) * 0.34;
  float earConchaAo = smoothstep(65.0, 74.0, absX) * exp(-((yMm + 4.0) * (yMm + 4.0)) / 140.0) * smoothstep(-24.0, -2.0, zMm) * 0.32;
  float totalAo = (1.0 - nostrilShadow * 0.86) * (1.0 - mouthCrease * 0.64) * (1.0 - eyeSocketAo) * (1.0 - submentalAo) * (1.0 - earConchaAo);
  albedo *= totalAo;

  n = normalize(n - poreGrad * 14.0);
  albedo *= 1.0 - totalWrinkle * 0.19;

  float browArchY = 31.8 + 3.8 * exp(-sq((absX - 27.5) / 14.0));
  float browUnder = exp(-sq((yMm - browArchY) / 3.4)) * revSmooth(54.0, 44.0, absX) * smoothstep(10.0, 16.0, absX) * smoothstep(68.0, 86.0, zMm);
  if (browUnder > 0.01) {
    vec3 browCol = mix(vec3(0.06, 0.048, 0.036), vec3(0.36, 0.35, 0.34), hairSilvering * 0.5);
    albedo = mix(albedo, browCol, browUnder * 0.38);
  }

  float beardZone =
    revSmooth(-22.0, -38.0, yMm) *
    smoothstep(-108.0, -84.0, yMm) *
    revSmooth(65.0, 32.0, absX) *
    smoothstep(22.0, 62.0, zMm) *
    (1.0 - lipMask * 0.96);
  float stubbleMask = beardZone * revSmooth(-26.0, -42.0, yMm + absX * 0.28) * stubbleDensity;
  if (stubbleMask > 0.01) {
    float follicle = smoothstep(0.54, 0.84, valueNoise3(pMm * 2.8));
    float silverPick = smoothstep(0.40, 0.76, valueNoise3(pMm * 1.2 + vec3(11.0, 3.0, 7.0)));
    vec3 stubbleCol = mix(vec3(0.048, 0.038, 0.030), vec3(0.54, 0.53, 0.51), hairSilvering * silverPick);
    albedo = mix(albedo, stubbleCol, (0.14 + follicle * 0.48) * stubbleMask);
  }

  float hairlineCurve = 73.0 + 13.0 * smoothstep(16.0, 54.0, absX) * smoothstep(0.0, 72.0, zMm) - 62.0 * revSmooth(16.0, -68.0, zMm);
  float scalpMask = smoothstep(hairlineCurve - 7.0, hairlineCurve + 10.0, yMm) * (1.0 - smoothstep(62.0, 70.0, absX) * revSmooth(24.0, 0.0, yMm) * smoothstep(-20.0, 12.0, zMm));
  float templeRecede = smoothstep(22.0, 56.0, absX) * smoothstep(24.0, 74.0, zMm) * revSmooth(112.0, 66.0, yMm);
  float crownThin = smoothstep(100.0, 130.0, yMm) * revSmooth(42.0, -32.0, zMm) * 0.42;
  float hairCoverage = clamp(scalpMask * (1.0 - max(templeRecede, crownThin) * (0.16 + hairSilvering * 0.72)), 0.0, 1.0);
  if (hairCoverage > 0.01) {
    float hairGrain = valueNoise3(vec3(pMm.x * 2.1, pMm.y * 0.9, pMm.z * 2.1));
    float hairFine = valueNoise3(pMm * 4.4);
    float silverMix = smoothstep(0.92 - hairSilvering * 0.88, 1.04 - hairSilvering * 0.48, hairGrain);
    vec3 buzzDark = mix(vec3(0.022, 0.018, 0.015), vec3(0.055, 0.044, 0.034), hairFine);
    vec3 buzzCol = mix(buzzDark, vec3(0.42, 0.41, 0.40), silverMix * hairSilvering);
    float capStrength = hairCoverage * (0.92 - hairSilvering * 0.22) * (0.76 + 0.24 * hairFine);
    albedo = mix(albedo, buzzCol, capStrength);
  }

  if (dropBead > 0.01) {
    n = normalize(n - dropGrad * 28.0);
  }
  albedo *= 1.0 - activeWet * 0.16;

  if (displayMode == 1) {
    albedo = vec3(0.68, 0.67, 0.65) * totalAo;
  } else if (displayMode == 2) {
    gl_FragColor = vec4(pow(acesFilm(albedo * 1.45), vec3(1.0 / 2.2)), 1.0);
    return;
  } else if (displayMode == 3) {
    float gx = abs(fract(vUv.x * 164.0) - 0.5);
    float gy = abs(fract(vUv.y * 144.0) - 0.5);
    float wire = 1.0 - smoothstep(0.035, 0.085, min(gx, gy));
    gl_FragColor = vec4(mix(vec3(0.035, 0.038, 0.045), vec3(0.88, 0.90, 0.94), wire), 1.0);
    return;
  }

  float effectiveSss = displayMode == 1 ? 0.0 : uSkinParams.z * (1.0 - hairCoverage * 0.75);
  float roughA = mix(0.36, 0.11, activeWet);
  float roughB = mix(0.72, 0.24, activeWet);
  float drySpec = mix(0.42, 0.14, hairCoverage);
  float specScale = displayMode == 1 ? 0.22 : (drySpec + activeWet * 1.55 + dropBead * 1.1);

  vec3 keyCol = vec3(1.02, 0.99, 0.96) * uLightIntensity.x * 2.55;
  vec3 fillCol = vec3(0.94, 0.97, 1.04) * uLightIntensity.y * 2.2;
  vec3 rimCol = vec3(1.03, 0.97, 0.90) * uLightIntensity.z * 2.8;

  vec3 color = vec3(0.0);
  color += evalStudioLight(n, v, normalize(uKeyDir.xyz), keyCol, albedo, effectiveSss, roughA, roughB, specScale, activeWet, translucency);
  color += evalStudioLight(n, v, normalize(uFillDir.xyz), fillCol, albedo, effectiveSss, roughA, roughB, specScale * 0.6, activeWet, translucency * 0.4);
  color += evalStudioLight(n, v, normalize(uRimDir.xyz), rimCol, albedo, effectiveSss, roughA, roughB, specScale * 1.1, activeWet, translucency * 1.25);

  float hemi = n.y * 0.5 + 0.5;
  vec3 ambCol = mix(vec3(0.042, 0.040, 0.044), vec3(0.082, 0.085, 0.092), hemi);
  color += albedo * ambCol * totalAo;

  if (uFlashPos.w > 0.01) {
    vec3 toLight = uFlashPos.xyz - vWorldPos;
    float dist = max(0.06, length(toLight));
    vec3 lDir = toLight / dist;
    float spot = smoothstep(0.68, 0.95, dot(-lDir, normalize(uFlashDir.xyz)));
    float atten = spot / (1.0 + dist * dist * 16.0);
    vec3 flashRad = vec3(1.35, 1.05, 0.72) * 3.8 * atten * uFlashPos.w;
    color += evalStudioLight(n, v, lDir, flashRad, albedo, effectiveSss, roughA, roughB, specScale * 1.45, activeWet, translucency * 2.8);

    float earBackGlow =
      translucency *
      effectiveSss *
      uFlashPos.w *
      revSmooth(0.28, 0.04, dist) *
      smoothstep(-0.2, 0.75, dot(-lDir, n) * 0.5 + 0.5);
    color += vec3(1.45, 0.14, 0.03) * earBackGlow * 1.2;
  }

  gl_FragColor = vec4(pow(acesFilm(color * uKeyDir.w), vec3(1.0 / 2.2)), 1.0);
}
`;

const EYE_VERT = `
uniform mat4 uEyeModel;
uniform mat4 uEyeNormal;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;

void main() {
  vec4 wp = uEyeModel * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vLocalPos = position;
  vWorldNormal = normalize((uEyeNormal * vec4(normal, 0.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EYE_FRAG = `
precision highp float;
uniform vec4 uCameraPos;
uniform vec4 uEyeParams;
uniform vec4 uKeyDir;
uniform vec4 uRimDir;
uniform vec4 uFlashPos;
uniform vec4 uFlashDir;
uniform vec4 uLightIntensity;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vWorldNormal;

float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float valueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
}

void main() {
  int displayMode = int(floor(uLightIntensity.w + 0.5));
  float pupilRadius = uEyeParams.x;
  float exposure = uEyeParams.y;
  float blink = uEyeParams.z;

  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(uCameraPos.xyz - vWorldPos);

  if (displayMode == 1) {
    float diff = max(0.0, dot(n, normalize(uKeyDir.xyz)));
    vec3 clay = vec3(0.62, 0.61, 0.59) * (0.15 + diff * 0.9);
    gl_FragColor = vec4(pow(acesFilm(clay * exposure), vec3(1.0 / 2.2)), 1.0);
    return;
  }
  if (displayMode == 3) {
    gl_FragColor = vec4(0.18, 0.2, 0.24, 1.0);
    return;
  }

  vec3 localDir = normalize(vLocalPos);
  float radial = length(localDir.xy);
  float irisEdge = 0.44;
  float pupilEdge = clamp(pupilRadius / 0.0121, 0.10, 0.28);

  float irisMask = (1.0 - smoothstep(irisEdge - 0.025, irisEdge + 0.03, radial)) * step(0.0, localDir.z);
  float angle = atan(localDir.y, localDir.x);
  float radialNorm = clamp((radial - pupilEdge) / max(0.05, irisEdge - pupilEdge), 0.0, 1.0);

  float fibers =
    valueNoise2(vec2(angle * 16.0, radialNorm * 7.0)) * 0.6 +
    valueNoise2(vec2(angle * 34.0 + 3.1, radialNorm * 14.0)) * 0.4;

  float colD = radialNorm - 0.32;
  vec3 irisCol = mix(vec3(0.26, 0.18, 0.08), vec3(0.15, 0.20, 0.13), smoothstep(0.08, 0.52, radialNorm));
  irisCol = mix(irisCol, vec3(0.08, 0.13, 0.12), smoothstep(0.58, 0.95, radialNorm));
  irisCol *= 0.62 + fibers * 0.68 + exp(-(colD * colD) / 0.035) * 0.24;
  irisCol = mix(irisCol, vec3(0.022, 0.030, 0.028), smoothstep(0.72, 0.97, radialNorm) * 0.88);
  irisCol = mix(irisCol, vec3(0.004, 0.004, 0.005), 1.0 - smoothstep(pupilEdge - 0.012, pupilEdge + 0.016, radial));

  float veinMask = smoothstep(0.68, 0.82, valueNoise2(vec2(angle * 9.0, radial * 18.0))) * smoothstep(irisEdge + 0.04, 0.82, radial);
  vec3 scleraTint = mix(vec3(0.76, 0.73, 0.69), vec3(0.70, 0.44, 0.41), veinMask * 0.42 + smoothstep(0.65, 0.95, radial) * 0.25);

  vec3 baseAlbedo = mix(scleraTint, irisCol, irisMask);
  vec3 keyL = normalize(uKeyDir.xyz);
  vec3 rimL = normalize(uRimDir.xyz);

  float lidShadow = 1.0 - smoothstep(-0.18, 0.32, localDir.y - blink * 0.35);
  float diffKey = max(0.0, dot(n, keyL));
  float irisBounce = smoothstep(-0.2, 0.9, dot(normalize(vec3(-localDir.x, -localDir.y, 0.65)), keyL));
  vec3 diffuse = baseAlbedo * (0.12 + mix(diffKey, irisBounce * 0.92, irisMask) * uLightIntensity.x * 1.1) * (0.34 + 0.66 * lidShadow);

  vec3 hKey = normalize(keyL + v);
  float specKey = pow(max(0.0, dot(n, hKey)), 420.0) * 2.6 * uLightIntensity.x;
  float specBroad = pow(max(0.0, dot(n, hKey)), 42.0) * 0.16 * uLightIntensity.x;
  float specRim = pow(max(0.0, dot(n, normalize(rimL + v))), 180.0) * 0.45 * uLightIntensity.z;

  vec3 color = diffuse + vec3(specKey + specBroad + specRim);

  if (uFlashPos.w > 0.01) {
    vec3 toF = uFlashPos.xyz - vWorldPos;
    float dF = max(0.05, length(toF));
    vec3 lF = toF / dF;
    float spot = smoothstep(0.70, 0.95, dot(-lF, normalize(uFlashDir.xyz)));
    float flashCatch = pow(max(0.0, dot(n, normalize(lF + v))), 520.0) * 4.5 * spot * uFlashPos.w / (1.0 + dF * dF * 10.0);
    color += vec3(1.0, 0.88, 0.72) * flashCatch;
  }

  gl_FragColor = vec4(pow(acesFilm(color * exposure), vec3(1.0 / 2.2)), 1.0);
}
`;

const HAIR_VERT = `
attribute vec4 aStrandInfo;

uniform mat4 uHeadModel;
uniform mat4 uHeadNormal;
uniform vec4 uAgeParams;
uniform vec4 uStateA;
uniform vec4 uDryerPos;
uniform vec4 uDryerDir;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vStrandInfo;
varying float vVisible;

void main() {
  float youngBlend = uAgeParams.x;
  float hairlineRecede = uAgeParams.z;
  float blink = uStateA.x;
  float squint = uStateA.y;
  float gazePitch = uStateA.z;
  float timeSec = uStateA.w;

  float t = aStrandInfo.x;
  float strandHash = aStrandInfo.y;
  float recedeThreshold = aStrandInfo.z;
  float regionKind = aStrandInfo.w;

  vec3 p = position * mix(1.0, 0.915, youngBlend);
  float visible = 1.0;
  if (regionKind < 0.5 && recedeThreshold < hairlineRecede) {
    visible = 0.0;
    p = vec3(0.0, 0.03, 0.0);
  }

  if (regionKind > 1.5) {
    p.y -= blink * 0.0094 + squint * 0.0024 - gazePitch * 0.0022;
  }

  if (uDryerPos.w > 0.01 && visible > 0.5 && regionKind < 1.5) {
    vec3 toP = p - uDryerPos.xyz;
    float proj = dot(toP, uDryerDir.xyz);
    if (proj > 0.0) {
      vec3 perp = toP - uDryerDir.xyz * proj;
      float cone = exp(-dot(perp, perp) / (2.0 * 0.075 * 0.075));
      float flutter = sin(timeSec * 52.0 + strandHash * 31.4) * 0.0022;
      float bend = t * t * cone * uDryerPos.w * (0.0085 + flutter);
      p += uDryerDir.xyz * bend + vec3(0.0, bend * 0.3, 0.0);
    }
  }

  vec4 wp = uHeadModel * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize((uHeadNormal * vec4(normal, 0.0)).xyz);
  vStrandInfo = aStrandInfo;
  vVisible = visible;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HAIR_FRAG = `
precision highp float;
uniform vec4 uCameraPos;
uniform vec4 uAgeParams;
uniform vec4 uKeyDir;
uniform vec4 uRimDir;
uniform vec4 uLightIntensity;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vStrandInfo;
varying float vVisible;

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3(0.0), vec3(1.0));
}

void main() {
  if (vVisible < 0.5) discard;
  int displayMode = int(floor(uLightIntensity.w + 0.5));
  if (displayMode == 1 || displayMode == 2) discard;

  if (displayMode == 3) {
    gl_FragColor = vec4(0.42, 0.45, 0.50, 1.0);
    return;
  }

  float silvering = uAgeParams.y;
  float exposure = uAgeParams.w;
  float t = vStrandInfo.x;
  float strandHash = vStrandInfo.y;
  float regionKind = vStrandInfo.w;

  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(uCameraPos.xyz - vWorldPos);
  vec3 keyL = normalize(uKeyDir.xyz);
  vec3 rimL = normalize(uRimDir.xyz);

  bool isLash = regionKind > 1.5;
  bool isBrow = regionKind > 0.5 && regionKind < 1.5;

  vec3 strandBase = mix(vec3(0.020, 0.016, 0.013), vec3(0.052, 0.041, 0.031), strandHash * 0.75);
  float silverPick = smoothstep(1.0 - silvering * 1.08, 1.0 - silvering * 0.65, strandHash);
  float silverFactor = isBrow ? silverPick * silvering * 0.65 : silverPick * silvering;
  vec3 baseCol = isLash ? vec3(0.015, 0.013, 0.012) : mix(strandBase, vec3(0.42, 0.41, 0.40), silverFactor);
  baseCol *= 0.55 + 0.55 * t;

  float diffKey = max(0.0, dot(n, keyL) * 0.65 + 0.35);
  vec3 hKey = normalize(keyL + v);
  float specKajiya = pow(max(0.0, 1.0 - abs(dot(n, hKey) - 0.15)), 18.0) * 0.18 * (0.5 + 0.5 * t);
  float rimBack = pow(clamp(1.0 - max(0.0, dot(n, v)), 0.0, 1.0), 2.5) * max(0.0, dot(n, rimL) * 0.5 + 0.5) * 0.35 * uLightIntensity.z;

  vec3 lit =
    baseCol * (0.16 + diffKey * uLightIntensity.x * 1.25) +
    mix(vec3(0.18, 0.14, 0.10), vec3(0.42, 0.42, 0.44), silverFactor) * (specKajiya + rimBack);

  gl_FragColor = vec4(pow(acesFilm(lit * exposure), vec3(1.0 / 2.2)), 1.0);
}
`;

const PARTICLE_VERT = `
attribute vec4 aInst0;
attribute vec4 aInst1;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
varying vec2 vQuad;
varying float vKind;
varying float vAlpha;

void main() {
  vec3 worldPos = aInst0.xyz + (uCamRight * position.x + uCamUp * position.y) * aInst0.w;
  vQuad = position.xy;
  vKind = aInst1.x;
  vAlpha = aInst1.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const PARTICLE_FRAG = `
precision highp float;
varying vec2 vQuad;
varying float vKind;
varying float vAlpha;

void main() {
  float r = length(vQuad);
  if (r > 1.0 || vAlpha <= 0.004) discard;
  vec3 col = vec3(0.92, 0.96, 1.0);
  float a = 0.0;
  if (vKind < 0.5) {
    float rim = 1.0 - smoothstep(0.55, 1.0, r);
    vec2 g = vQuad - vec2(-0.28, 0.3);
    float glint = exp(-dot(g, g) * 18.0);
    col = mix(vec3(0.68, 0.80, 0.92), vec3(1.0), glint);
    a = rim * (0.45 + glint * 0.55) * vAlpha;
  } else if (vKind < 1.5) {
    col = vec3(0.92, 0.95, 1.0);
    a = (1.0 - smoothstep(0.25, 1.0, r)) * vAlpha;
  } else {
    col = vec3(0.86, 0.90, 0.96);
    a = pow(max(0.0, 1.0 - r * r), 2.2) * vAlpha;
  }
  gl_FragColor = vec4(col, a);
}
`;

export interface MountNobodyWebGLOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: NobodyKnobs;
  initialIsDark: boolean;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onUnavailable: () => void;
}

export function mountNobodyWebGL({
  container,
  canvas,
  initialKnobs,
  initialIsDark,
  onCursorStateChange,
  onUnavailable,
}: MountNobodyWebGLOptions): NobodyRendererHandle {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let knobs: NobodyKnobs = { ...initialKnobs };
  let isDark = initialIsDark;
  let lastTimeMs = 0;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    onUnavailable();
    return {
      setKnobs() {},
      setAppearance() {},
      resetCamera() {},
      splashBurst() {},
      dispose() {},
    };
  }

  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const onContextLost = (e: Event) => {
    e.preventDefault();
    if (!disposed) onUnavailable();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  let reducedMotion = reducedMotionQuery.matches;
  const onReducedMotionChange = () => {
    reducedMotion = reducedMotionQuery.matches;
  };
  reducedMotionQuery.addEventListener("change", onReducedMotionChange);

  const sim = new NobodySimulation();

  const lutData = getSkinReflectanceLut();
  const skinLutTex = new THREE.DataTexture(
    lutData.data,
    lutData.width,
    lutData.height,
    THREE.RGBAFormat,
  );
  skinLutTex.minFilter = THREE.LinearFilter;
  skinLutTex.magFilter = THREE.LinearFilter;
  skinLutTex.wrapS = THREE.ClampToEdgeWrapping;
  skinLutTex.wrapT = THREE.ClampToEdgeWrapping;
  skinLutTex.flipY = false;
  skinLutTex.needsUpdate = true;

  const backdropScene = new THREE.Scene();
  const backdropCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const backdropGeo = new THREE.PlaneGeometry(2, 2);
  const backdropMat = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uParams: { value: new THREE.Vector4(isDark ? 1 : 0, 0, 0, 0) },
      uFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
  });
  backdropScene.add(new THREE.Mesh(backdropGeo, backdropMat));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CAMERA_DEFAULTS.fovDeg,
    1.5,
    0.08,
    12,
  );

  const rawHead = getHeadBustMesh();
  const headGeo = new THREE.BufferGeometry();
  const headPos = new Float32Array(rawHead.vertexCount * 3);
  const headNorm = new Float32Array(rawHead.vertexCount * 3);
  const headUv = new Float32Array(rawHead.vertexCount * 2);
  const headAnatomy = new Float32Array(rawHead.vertexCount * 4);
  const headYoung = new Float32Array(rawHead.vertexCount * 3);
  const headOld = new Float32Array(rawHead.vertexCount * 3);

  for (let i = 0; i < rawHead.vertexCount; i++) {
    const o = i * HEAD_VERTEX_STRIDE;
    headPos[i * 3] = rawHead.vertices[o];
    headPos[i * 3 + 1] = rawHead.vertices[o + 1];
    headPos[i * 3 + 2] = rawHead.vertices[o + 2];
    headNorm[i * 3] = rawHead.vertices[o + 3];
    headNorm[i * 3 + 1] = rawHead.vertices[o + 4];
    headNorm[i * 3 + 2] = rawHead.vertices[o + 5];
    headUv[i * 2] = rawHead.vertices[o + 6];
    headUv[i * 2 + 1] = rawHead.vertices[o + 7];
    headAnatomy[i * 4] = rawHead.vertices[o + 8];
    headAnatomy[i * 4 + 1] = rawHead.vertices[o + 9];
    headAnatomy[i * 4 + 2] = rawHead.vertices[o + 10];
    headAnatomy[i * 4 + 3] = rawHead.vertices[o + 11];
    headYoung[i * 3] = rawHead.vertices[o + 12];
    headYoung[i * 3 + 1] = rawHead.vertices[o + 13];
    headYoung[i * 3 + 2] = rawHead.vertices[o + 14];
    headOld[i * 3] = rawHead.vertices[o + 15];
    headOld[i * 3 + 1] = rawHead.vertices[o + 16];
    headOld[i * 3 + 2] = rawHead.vertices[o + 17];
  }
  headGeo.setAttribute("position", new THREE.BufferAttribute(headPos, 3));
  headGeo.setAttribute("normal", new THREE.BufferAttribute(headNorm, 3));
  headGeo.setAttribute("uv", new THREE.BufferAttribute(headUv, 2));
  headGeo.setAttribute("aAnatomy", new THREE.BufferAttribute(headAnatomy, 4));
  headGeo.setAttribute("aYoungDelta", new THREE.BufferAttribute(headYoung, 3));
  headGeo.setAttribute("aOldDelta", new THREE.BufferAttribute(headOld, 3));
  headGeo.setIndex(new THREE.BufferAttribute(rawHead.indices, 1));

  const headMat = new THREE.ShaderMaterial({
    vertexShader: HEAD_VERT,
    fragmentShader: HEAD_FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      uSkinLut: { value: skinLutTex },
      uHeadModel: { value: new THREE.Matrix4() },
      uHeadNormal: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector4() },
      uAgeA: { value: new THREE.Vector4() },
      uAgeB: { value: new THREE.Vector4() },
      uSkinParams: { value: new THREE.Vector4() },
      uLightIntensity: { value: new THREE.Vector4() },
      uKeyDir: { value: new THREE.Vector4() },
      uFillDir: { value: new THREE.Vector4() },
      uRimDir: { value: new THREE.Vector4() },
      uStateA: { value: new THREE.Vector4() },
      uStateB: { value: new THREE.Vector4() },
      uPullAnchor: { value: new THREE.Vector4() },
      uPullDelta: { value: new THREE.Vector4() },
      uFlashPos: { value: new THREE.Vector4() },
      uFlashDir: { value: new THREE.Vector4() },
      uDryerPos: { value: new THREE.Vector4() },
      uDryerDir: { value: new THREE.Vector4() },
    },
  });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.frustumCulled = false;
  scene.add(headMesh);

  const rawEye = getEyeballMesh();
  const eyeGeo = new THREE.BufferGeometry();
  const eyePos = new Float32Array(rawEye.vertexCount * 3);
  const eyeNorm = new Float32Array(rawEye.vertexCount * 3);
  for (let i = 0; i < rawEye.vertexCount; i++) {
    const o = i * EYE_VERTEX_STRIDE;
    eyePos[i * 3] = rawEye.vertices[o];
    eyePos[i * 3 + 1] = rawEye.vertices[o + 1];
    eyePos[i * 3 + 2] = rawEye.vertices[o + 2];
    eyeNorm[i * 3] = rawEye.vertices[o + 3];
    eyeNorm[i * 3 + 1] = rawEye.vertices[o + 4];
    eyeNorm[i * 3 + 2] = rawEye.vertices[o + 5];
  }
  eyeGeo.setAttribute("position", new THREE.BufferAttribute(eyePos, 3));
  eyeGeo.setAttribute("normal", new THREE.BufferAttribute(eyeNorm, 3));
  eyeGeo.setIndex(new THREE.BufferAttribute(rawEye.indices, 1));

  const makeEyeMat = () =>
    new THREE.ShaderMaterial({
      vertexShader: EYE_VERT,
      fragmentShader: EYE_FRAG,
      uniforms: {
        uEyeModel: { value: new THREE.Matrix4() },
        uEyeNormal: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector4() },
        uEyeParams: { value: new THREE.Vector4() },
        uKeyDir: { value: new THREE.Vector4() },
        uRimDir: { value: new THREE.Vector4() },
        uFlashPos: { value: new THREE.Vector4() },
        uFlashDir: { value: new THREE.Vector4() },
        uLightIntensity: { value: new THREE.Vector4() },
      },
    });
  const leftEyeMat = makeEyeMat();
  const rightEyeMat = makeEyeMat();
  const leftEyeMesh = new THREE.Mesh(eyeGeo, leftEyeMat);
  const rightEyeMesh = new THREE.Mesh(eyeGeo, rightEyeMat);
  leftEyeMesh.frustumCulled = false;
  rightEyeMesh.frustumCulled = false;
  scene.add(leftEyeMesh, rightEyeMesh);

  const rawHair = getHairMesh();
  const hairGeo = new THREE.BufferGeometry();
  const hairPos = new Float32Array(rawHair.vertexCount * 3);
  const hairNorm = new Float32Array(rawHair.vertexCount * 3);
  const hairInfo = new Float32Array(rawHair.vertexCount * 4);
  for (let i = 0; i < rawHair.vertexCount; i++) {
    const o = i * HAIR_VERTEX_STRIDE;
    hairPos[i * 3] = rawHair.vertices[o];
    hairPos[i * 3 + 1] = rawHair.vertices[o + 1];
    hairPos[i * 3 + 2] = rawHair.vertices[o + 2];
    hairNorm[i * 3] = rawHair.vertices[o + 3];
    hairNorm[i * 3 + 1] = rawHair.vertices[o + 4];
    hairNorm[i * 3 + 2] = rawHair.vertices[o + 5];
    hairInfo[i * 4] = rawHair.vertices[o + 6];
    hairInfo[i * 4 + 1] = rawHair.vertices[o + 7];
    hairInfo[i * 4 + 2] = rawHair.vertices[o + 8];
    hairInfo[i * 4 + 3] = rawHair.vertices[o + 9];
  }
  hairGeo.setAttribute("position", new THREE.BufferAttribute(hairPos, 3));
  hairGeo.setAttribute("normal", new THREE.BufferAttribute(hairNorm, 3));
  hairGeo.setAttribute("aStrandInfo", new THREE.BufferAttribute(hairInfo, 4));
  hairGeo.setIndex(new THREE.BufferAttribute(rawHair.indices, 1));

  const hairMat = new THREE.ShaderMaterial({
    vertexShader: HAIR_VERT,
    fragmentShader: HAIR_FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      uHeadModel: { value: new THREE.Matrix4() },
      uHeadNormal: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector4() },
      uAgeParams: { value: new THREE.Vector4() },
      uStateA: { value: new THREE.Vector4() },
      uKeyDir: { value: new THREE.Vector4() },
      uRimDir: { value: new THREE.Vector4() },
      uDryerPos: { value: new THREE.Vector4() },
      uDryerDir: { value: new THREE.Vector4() },
      uLightIntensity: { value: new THREE.Vector4() },
    },
  });
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.frustumCulled = false;
  scene.add(hairMesh);

  const particleQuad = new THREE.PlaneGeometry(2, 2);
  const particleGeo = new THREE.InstancedBufferGeometry();
  particleGeo.index = particleQuad.index;
  particleGeo.attributes.position = particleQuad.attributes.position;
  const inst0Arr = new Float32Array(MAX_PARTICLES * 4);
  const inst1Arr = new Float32Array(MAX_PARTICLES * 4);
  const inst0Attr = new THREE.InstancedBufferAttribute(inst0Arr, 4);
  const inst1Attr = new THREE.InstancedBufferAttribute(inst1Arr, 4);
  particleGeo.setAttribute("aInst0", inst0Attr);
  particleGeo.setAttribute("aInst1", inst1Attr);
  particleGeo.instanceCount = 0;

  const particleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    },
  });
  const particleMesh = new THREE.Mesh(particleGeo, particleMat);
  particleMesh.frustumCulled = false;
  scene.add(particleMesh);

  const headModelArr = new Float32Array(16);
  const headNormArr = new Float32Array(16);
  const leftEyeModelArr = new Float32Array(16);
  const leftEyeNormArr = new Float32Array(16);
  const rightEyeModelArr = new Float32Array(16);
  const rightEyeNormArr = new Float32Array(16);

  const camRightVec = new THREE.Vector3();
  const camUpVec = new THREE.Vector3();
  const camDirVec = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const rayNdc = new THREE.Vector2();

  const syncSize = () => {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  const updateCamera = () => {
    const aspect = Math.max(0.45, camera.aspect);
    const portraitBoost = aspect < 0.9 ? 0.92 / aspect : 1;
    const dist = sim.distance * Math.min(1.85, portraitBoost);
    const cosP = Math.cos(sim.pitch);
    const cx = CAMERA_DEFAULTS.targetX + Math.sin(sim.yaw) * cosP * dist;
    const cy = CAMERA_DEFAULTS.targetY + Math.sin(sim.pitch) * dist;
    const cz = CAMERA_DEFAULTS.targetZ + Math.cos(sim.yaw) * cosP * dist;
    camera.position.set(cx, cy, cz);
    camera.lookAt(
      CAMERA_DEFAULTS.targetX,
      CAMERA_DEFAULTS.targetY,
      CAMERA_DEFAULTS.targetZ,
    );
    camera.updateMatrixWorld();
  };

  const computeWorldRay = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    updateCamera();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    rayNdc.set(ndcX, ndcY);
    raycaster.setFromCamera(rayNdc, camera);
    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;
    return {
      origin: [o.x, o.y, o.z] as [number, number, number],
      dir: normalize3(d.x, d.y, d.z),
      ndcX,
      ndcY,
    };
  };

  const detachPointerControls = attachNobodyPointerControls({
    canvas,
    sim,
    getKnobs: () => knobs,
    computeWorldRay,
    onCursorStateChange,
  });

  const renderFrame = (dt: number) => {
    const snap = sim.step(dt, knobs, reducedMotion);
    updateCamera();

    eulerYxzMatrix(
      snap.headYaw,
      snap.headPitch,
      snap.headRoll,
      0,
      0,
      0,
      1,
      headModelArr,
    );
    eulerYxzMatrix(
      snap.headYaw,
      snap.headPitch,
      snap.headRoll,
      0,
      0,
      0,
      1,
      headNormArr,
    );
    computeEyeTransform(
      1,
      headModelArr,
      headNormArr,
      snap.gazeYaw,
      snap.gazePitch,
      snap.ageMetrics.interpupillaryM,
      snap.ageMetrics.headScale,
      leftEyeModelArr,
      leftEyeNormArr,
    );
    computeEyeTransform(
      -1,
      headModelArr,
      headNormArr,
      snap.gazeYaw,
      snap.gazePitch,
      snap.ageMetrics.interpupillaryM,
      snap.ageMetrics.headScale,
      rightEyeModelArr,
      rightEyeNormArr,
    );

    const lights = computeStudioLightDirs(snap.yaw, snap.pitch);
    const modeIdx = displayModeIndex(knobs.displayMode);

    backdropMat.uniforms.uParams.value.set(
      isDark ? 1 : 0,
      snap.coldFactor,
      snap.heatFactor,
      snap.timeSec,
    );
    backdropMat.uniforms.uFlash.value.set(
      snap.flashlightPos[0] * 3.8,
      snap.flashlightPos[1] * 3.8,
      snap.flashlightPos[2],
      snap.flashlightOn,
    );

    headMat.uniforms.uHeadModel.value.fromArray(headModelArr);
    headMat.uniforms.uHeadNormal.value.fromArray(headNormArr);
    headMat.uniforms.uCameraPos.value.set(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      1,
    );
    headMat.uniforms.uAgeA.value.set(
      snap.ageMetrics.youngBlend,
      snap.ageMetrics.oldBlend,
      snap.ageMetrics.wrinkleDepth,
      snap.ageMetrics.eyelidDroopM,
    );
    headMat.uniforms.uAgeB.value.set(
      snap.ageMetrics.hairSilvering,
      snap.ageMetrics.stubbleDensity,
      snap.ageMetrics.freckleStrength,
      snap.ageMetrics.ageSpotStrength,
    );
    headMat.uniforms.uSkinParams.value.set(
      knobs.melanin,
      knobs.bloodFlush,
      knobs.sssStrength,
      knobs.poreDetail,
    );
    headMat.uniforms.uLightIntensity.value.set(
      knobs.keyIntensity,
      knobs.fillIntensity,
      knobs.rimIntensity,
      modeIdx,
    );
    headMat.uniforms.uKeyDir.value.set(
      lights.key[0],
      lights.key[1],
      lights.key[2],
      knobs.exposure,
    );
    headMat.uniforms.uFillDir.value.set(
      lights.fill[0],
      lights.fill[1],
      lights.fill[2],
      0,
    );
    headMat.uniforms.uRimDir.value.set(
      lights.rim[0],
      lights.rim[1],
      lights.rim[2],
      0,
    );
    headMat.uniforms.uStateA.value.set(
      snap.blink,
      snap.squint,
      snap.gazePitch,
      snap.timeSec,
    );
    headMat.uniforms.uStateB.value.set(
      snap.wetness,
      snap.sweat,
      snap.coldFactor,
      snap.heatFactor,
    );
    headMat.uniforms.uPullAnchor.value.set(
      snap.pullAnchor[0],
      snap.pullAnchor[1],
      snap.pullAnchor[2],
      snap.pullActive,
    );
    headMat.uniforms.uPullDelta.value.set(
      snap.pullDelta[0],
      snap.pullDelta[1],
      snap.pullDelta[2],
      snap.pullFlush,
    );
    headMat.uniforms.uFlashPos.value.set(
      snap.flashlightPos[0],
      snap.flashlightPos[1],
      snap.flashlightPos[2],
      snap.flashlightOn,
    );
    headMat.uniforms.uFlashDir.value.set(
      snap.flashlightDir[0],
      snap.flashlightDir[1],
      snap.flashlightDir[2],
      0,
    );
    headMat.uniforms.uDryerPos.value.set(
      snap.dryerPos[0],
      snap.dryerPos[1],
      snap.dryerPos[2],
      snap.dryerOn,
    );
    headMat.uniforms.uDryerDir.value.set(
      snap.dryerDir[0],
      snap.dryerDir[1],
      snap.dryerDir[2],
      0,
    );

    const syncEye = (
      mat: THREE.ShaderMaterial,
      modelArr: Float32Array,
      normArr: Float32Array,
    ) => {
      mat.uniforms.uEyeModel.value.fromArray(modelArr);
      mat.uniforms.uEyeNormal.value.fromArray(normArr);
      mat.uniforms.uCameraPos.value.set(
        camera.position.x,
        camera.position.y,
        camera.position.z,
        1,
      );
      mat.uniforms.uEyeParams.value.set(
        snap.pupilRadiusM,
        knobs.exposure,
        snap.blink,
        0,
      );
      mat.uniforms.uKeyDir.value.set(
        lights.key[0],
        lights.key[1],
        lights.key[2],
        0,
      );
      mat.uniforms.uRimDir.value.set(
        lights.rim[0],
        lights.rim[1],
        lights.rim[2],
        0,
      );
      mat.uniforms.uFlashPos.value.set(
        snap.flashlightPos[0],
        snap.flashlightPos[1],
        snap.flashlightPos[2],
        snap.flashlightOn,
      );
      mat.uniforms.uFlashDir.value.set(
        snap.flashlightDir[0],
        snap.flashlightDir[1],
        snap.flashlightDir[2],
        0,
      );
      mat.uniforms.uLightIntensity.value.set(
        knobs.keyIntensity,
        knobs.fillIntensity,
        knobs.rimIntensity,
        modeIdx,
      );
    };
    syncEye(leftEyeMat, leftEyeModelArr, leftEyeNormArr);
    syncEye(rightEyeMat, rightEyeModelArr, rightEyeNormArr);

    hairMat.uniforms.uHeadModel.value.fromArray(headModelArr);
    hairMat.uniforms.uHeadNormal.value.fromArray(headNormArr);
    hairMat.uniforms.uCameraPos.value.set(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      1,
    );
    hairMat.uniforms.uAgeParams.value.set(
      snap.ageMetrics.youngBlend,
      snap.ageMetrics.hairSilvering,
      snap.ageMetrics.hairlineRecede,
      knobs.exposure,
    );
    hairMat.uniforms.uStateA.value.set(
      snap.blink,
      snap.squint,
      snap.gazePitch,
      snap.timeSec,
    );
    hairMat.uniforms.uKeyDir.value.set(
      lights.key[0],
      lights.key[1],
      lights.key[2],
      0,
    );
    hairMat.uniforms.uRimDir.value.set(
      lights.rim[0],
      lights.rim[1],
      lights.rim[2],
      0,
    );
    hairMat.uniforms.uDryerPos.value.set(
      snap.dryerPos[0],
      snap.dryerPos[1],
      snap.dryerPos[2],
      snap.dryerOn,
    );
    hairMat.uniforms.uDryerDir.value.set(
      snap.dryerDir[0],
      snap.dryerDir[1],
      snap.dryerDir[2],
      0,
    );
    hairMat.uniforms.uLightIntensity.value.set(
      knobs.keyIntensity,
      knobs.fillIntensity,
      knobs.rimIntensity,
      modeIdx,
    );

    particleGeo.instanceCount = snap.activeParticles;
    if (snap.activeParticles > 0) {
      camera.matrixWorld.extractBasis(camRightVec, camUpVec, camDirVec);
      particleMat.uniforms.uCamRight.value.copy(camRightVec);
      particleMat.uniforms.uCamUp.value.copy(camUpVec);
      for (let i = 0; i < snap.activeParticles; i++) {
        const src = i * PARTICLE_FLOATS;
        const dst = i * 4;
        inst0Arr[dst] = snap.particleData[src];
        inst0Arr[dst + 1] = snap.particleData[src + 1];
        inst0Arr[dst + 2] = snap.particleData[src + 2];
        inst0Arr[dst + 3] = snap.particleData[src + 3];
        inst1Arr[dst] = snap.particleData[src + 4];
        inst1Arr[dst + 1] = snap.particleData[src + 5];
        inst1Arr[dst + 2] = snap.particleData[src + 6];
        inst1Arr[dst + 3] = snap.particleData[src + 7];
      }
      inst0Attr.needsUpdate = true;
      inst1Attr.needsUpdate = true;
    }

    renderer.clear();
    renderer.render(backdropScene, backdropCam);
    renderer.clearDepth();
    renderer.render(scene, camera);
  };

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  };

  const kickLoop = () => {
    if (disposed || !isVisible || rafId !== 0) return;
    lastTimeMs = 0;
    rafId = requestAnimationFrame(tick);
  };

  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      isVisible = Boolean(entry?.isIntersecting);
      if (isVisible) {
        kickLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  syncSize();
  renderFrame(1 / 60);
  kickLoop();

  return {
    setKnobs(next: NobodyKnobs) {
      knobs = { ...next };
    },
    setAppearance(nextDark: boolean) {
      isDark = nextDark;
    },
    resetCamera() {
      sim.resetCamera();
    },
    splashBurst() {
      sim.triggerSplashBurst();
    },
    dispose() {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      detachPointerControls();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      backdropGeo.dispose();
      backdropMat.dispose();
      headGeo.dispose();
      headMat.dispose();
      eyeGeo.dispose();
      leftEyeMat.dispose();
      rightEyeMat.dispose();
      hairGeo.dispose();
      hairMat.dispose();
      particleQuad.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      skinLutTex.dispose();
      renderer.dispose();
    },
  };
}
