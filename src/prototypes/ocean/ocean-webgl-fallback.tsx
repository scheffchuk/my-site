"use client";

import { useEffect, useRef } from "react";
import type { GeoLocation } from "./astronomy";
import {
  computeBaseHorizonHaze,
  computeSunDirection,
  OCEAN_CAMERA_PRESETS,
  OCEAN_CAP_SIZE,
  OCEAN_GRID_SIZE,
  OCEAN_LOOP_MS,
  OCEAN_LOOP_SECONDS,
  resolveOceanSky,
} from "./data";
import { OceanCpuSimulation } from "./ocean-cpu-sim";
import { loadStarAtlasImage } from "./star-atlas";
import type {
  OceanCameraPresetId,
  OceanDebugHandle,
  OceanKnobs,
  OceanSkyMode,
} from "./types";

const VERTEX_SHADER_SRC = `#version 300 es
void main() {
  vec2 pos = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

uniform vec4 uViewport;
uniform vec4 uCamera;
uniform vec4 uBounds;
uniform vec4 uSunDir;
uniform vec4 uHazeFoam;
uniform vec4 uGrading;
uniform vec4 uMoonDir;
uniform vec4 uMoonLight;
uniform vec4 uEqRowX;
uniform vec4 uEqRowY;
uniform vec4 uEqRowZ;
uniform vec4 uNight;

uniform sampler2D tHD0;
uniform sampler2D tSL0;
uniform sampler2D tHD1;
uniform sampler2D tSL1;
uniform sampler2D tLUT;
uniform sampler2D tCap;
uniform sampler2D tBlocks;
uniform sampler2D tStars;

out vec4 fragColor;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;
const float INV_PI = 0.3183099;
const float INV_L0 = 1.0 / 180.0;
const float INV_L1 = 1.0 / 23.0;
const vec3 SKY_ZENITH = vec3(0.012, 0.1101953, 0.42);
const vec3 SKY_HORIZON = vec3(0.20, 0.3595313, 0.5404688);
const vec3 MIE_TINT = vec3(0.50, 0.34375, 0.140625);
const vec3 SUN_RADIANCE = vec3(34.0, 28.0, 20.0);
const vec3 FOAM_BRIGHT = vec3(0.92, 0.95, 0.97);
const vec3 FOAM_SUBMERGED = vec3(0.5625, 0.78125, 0.8125);
const vec3 WATER_DEEP = vec3(0.0018, 0.016, 0.038);
const vec3 WATER_SSS = vec3(0.006, 0.155, 0.165);

const float RG = 6360.0;
const float RT = 6460.0;
const float SUN_ANG_R = 0.004675;
const vec3 RAYLEIGH_SCAT = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const float MIE_SCAT = 3.996e-3;
const float MIE_EXT = 4.40e-3;
const vec3 OZONE_ABS = vec3(0.650e-3, 1.881e-3, 0.085e-3);

vec4 sampleField(sampler2D tex, vec2 pos, float invDomain) {
  return textureLod(tex, pos * invDomain + (0.5 / 256.0), 0.0);
}

vec4 evaluateOceanHeight(vec2 worldXZ) {
  vec4 disp = sampleField(tHD0, worldXZ, INV_L0) + sampleField(tHD1, worldXZ, INV_L1);
  vec2 inv = worldXZ - disp.yz;
  vec4 c0 = sampleField(tHD0, inv, INV_L0);
  vec4 c1 = sampleField(tHD1, inv, INV_L1);
  return vec4(inv, c0.x + c1.x, c0.w * 0.65 + c1.w * 0.85125 - 0.20);
}

vec3 evaluateClassicSky(vec3 dir, vec3 sun) {
  vec3 rad = mix(SKY_ZENITH, SKY_HORIZON, exp(max(dir.y, 0.0) * -3.4));
  float cs = max(dot(dir, sun), 0.0);
  float c2 = cs * cs;
  float c4 = c2 * c2;
  float c8 = c4 * c4;
  float c16 = c8 * c8;
  float c32 = c16 * c16;
  rad += MIE_TINT * (c8 + 2.0 * c32 * c32);

  float s = 1.0 - cs;
  if (s <= 0.02) {
    rad += SUN_RADIANCE * (0.30 * exp(-850.0 * s) + 0.85 * exp(-7500.0 * s));
  }

  if (dir.y > 0.03) {
    float dn = dir.y + 0.14;
    vec2 uv = clamp(
      vec2((dir.x / dn * 0.5 + 3.2) / 6.4, (dir.z / dn * 1.2 + 7.2) / 14.4),
      vec2(0.5 / 256.0),
      vec2(255.5 / 256.0)
    );
    float cf = textureLod(tLUT, uv, 0.0).r;
    float mask = clamp((cf - 0.4592187) * 3.0, 0.0, 1.0) * clamp(dir.y * 3.0, 0.0, 1.0) * 0.5;
    rad = mix(rad, FOAM_BRIGHT, mask);
  }
  return rad;
}

// Fast analytical sea-level transmittance & curved-atmosphere scattering for WebGL2 fallback
vec3 evalTrans(float mu) {
  float m = max(mu, 0.0);
  float airmass = 1.0 / (m + 0.15 * pow(max(m * 57.29578 + 3.885, 0.5), -1.253));
  vec3 od = (RAYLEIGH_SCAT * 8.0 + vec3(MIE_EXT * 1.2) + OZONE_ABS * 15.0) * airmass;
  return exp(-od);
}

vec3 evalAtmoSky(vec3 dir) {
  vec3 sun = uSunDir.xyz;
  float sunEl = sun.y;
  if (sunEl < -0.32) {
    return vec3(0.0);
  }
  vec3 d = normalize(vec3(dir.x, max(dir.y, 0.002), dir.z));
  float airmass = 1.0 / (d.y + 0.045);
  float cosT = dot(d, sun);
  float pR = (3.0 / (16.0 * PI)) * (1.0 + cosT * cosT);
  float g = 0.84;
  float g2 = g * g;
  float pM = (3.0 / (8.0 * PI)) * ((1.0 - g2) * (1.0 + cosT * cosT)) /
    ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-4), 1.5));

  float twi = smoothstep(-0.28, 0.04, sunEl);
  vec3 sunT = evalTrans(max(sunEl, 0.0)) * smoothstep(-0.04, 0.02, sunEl);
  vec3 twiT = vec3(0.75, 0.32, 0.14) * exp(-max(-sunEl, 0.0) * 26.0) * twi;
  vec3 effectiveT = sunT + twiT * 0.25;

  vec3 ext = RAYLEIGH_SCAT * 8.0 + vec3(MIE_EXT * 1.2) + OZONE_ABS * 12.0;
  vec3 viewT = exp(-ext * min(airmass, 22.0));
  vec3 scatter = (RAYLEIGH_SCAT * 8.0 * pR + vec3(MIE_SCAT * 1.2 * pM)) / max(ext, vec3(1e-6));
  vec3 single = effectiveT * scatter * (vec3(1.0) - viewT);
  vec3 multi = vec3(0.015, 0.032, 0.075) * twi * (0.35 + 0.65 * (1.0 - d.y));
  return (single + multi) * uSunDir.w;
}

vec3 evalSunIlluminance() {
  if (uSunDir.y < -0.015) return vec3(0.0);
  return evalTrans(uSunDir.y) * uSunDir.w * smoothstep(-0.015, 0.01, uSunDir.y);
}

vec3 evalMoonIlluminance() {
  if (uMoonDir.y <= 0.0) return vec3(0.0);
  float r = uMoonDir.w;
  float omega = PI * r * r;
  return evalTrans(uMoonDir.y) * (uNight.y * omega * uMoonLight.w);
}

vec3 evalStars(vec3 dir, float pixelAngle, float minLod) {
  if (dir.y <= 0.0 || uNight.x <= 0.0) return vec3(0.0);
  vec3 eq = normalize(vec3(dot(uEqRowX.xyz, dir), dot(uEqRowY.xyz, dir), dot(uEqRowZ.xyz, dir)));
  float ra = atan(eq.z, eq.x);
  float dec = asin(clamp(eq.y, -1.0, 1.0));
  vec2 uv = vec2(fract(0.5 - ra / TWO_PI), clamp(0.5 - dec / PI, 0.0, 1.0));
  float texW = float(textureSize(tStars, 0).x);
  float lod = max(minLod, log2(max(pixelAngle * texW / TWO_PI, 1.0)));
  vec3 atlas = textureLod(tStars, uv, lod).rgb;
  float horizon = smoothstep(0.0, 0.055, dir.y);
  float ext = exp(-0.08 / max(dir.y, 0.04));
  return atlas * (uNight.x * uNight.z * horizon * ext);
}

// Subtle tight optical bloom around the Moon disc for single-pass WebGL2 fallback
vec3 evalMoonOpticalGlow(vec3 dir) {
  if (dir.y <= 0.0 || uMoonDir.y <= -0.02 || uMoonLight.w <= 0.01) return vec3(0.0);
  vec3 center = normalize(uMoonDir.xyz);
  float cosM = max(dot(dir, center), 0.0);
  float s = 1.0 - cosM;
  if (s > 0.012) return vec3(0.0);
  float glow = 0.00045 * exp(-14000.0 * s) + 0.000055 * exp(-2400.0 * s);
  float fade = smoothstep(-0.02, 0.05, uMoonDir.y);
  return evalTrans(max(uMoonDir.y, 0.01)) * vec3(0.92, 0.94, 1.0) * (glow * uMoonLight.w * fade);
}

vec3 evalSunDisc(vec3 dir, float pixelAngle) {
  if (dir.y < -0.015) return vec3(0.0);
  float c = dot(dir, uSunDir.xyz);
  float ang = sqrt(max(2.0 * (1.0 - c), 0.0));
  float pix = max(pixelAngle * 0.75, 0.00001);
  float edge = 1.0 - smoothstep(SUN_ANG_R - pix, SUN_ANG_R + pix, ang);
  if (edge <= 0.0) return vec3(0.0);
  float x = min(ang / SUN_ANG_R, 1.0);
  float mu = sqrt(max(1.0 - x * x, 0.0));
  vec3 limb = vec3(1.0) - vec3(0.397, 0.503, 0.652) * (1.0 - mu);
  float rad = uSunDir.w / (PI * SUN_ANG_R * SUN_ANG_R);
  return rad * limb * edge * evalTrans(max(dir.y, 0.0));
}

vec3 evalNightSkyGlow(vec3 dir) {
  float y = max(dir.y, 0.002);
  float horiz = 0.35 + 0.65 * exp(-y * 3.8);
  vec3 airglow = vec3(0.0000032, 0.0000052, 0.0000090) * (uNight.x * horiz);
  vec3 moonE = evalMoonIlluminance();
  vec3 moonDirUnit = normalize(uMoonDir.xyz);
  float cosM = max(dot(dir, moonDirUnit), 0.0);
  float rayPhase = 0.65 + 0.35 * cosM * cosM;
  vec3 moonRayleigh = moonE * (vec3(0.032, 0.056, 0.105) * rayPhase * horiz);
  return airglow + moonRayleigh;
}

vec3 evaluateAstronomicalSky(vec3 dir, bool withDiscs, float pixelAngle, float starMinLod) {
  vec3 atmo = evalAtmoSky(dir) + evalNightSkyGlow(dir);
  vec3 celestial = evalStars(dir, pixelAngle, starMinLod);
  if (withDiscs) {
    atmo += evalMoonOpticalGlow(dir);
    celestial += evalSunDisc(dir, pixelAngle);
    if (dir.y > 0.0 && uMoonDir.y >= -uMoonDir.w) {
      vec3 center = normalize(uMoonDir.xyz);
      float cosine = clamp(dot(dir, center), -1.0, 1.0);
      float angle = sqrt(max(2.0 * (1.0 - cosine), 0.0));
      float radius = max(uMoonDir.w, 0.00001);
      float aa = max(pixelAngle * 0.65, 0.000001);
      float cov = 1.0 - smoothstep(radius - aa, radius + aa, angle);
      if (cov > 0.0) {
        vec3 tangent = (dir - center * cosine) / sin(radius);
        vec3 discN = normalize(tangent - center * sqrt(max(1.0 - dot(tangent, tangent), 0.0)));
        float inc = max(dot(discN, normalize(uMoonLight.xyz)), 0.0);
        float em = max(dot(discN, -center), 0.001);
        float lit = clamp((2.0 * inc) / max(inc + em, 0.001), 0.0, 1.0);
        float earthshine = uNight.w * (1.0 - uMoonLight.w);
        vec3 moonRad = evalTrans(max(dir.y, 0.001)) *
          (vec3(0.92, 0.94, 1.0) * uNight.y * lit + vec3(0.55, 0.65, 0.9) * earthshine);
        celestial = celestial * (1.0 - cov) + moonRad * cov;
      }
    }
  }
  return atmo + celestial;
}

float lambdaSmithIso(vec3 w, float sig2) {
  float xz2 = max(dot(w.xz, w.xz), 1e-8);
  float cotT = w.y * inversesqrt(xz2);
  float a = max(cotT, 1e-3) / sqrt(2.0 * max(sig2, 1e-7));
  if (a >= 1.6) return 0.0;
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}

float gaussianGlitter(vec3 viewDir, vec3 lightDir, vec2 slope, float sig2) {
  if (lightDir.y <= 0.0) return 0.0;
  vec3 hvRaw = viewDir + lightDir;
  vec3 hv = hvRaw * inversesqrt(max(dot(hvRaw, hvRaw), 1e-12));
  vec2 hs = -hv.xz / max(hv.y, 1e-3);
  vec2 dsl = hs - slope;
  float s2 = max(sig2, 1e-5);
  float pdf = exp(-0.5 * dot(dsl, dsl) / s2) / (TWO_PI * s2);
  float hy2 = hv.y * hv.y;
  float dm = pdf / max(hy2 * hy2, 1e-6);
  float g = 1.0 / (1.0 + lambdaSmithIso(viewDir, s2) + lambdaSmithIso(lightDir, s2));
  float omt = 1.0 - clamp(dot(viewDir, hv), 0.0, 1.0);
  float omt2 = omt * omt;
  float fh = 0.02 + 0.98 * omt2 * omt2 * omt;
  return (fh * dm * g) / (4.0 * max(viewDir.y, 0.02));
}

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agx(vec3 v) {
  mat3 m = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  float minEv = -12.47393;
  float maxEv = 4.026069;
  vec3 x = m * max(v, vec3(1e-10));
  x = clamp(log2(x), vec3(minEv), vec3(maxEv));
  x = (x - minEv) / (maxEv - minEv);
  return agxContrast(x);
}

vec3 agxEotf(vec3 v) {
  mat3 mi = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  return mi * v;
}

vec3 agxLook(vec3 v, float sat, float power) {
  float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  vec3 p = pow(max(v, vec3(0.0)), vec3(power));
  return l + sat * (p - l);
}

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float ggxTerm(vec3 normal, vec3 viewDir, vec3 lightDir, float alpha2, float nv, float F) {
  float nl = max(dot(normal, lightDir), 0.0);
  if (nl <= 0.0) return 0.0;
  vec3 H = normalize(lightDir + viewDir);
  float nh = max(dot(normal, H), 0.0);
  float dg = (alpha2 - 1.0) * nh * nh + 1.0;
  float ndf = (alpha2 * INV_PI) / (dg * dg);
  float gl = sqrt(nl * nl * (1.0 - alpha2) + alpha2) + nl;
  float gv = sqrt(nv * nv * (1.0 - alpha2) + alpha2) + nv;
  return (ndf / (gl * gv)) * nl * F;
}

void main() {
  float width = uViewport.x;
  float height = uViewport.y;
  float aspect = width / height;
  float refDim = width < height ? width * pow(height / width, 0.42) : height;

  float screenY = height - gl_FragCoord.y;
  float px = (floor(gl_FragCoord.x) - 0.5 * width) / refDim;
  float py = (0.5 * height - floor(screenY)) / refDim;

  float camY = uCamera.x;
  float pitchSin = uCamera.y;
  float pitchCos = uCamera.z;
  float focal = uCamera.w;
  bool isAstro = uGrading.y >= 0.5;
  float pixelAngle = 1.0 / max(refDim * focal, 1.0);

  vec3 rayRaw;
  if (isAstro) {
    float camLocalY = py * pitchCos + focal * pitchSin;
    float camLocalZ = focal * pitchCos - py * pitchSin;
    float sinH = uGrading.z;
    float cosH = uGrading.w;
    rayRaw = vec3(px * cosH + camLocalZ * sinH, camLocalY, px * sinH - camLocalZ * cosH);
  } else {
    rayRaw = vec3(px, py * pitchCos + focal * pitchSin, focal * pitchCos - py * pitchSin);
    if (aspect < 1.0) {
      float yaw = (1.0 - max(aspect, 0.42)) * 0.16;
      float cy = cos(yaw);
      float sy = sin(yaw);
      rayRaw = vec3(rayRaw.x * cy + rayRaw.z * sy, rayRaw.y, -rayRaw.x * sy + rayRaw.z * cy);
    }
  }

  vec3 rayDir = normalize(rayRaw);
  vec3 viewDir = -rayDir;
  vec3 sun = uSunDir.xyz;
  float globalMaxH = uBounds.x;
  float globalMinH = uBounds.y;

  vec3 color;

  if (rayDir.y > 0.03 || (rayDir.y >= 0.0 && camY > globalMaxH)) {
    color = isAstro
      ? evaluateAstronomicalSky(rayDir, true, pixelAngle, 0.0)
      : evaluateClassicSky(rayDir, sun);
  } else {
    float tLow = 0.0;
    float tHigh = 0.25;
    bool hit = false;

    if (-rayDir.y > 0.03) {
      float ceilH = max(5.5, globalMaxH);
      tHigh = max(0.25, (camY - ceilH) / -rayDir.y);
      tLow = tHigh;
    }

    for (int step = 0; step < 400; step++) {
      if (tHigh >= 3600.0) break;
      float rayY = tHigh * rayDir.y + camY;
      if (rayY <= globalMaxH) {
        if (rayY < globalMinH) {
          hit = true;
          break;
        }
        vec2 worldXZ = tHigh * rayDir.xz;
        int cx = int(worldXZ.x * (256.0 * INV_L0) + 65536.0);
        int cz = int(worldXZ.y * (256.0 * INV_L0) + 65536.0);
        ivec2 bCoord = ivec2((cx >> 3) & 31, (cz >> 3) & 31);
        vec2 blk = texelFetch(tBlocks, bCoord, 0).xy;
        if (rayY <= blk.x) {
          if (rayY < blk.y || rayY <= evaluateOceanHeight(worldXZ).z) {
            hit = true;
            break;
          }
        }
      }
      tLow = tHigh;
      tHigh += tHigh * 0.016 + 0.14;
    }

    if (!hit && rayDir.y >= 0.0) {
      color = isAstro
        ? evaluateAstronomicalSky(rayDir, true, pixelAngle, 0.0)
        : evaluateClassicSky(rayDir, sun);
    } else {
      vec4 surf;
      if (!hit) {
        tHigh = min(camY / -rayDir.y, 3600.0);
        surf = evaluateOceanHeight(tHigh * rayDir.xz);
      } else {
        for (int iter = 0; iter < 7; iter++) {
          float tMid = (tLow + tHigh) * 0.5;
          surf = evaluateOceanHeight(tMid * rayDir.xz);
          if (tMid * rayDir.y + camY > surf.z) tLow = tMid;
          else tHigh = tMid;
        }
      }

      vec2 q = surf.xy;
      vec2 s0 = sampleField(tSL0, q, INV_L0).xy;
      vec2 s1 = sampleField(tSL1, q, INV_L1).xy;
      float att = exp(-tHigh * 0.0025);
      vec3 normal = vec3(s0.x + s1.x * att, 1.0, s0.y + s1.y * att);

      if (tHigh < 80.0) {
        float e1 = exp(-tHigh * 0.028);
        float sh = uViewport.w;
        vec2 c1 = textureLod(tCap, (q * 4.6 + vec2(sh, sh)) * (1.0 / 16.0) + (0.5 / 128.0), 0.0).xy;
        vec2 c2 = textureLod(tCap, (q * 13.0 + vec2(-sh, sh)) * (1.0 / 16.0) + (0.5 / 128.0), 0.0).zw;
        normal.x += c1.x * (e1 * 0.45) + c2.x * (e1 * e1 * 0.42);
        normal.z += c1.y * (e1 * 0.45) + c2.y * (e1 * e1 * 0.42);
      }

      normal = normalize(normal);

      float nv = max(dot(normal, viewDir), 0.0018);
      float omt = 1.0 - nv;
      float omt2 = omt * omt;
      float F = 0.0204 + 0.9796 * omt2 * omt2 * omt;
      float nl = max(dot(normal, sun), 0.0);

      vec3 R = 2.0 * nv * normal - viewDir;
      float occ = max(clamp(R.y * 3.0 + 0.35, 0.0, 1.0), 0.35);
      R.y = max(R.y, 0.0018);
      vec3 reflUnit = normalize(R);

      float hz = 1.0 - exp(-tHigh * 0.0018);
      float rgh = 0.010 + hz * 0.036;
      float a2 = rgh * rgh;

      if (isAstro) {
        float pixelWorld = (tHigh * pixelAngle) / max(viewDir.y, 0.045);
        float aaVar = clamp(pixelWorld * pixelWorld * 0.00018, 0.0, 0.022);
        float sig2 = 0.0028 + 0.0042 * smoothstep(25.0, 480.0, tHigh) + aaVar;
        float sig = sqrt(sig2);

        vec3 vh = normalize(vec3(viewDir.x, 0.0, viewDir.z) + vec3(1e-5, 0.0, 0.0));
        float aV = max(viewDir.y, 1e-3) / max(sqrt(max(1.0 - viewDir.y * viewDir.y, 1e-6)), 1e-3) / (1.4142 * max(sig, 1e-3));
        float tilt = 0.32 * sig * (1.0 - smoothstep(0.0, 2.5, aV));
        vec3 nV = normalize(normal + vh * tilt);
        vec3 reflAstro = reflect(-viewDir, nV);
        reflAstro.y = abs(reflAstro.y) * 0.4 + max(reflAstro.y, 0.0) * 0.6;
        reflAstro = normalize(reflAstro);

        vec3 nF = normalize(mix(normal, vec3(0.0, 1.0, 0.0), 0.42));
        float omtF = 1.0 - max(dot(nF, viewDir), 0.0);
        float omtF2 = omtF * omtF;
        float frAstro = 0.02 + 0.98 * omtF2 * omtF2 * omtF;

        float reflStarLod = clamp(6.5 + sig * 18.0, 6.5, 10.0);
        vec3 reflSky = evaluateAstronomicalSky(reflAstro, false, pixelAngle * 4.0, reflStarLod);

        vec3 sunE = evalSunIlluminance();
        vec3 moonE = evalMoonIlluminance();
        vec3 skyUp = evaluateAstronomicalSky(vec3(0.0, 1.0, 0.0), false, 0.25, 9.0);
        vec3 skyHemi =
          skyUp * 0.55 +
          evalAtmoSky(normalize(vec3(0.94, 0.34, 0.0))) * 0.225 +
          evalAtmoSky(normalize(vec3(-0.94, 0.34, 0.0))) * 0.225;

        vec3 moonDirUnit = normalize(uMoonDir.xyz);
        vec3 waterBodyCol = vec3(0.016, 0.080, 0.096);
        vec3 sssCol = vec3(0.035, 0.120, 0.085);

        vec3 body =
          waterBodyCol *
          (skyHemi * 1.6 + (sunE * max(sun.y, 0.0) + moonE * max(moonDirUnit.y, 0.0)) * 0.8);
        float crest = clamp((surf.z - 0.05) / 0.9, 0.0, 1.0);
        float toSun = max(dot(sun, -viewDir), 0.0);
        float thin = pow(clamp(0.5 - 0.5 * dot(sun, normal), 0.0, 1.0), 3.0);
        float k1 = 2.6 * crest * crest * pow(toSun, 4.0) * thin * exp(-tHigh / 600.0);
        body += sssCol * sunE * k1;

        vec2 waveSlope = vec2(-normal.x / max(normal.y, 0.05), -normal.z / max(normal.y, 0.05));
        vec3 sunSpec = sunE * gaussianGlitter(viewDir, sun, waveSlope, sig2);
        vec3 moonSpec = moonE * gaussianGlitter(viewDir, moonDirUnit, waveSlope, sig2);

        color = body * (1.0 - frAstro) + reflSky * frAstro + sunSpec + moonSpec;

        float fb = clamp((0.85125 - surf.w) * 1.9 * uHazeFoam.w, 0.0, 1.0);
        if (fb > 0.03) {
          float flo = textureLod(tLUT, q * (2.15 / 16.0), 0.0).g;
          float fhi = textureLod(tLUT, (q * 9.0 + vec2(3.0, 1.75)) * (1.0 / 16.0), 0.0).g;
          float lc = 1.0 - abs(2.0 * fhi - 1.0);
          float dn = clamp((0.45 * flo + 0.60 * fhi * lc + 1.35 * fb - 0.625) * 2.25, 0.0, 1.0) *
            (0.25 + 0.75 * lc) * exp(-tHigh * 0.0012);
          vec3 foamAmb = skyHemi * 1.0 + skyUp * 0.3;
          vec3 foamAmbN = mix(foamAmb, vec3(dot(foamAmb, vec3(0.2126, 0.7152, 0.0722))), 0.85);
          float moonNl = max(dot(normal, moonDirUnit), 0.0);
          vec3 foamAlb = vec3(0.82, 0.87, 0.92) * (0.78 + 0.30 * fhi);
          vec3 lit = foamAlb * (sunE * (nl * 0.159) + moonE * (moonNl * 0.318) + foamAmbN * 1.45);
          color = mix(color, lit, dn * 0.92);
        }

        vec3 fogExt = max(vec3(1.02e-5, 1.80e-5, 3.75e-5), vec3(1.1e-4));
        vec3 fogT = exp(-fogExt * tHigh);
        vec3 horizDir = normalize(vec3(rayDir.x, 0.002, rayDir.z));
        vec3 fogCol = evalAtmoSky(horizDir) + skyHemi * (0.15 * uNight.x);
        color = color * fogT + fogCol * (1.0 - fogT);
      } else {
        color = evaluateClassicSky(reflUnit, sun) * (occ * F);
        float cr = clamp((surf.z + 0.5) * 0.30, 0.0, 1.0);
        float vd = max(-dot(normalize(normal * 0.45 + sun), viewDir), 0.0);
        float sss = (vd * vd * vd * 1.8 + nl * 0.08) * (cr * cr * cr);
        color += (WATER_SSS * sss + WATER_DEEP * (nl * 0.65 + 0.35)) * (1.0 - F);
        color += SUN_RADIANCE * ggxTerm(normal, viewDir, sun, a2, nv, F);

        float fb = clamp((0.85125 - surf.w) * 1.9 * uHazeFoam.w, 0.0, 1.0);
        if (fb > 0.03) {
          float flo = textureLod(tLUT, q * (2.15 / 16.0), 0.0).g;
          float fhi = textureLod(tLUT, (q * 9.0 + vec2(3.0, 1.75)) * (1.0 / 16.0), 0.0).g;
          float lc = 1.0 - abs(2.0 * fhi - 1.0);
          float dn = clamp((0.45 * flo + 0.60 * fhi * lc + 1.35 * fb - 0.625) * 2.25, 0.0, 1.0) *
            (0.25 + 0.75 * lc) * exp(-tHigh * 0.0012);
          vec3 lit = (SUN_RADIANCE * (nl * 0.042) + SKY_HORIZON * 0.90 + vec3(0.18, 0.22, 0.26)) *
            (0.6875 + 0.3125 * fhi);
          color = mix(color, mix(FOAM_SUBMERGED, FOAM_BRIGHT, dn) * lit, dn);
        }

        float hcs = max(dot(normalize(vec3(rayDir.x, 0.0018, rayDir.z)), sun), 0.0);
        float hc2 = hcs * hcs;
        float hc4 = hc2 * hc2;
        float hc8 = hc4 * hc4;
        float hc16 = hc8 * hc8;
        float hc32 = hc16 * hc16;
        color = mix(color, uHazeFoam.xyz + MIE_TINT * (hc8 + 2.0 * hc32 * hc32), hz);
      }
    }
  }

  if (isAstro) {
    vec3 c = max(color, vec3(0.0)) * uGrading.x;
    vec2 uvScreen = vec2(gl_FragCoord.x / max(width, 1.0), screenY / max(height, 1.0));
    vec2 vd = (uvScreen - 0.5) * vec2(width / max(height, 1.0), 1.0);
    c *= 1.0 - 0.10 * dot(vd, vd);
    c *= vec3(0.81, 1.0, 1.19);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(lum), smoothstep(0.7, 6.0, lum) * 0.55);
    vec3 o = agx(c);
    o = agxLook(o, 1.05, 1.06);
    o = agxEotf(o);
    float n = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy * 1.37 + 17.0) - 1.0;
    o += n / 255.0;
    fragColor = vec4(clamp(o, vec3(0.0), vec3(1.0)), 1.0);
    return;
  }

  vec3 exposed = color * uGrading.x;
  vec3 mapped = clamp(
    (exposed * (2.51 * exposed + 0.03)) / (exposed * (2.43 * exposed + 0.59) + 0.14),
    vec3(0.0),
    vec3(1.0)
  );
  fragColor = vec4(1.138 * sqrt(mapped) - 0.138 * mapped, 1.0);
}
`;

interface OceanWebGLFallbackProps {
  knobs: OceanKnobs;
  paused: boolean;
  isDark: boolean;
  location: GeoLocation;
  onReady: (handle: OceanDebugHandle) => void;
  onUnavailable: () => void;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createHalfFloatTex(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  linear: boolean,
  data: Uint16Array | null,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    linear ? gl.LINEAR : gl.NEAREST,
  );
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MAG_FILTER,
    linear ? gl.LINEAR : gl.NEAREST,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA16F,
    width,
    height,
    0,
    gl.RGBA,
    gl.HALF_FLOAT,
    data,
  );
  return tex;
}

export function OceanWebGLFallback({
  knobs,
  paused,
  isDark,
  location,
  onReady,
  onUnavailable,
}: OceanWebGLFallbackProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const knobsRef = useRef(knobs);
  const pausedRef = useRef(paused);
  const isDarkRef = useRef(isDark);
  const locationRef = useRef(location);
  const onReadyRef = useRef(onReady);
  const onUnavailableRef = useRef(onUnavailable);
  const rerenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    knobsRef.current = knobs;
    pausedRef.current = paused;
    isDarkRef.current = isDark;
    locationRef.current = location;
    onReadyRef.current = onReady;
    onUnavailableRef.current = onUnavailable;
    rerenderRef.current?.();
  }, [knobs, paused, isDark, location, onReady, onUnavailable]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      onUnavailableRef.current();
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      onUnavailableRef.current();
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      onUnavailableRef.current();
      return;
    }

    const vao = gl.createVertexArray();
    const sim = new OceanCpuSimulation();

    const tHD0 = createHalfFloatTex(
      gl,
      OCEAN_GRID_SIZE,
      OCEAN_GRID_SIZE,
      true,
      null,
    );
    const tSL0 = createHalfFloatTex(
      gl,
      OCEAN_GRID_SIZE,
      OCEAN_GRID_SIZE,
      true,
      null,
    );
    const tHD1 = createHalfFloatTex(
      gl,
      OCEAN_GRID_SIZE,
      OCEAN_GRID_SIZE,
      true,
      null,
    );
    const tSL1 = createHalfFloatTex(
      gl,
      OCEAN_GRID_SIZE,
      OCEAN_GRID_SIZE,
      true,
      null,
    );
    const tLUT = createHalfFloatTex(
      gl,
      OCEAN_GRID_SIZE,
      OCEAN_GRID_SIZE,
      true,
      sim.lutHalf,
    );
    const tCap = createHalfFloatTex(
      gl,
      OCEAN_CAP_SIZE,
      OCEAN_CAP_SIZE,
      true,
      sim.capHalf,
    );
    const tBlocks = createHalfFloatTex(gl, 32, 32, false, null);

    // 1x1 black placeholder sRGB star texture, upgraded when NASA 4K WebP loads
    const tStars = gl.createTexture();
    if (tStars) {
      gl.bindTexture(gl.TEXTURE_2D, tStars);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.SRGB8_ALPHA8,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 255]),
      );
    }

    if (
      !vao ||
      !tHD0 ||
      !tSL0 ||
      !tHD1 ||
      !tSL1 ||
      !tLUT ||
      !tCap ||
      !tBlocks ||
      !tStars
    ) {
      onUnavailableRef.current();
      return;
    }

    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, "tHD0"), 0);
    gl.uniform1i(gl.getUniformLocation(program, "tSL0"), 1);
    gl.uniform1i(gl.getUniformLocation(program, "tHD1"), 2);
    gl.uniform1i(gl.getUniformLocation(program, "tSL1"), 3);
    gl.uniform1i(gl.getUniformLocation(program, "tLUT"), 4);
    gl.uniform1i(gl.getUniformLocation(program, "tCap"), 5);
    gl.uniform1i(gl.getUniformLocation(program, "tBlocks"), 6);
    gl.uniform1i(gl.getUniformLocation(program, "tStars"), 7);

    const uViewport = gl.getUniformLocation(program, "uViewport");
    const uCamera = gl.getUniformLocation(program, "uCamera");
    const uBounds = gl.getUniformLocation(program, "uBounds");
    const uSunDir = gl.getUniformLocation(program, "uSunDir");
    const uHazeFoam = gl.getUniformLocation(program, "uHazeFoam");
    const uGrading = gl.getUniformLocation(program, "uGrading");
    const uMoonDir = gl.getUniformLocation(program, "uMoonDir");
    const uMoonLight = gl.getUniformLocation(program, "uMoonLight");
    const uEqRowX = gl.getUniformLocation(program, "uEqRowX");
    const uEqRowY = gl.getUniformLocation(program, "uEqRowY");
    const uEqRowZ = gl.getUniformLocation(program, "uEqRowZ");
    const uNight = gl.getUniformLocation(program, "uNight");

    const baseHaze = computeBaseHorizonHaze();

    let disposed = false;
    let isVisible = true;
    let rafId = 0;
    let simTimeMs = 0;
    let prevNow = 0;
    let width = 640;
    let height = 400;
    let fpsFrames = 0;
    let fpsMark = performance.now();
    let liveFps = 60;
    let starAtlasReady = false;

    const uploadHalf = (
      unit: number,
      tex: WebGLTexture,
      w: number,
      h: number,
      data: Uint16Array,
    ) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        w,
        h,
        gl.RGBA,
        gl.HALF_FLOAT,
        data,
      );
    };

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(
        64,
        Math.round((rect.width || window.innerWidth) * dpr) & ~1,
      );
      const nextH = Math.max(
        64,
        Math.round((rect.height || window.innerHeight) * dpr) & ~1,
      );
      width = nextW;
      height = nextH;
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
    };

    const drawAt = (
      timeMs: number,
      cameraOverride?: OceanCameraPresetId,
      skyOverride?: Exclude<OceanSkyMode, "auto">,
    ) => {
      if (disposed) return;
      const k = knobsRef.current;
      const loc = locationRef.current;
      const wrappedMs =
        ((timeMs % OCEAN_LOOP_MS) + OCEAN_LOOP_MS) % OCEAN_LOOP_MS;
      const timeSec = wrappedMs / 1000;
      sim.step(timeSec, k.windSpeed, k.waveHeight, k.choppiness);

      const resolved = resolveOceanSky(
        k,
        isDarkRef.current,
        new Date(),
        loc,
        skyOverride,
      );
      const { celestial } = resolved;
      const sunVec = resolved.isAstronomical
        ? celestial.moon.sunDirection
        : computeSunDirection(k.sunElevation, k.sunAzimuth);

      uploadHalf(0, tHD0, OCEAN_GRID_SIZE, OCEAN_GRID_SIZE, sim.hd0Half);
      uploadHalf(1, tSL0, OCEAN_GRID_SIZE, OCEAN_GRID_SIZE, sim.sl0Half);
      uploadHalf(2, tHD1, OCEAN_GRID_SIZE, OCEAN_GRID_SIZE, sim.hd1Half);
      uploadHalf(3, tSL1, OCEAN_GRID_SIZE, OCEAN_GRID_SIZE, sim.sl1Half);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, tLUT);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, tCap);
      uploadHalf(6, tBlocks, 32, 32, sim.blockBoundsHalf);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, tStars);

      const cam = OCEAN_CAMERA_PRESETS[cameraOverride ?? k.camera];
      const capShift = 16.0 * ((((timeSec / OCEAN_LOOP_SECONDS) % 1) + 1) % 1);
      const pitchLift = resolved.isAstronomical
        ? resolved.celestial.isNight
          ? 0.14
          : 0.06
        : 0;
      const adjPitch = Math.atan2(cam.pitchSin, cam.pitchCos) + pitchLift;
      const focal = resolved.isAstronomical ? cam.focal * 0.72 : cam.focal;

      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.uniform4f(uViewport, width, height, timeSec, capShift);
      gl.uniform4f(
        uCamera,
        cam.height,
        Math.sin(adjPitch),
        Math.cos(adjPitch),
        focal,
      );
      gl.uniform4f(uBounds, sim.globalMaxH, sim.globalMinH, 0, 0);
      gl.uniform4f(
        uSunDir,
        sunVec[0],
        sunVec[1],
        sunVec[2],
        resolved.sunIlluminanceScale,
      );
      gl.uniform4f(uHazeFoam, baseHaze[0], baseHaze[1], baseHaze[2], k.foam);
      gl.uniform4f(
        uGrading,
        resolved.exposure,
        resolved.isAstronomical ? 1 : 0,
        Math.sin(resolved.headingRad),
        Math.cos(resolved.headingRad),
      );
      gl.uniform4f(
        uMoonDir,
        celestial.moon.moonDirection[0],
        celestial.moon.moonDirection[1],
        celestial.moon.moonDirection[2],
        celestial.moon.angularRadiusRad,
      );
      gl.uniform4f(
        uMoonLight,
        celestial.moon.illuminationDirection[0],
        celestial.moon.illuminationDirection[1],
        celestial.moon.illuminationDirection[2],
        celestial.moon.illuminatedFraction,
      );
      gl.uniform4f(
        uEqRowX,
        celestial.eqRowX[0],
        celestial.eqRowX[1],
        celestial.eqRowX[2],
        0,
      );
      gl.uniform4f(
        uEqRowY,
        celestial.eqRowY[0],
        celestial.eqRowY[1],
        celestial.eqRowY[2],
        0,
      );
      gl.uniform4f(
        uEqRowZ,
        celestial.eqRowZ[0],
        celestial.eqRowZ[1],
        celestial.eqRowZ[2],
        0,
      );
      gl.uniform4f(
        uNight,
        celestial.starVisibility,
        celestial.moonSurfaceRadiance,
        resolved.starRadianceScale,
        celestial.earthshineScale,
      );

      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };

    // Load NASA 2020 4K star atlas asynchronously and generate mipmaps
    void loadStarAtlasImage()
      .then((img) => {
        if (disposed) return;
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, tStars);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.SRGB8_ALPHA8,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          img,
        );
        gl.generateMipmap(gl.TEXTURE_2D);
        starAtlasReady = true;
        drawAt(simTimeMs);
      })
      .catch(() => {
        // Keep placeholder if offline
      });

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || !isVisible) return;
      if (!pausedRef.current) {
        if (prevNow > 0) {
          const dt = Math.min(now - prevNow, 100);
          simTimeMs =
            (((simTimeMs + dt * knobsRef.current.speed) % OCEAN_LOOP_MS) +
              OCEAN_LOOP_MS) %
            OCEAN_LOOP_MS;
        }
        prevNow = now;
        drawAt(simTimeMs);
        fpsFrames += 1;
        const elapsed = now - fpsMark;
        if (elapsed >= 500) {
          liveFps = (fpsFrames * 1000) / elapsed;
          fpsFrames = 0;
          fpsMark = now;
        }
        rafId = requestAnimationFrame(tick);
      } else {
        prevNow = 0;
      }
    };

    const kick = () => {
      if (disposed || !isVisible) return;
      if (!pausedRef.current && rafId === 0) {
        prevNow = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    rerenderRef.current = () => {
      drawAt(simTimeMs);
      if (!pausedRef.current) {
        kick();
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (!disposed) {
        onUnavailableRef.current();
      }
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const ro = new ResizeObserver(() => {
      syncCanvasSize();
      drawAt(simTimeMs);
    });
    ro.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
        if (isVisible) {
          drawAt(simTimeMs);
          kick();
        } else if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 },
    );
    io.observe(container);

    syncCanvasSize();
    drawAt(simTimeMs);
    onReadyRef.current({
      ready: true,
      backend: "webgl",
      get width() {
        return width;
      },
      get height() {
        return height;
      },
      get fps() {
        return liveFps;
      },
      get timeMs() {
        return simTimeMs;
      },
      get camera() {
        return knobsRef.current.camera;
      },
      get skyMode() {
        return knobsRef.current.skyMode;
      },
      get starAtlasReady() {
        return starAtlasReady;
      },
      renderAt: async (timeMs, camera) => {
        simTimeMs = ((timeMs % OCEAN_LOOP_MS) + OCEAN_LOOP_MS) % OCEAN_LOOP_MS;
        drawAt(simTimeMs, camera);
      },
      capturePngDataUrl: async (w, h, timeMs, camera, skyOverride) => {
        const prevW = width;
        const prevH = height;
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        drawAt(timeMs, camera, skyOverride);
        const dataUrl = canvas.toDataURL("image/png");
        width = prevW;
        height = prevH;
        canvas.width = prevW;
        canvas.height = prevH;
        drawAt(simTimeMs);
        return dataUrl;
      },
    });
    kick();

    return () => {
      disposed = true;
      rerenderRef.current = null;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      gl.deleteTexture(tHD0);
      gl.deleteTexture(tSL0);
      gl.deleteTexture(tHD1);
      gl.deleteTexture(tSL1);
      gl.deleteTexture(tLUT);
      gl.deleteTexture(tCap);
      gl.deleteTexture(tBlocks);
      gl.deleteTexture(tStars);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 h-full w-full">
      <canvas
        ref={canvasRef}
        data-agent-native-node-id="ocean-canvas"
        data-agent-native-layer-name="Ocean WebGL Canvas"
        aria-label="Real-time FFT ocean simulation (WebGL2 fallback)"
        className="block h-full w-full"
      />
    </div>
  );
}
