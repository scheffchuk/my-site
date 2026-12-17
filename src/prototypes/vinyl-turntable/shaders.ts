import { vecNormalize } from "./mesh-builders";

export const KEY_LIGHT_DIR = vecNormalize([-0.38, 0.3, 0.87]);
const RIM_LIGHT_DIR = vecNormalize([0.55, 0.78, 0.3]);
const FILL_LIGHT_DIR = vecNormalize([0.3, -0.8, 0.5]);
const STRIP_LIGHT_DIR = vecNormalize([-0.92, -0.1, 0.38]);

const toGlslVec3 = (v: readonly [number, number, number]) =>
  `vec3(${v.map((c) => c.toFixed(5)).join(", ")})`;

const STUDIO_COMMON_GLSL = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

uniform sampler2DShadow uShadowMap;
uniform mat4 uLightViewProj;
uniform vec3 uCameraPos;
uniform vec4 uStrobeLamp;
uniform float uStudioLight;

const vec3 LIGHT_KEY = ${toGlslVec3(KEY_LIGHT_DIR)};
const vec3 LIGHT_FILL = ${toGlslVec3(FILL_LIGHT_DIR)};
const vec3 LIGHT_RIM = ${toGlslVec3(RIM_LIGHT_DIR)};
const vec3 LIGHT_STRIP = ${toGlslVec3(STRIP_LIGHT_DIR)};

const vec3 KEY_RADIANCE = vec3(2.5, 2.38, 2.2);
const vec3 RIM_RADIANCE = vec3(0.55, 0.62, 0.75);
const vec3 FILL_RADIANCE = vec3(0.05, 0.05, 0.06);

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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
  vec3 darkRoom = vec3(0.010, 0.010, 0.013) + 0.022 * smoothstep(-0.3, 0.7, refl.z);
  vec3 lightRoom = vec3(0.24, 0.245, 0.25) + 0.22 * smoothstep(-0.2, 0.8, refl.z);
  vec3 envCol = mix(darkRoom, lightRoom, uStudioLight);
  envCol += 7.0 * energy * softboxResponse(refl, LIGHT_KEY, vec3(1.0, 0.0, 0.0), vec2(0.55, 0.30), soft) * vec3(1.0, 0.95, 0.88);
  envCol += 3.0 * energy * softboxResponse(refl, LIGHT_STRIP, vec3(0.0, 1.0, 0.0), vec2(0.60, 0.07), soft) * vec3(0.80, 0.88, 1.0);
  envCol += 4.0 * energy * softboxResponse(refl, LIGHT_RIM, vec3(0.0, 0.0, 1.0), vec2(0.34, 0.10), soft) * vec3(0.85, 0.92, 1.0);
  return envCol;
}

float sampleShadowPcf(vec3 worldPos, vec3 normal) {
  vec4 clip = uLightViewProj * vec4(worldPos + normal * 0.0012, 1.0);
  vec3 coord = clip.xyz / clip.w * 0.5 + 0.5;
  if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0 || coord.z > 1.0) return 1.0;
  float acc = 0.0;
  float texel = 1.4 / 2048.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      acc += texture(uShadowMap, vec3(coord.xy + vec2(float(i), float(j)) * texel, coord.z - 0.0009));
    }
  }
  return acc / 9.0;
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

vec3 shadeStudioSurface(vec3 P, vec3 N, vec3 albedo, float roughness, float metallic, float ao) {
  vec3 V = normalize(uCameraPos - P);
  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 diff = albedo * (1.0 - metallic);
  float sh = sampleShadowPcf(P, N);
  float ndv = max(dot(N, V), 1e-3);

  vec3 fillRad = mix(FILL_RADIANCE, vec3(0.28, 0.285, 0.30), uStudioLight);
  vec3 col = evalGgxBrdf(N, V, LIGHT_KEY, F0, diff, roughness) * KEY_RADIANCE * sh * keyPoolFalloff(P)
    + evalGgxBrdf(N, V, LIGHT_RIM, F0, diff, roughness) * RIM_RADIANCE * ao
    + evalGgxBrdf(N, V, LIGHT_FILL, F0, diff, roughness) * fillRad * ao;

  vec3 lampVec = uStrobeLamp.xyz - P;
  float lampDist = length(lampVec);
  col += evalGgxBrdf(N, V, lampVec / max(lampDist, 1e-5), F0, diff, max(roughness, 0.3))
    * vec3(1.0, 0.10, 0.04) * uStrobeLamp.w * 1.6 / (1.0 + (lampDist * lampDist) / 0.0012);

  vec3 fresnel = F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(1.0 - ndv, 5.0);
  float ambientDiff = mix(0.015, 0.18, uStudioLight);
  return col
    + sampleStudioEnv(reflect(-V, N), roughness) * fresnel * ao * (0.45 + 0.55 * sh)
    + diff * ambientDiff * ao;
}

vec3 acesTonemap(vec3 hdr) {
  vec3 mapped = clamp((hdr * (2.51 * hdr + 0.03)) / (hdr * (2.43 * hdr + 0.59) + 0.14), 0.0, 1.0);
  return pow(mapped, vec3(1.0 / 2.2)) + (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;

export const DECK_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec3 vObjPos;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vWorldNorm = mat3(uModel) * aNormal;
  vObjPos = aPosition;
  gl_Position = uViewProj * world;
}
`;

export const SHADOW_FRAGMENT_SHADER = `#version 300 es
precision mediump float;
void main() {}
`;

// uSurfaceMode: 0 plain, 1 lathe-brushed metal, 2 top deck plate, 3 strobe-dot platter, 5 table surface
export const DECK_FRAGMENT_SHADER =
  STUDIO_COMMON_GLSL +
  `
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec3 vObjPos;

out vec4 fragColor;

uniform mat4 uModel;
uniform vec3 uAlbedo;
uniform vec3 uEmissive;
uniform float uRoughness;
uniform float uMetallic;
uniform int uSurfaceMode;
uniform vec2 uPivotXY;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 alb = uAlbedo;
  float rough = uRoughness;
  float metal = uMetallic;
  float ao = 1.0;

  float radial = length(vObjPos.xy);
  float px = fwidth(vObjPos.x) + fwidth(vObjPos.y) + fwidth(vObjPos.z);

  if (uSurfaceMode == 1 || uSurfaceMode == 3) {
    float grain = hash21(vec2(floor(radial * 5000.0), 3.0)) - 0.5;
    float fade = 1.0 - smoothstep(1e-4, 6e-4, px);
    if (abs(N.z) > 0.5) {
      vec3 brushDir = mat3(uModel) * vec3(vObjPos.xy / max(radial, 1e-4), 0.0);
      N = normalize(N + brushDir * grain * 0.10 * fade);
      rough += grain * 0.10 * fade;
    }
  }

  if (uSurfaceMode == 3 && radial > 0.160 && abs(N.z) < 0.4) {
    float row = clamp(floor((vObjPos.z + 0.0200) / 0.003125), 0.0, 3.0);
    float dotsInRow = 180.0 - 6.0 * row;
    float angFrac = fract((atan(vObjPos.y, vObjPos.x) / 6.2831853) * dotsInRow) - 0.5;
    float zFrac = fract((vObjPos.z + 0.0200) / 0.003125) - 0.5;
    vec2 cell = vec2((angFrac * 1.0336) / dotsInRow, zFrac * 0.003125);
    float dotMask = 1.0 - smoothstep(0.0008, 0.0010 + px, length(cell));
    alb = mix(vec3(0.02), vec3(0.80, 0.80, 0.82), dotMask);
    rough = mix(0.5, 0.22, dotMask);
  }

  if (uSurfaceMode == 2 && N.z > 0.5) {
    alb *= 0.88 + 0.24 * hash21(floor(vWorldPos.xy * 2500.0)) * (1.0 - smoothstep(2e-4, 1e-3, px));
    ao *= mix(0.35, 1.0, smoothstep(0.163, 0.205, length(vWorldPos.xy)))
      * mix(0.45, 1.0, smoothstep(0.028, 0.060, length(vWorldPos.xy - uPivotXY)));
  }

  if (uSurfaceMode == 5) {
    vec2 q = abs(vWorldPos.xy - vec2(0.0425, 0.0)) - vec2(0.2275, 0.19);
    float distPlinth = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    ao *= mix(0.15, 1.0, smoothstep(-0.01, 0.07, distPlinth));
    alb *= 0.9 + 0.2 * hash21(floor(vWorldPos.xy * 900.0)) * (1.0 - smoothstep(5e-4, 3e-3, px));
  }

  vec3 lit = shadeStudioSurface(vWorldPos, N, alb, clamp(rough, 0.06, 1.0), metal, ao) + uEmissive;
  fragColor = vec4(acesTonemap(lit), 1.0);
}
`;

export const DISC_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform vec3 uWarpHarmonics[3];

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vDiscXY;

void main() {
  float r = length(aPosition.xy);
  float phi = atan(aPosition.y, aPosition.x);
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

  vec2 er = aPosition.xy / max(r, 1e-5);
  vec2 ep = vec2(-er.y, er.x);
  vec3 localNorm = normalize(vec3(-dzDr * er - (dzDphi / max(r, 1e-3)) * ep, 1.0));

  vec4 world = uModel * vec4(aPosition.xy, z, 1.0);
  vWorldPos = world.xyz;
  vWorldNorm = mat3(uModel) * localNorm;
  vDiscXY = aPosition.xy;
  gl_Position = uViewProj * world;
}
`;

export const DISC_FRAGMENT_SHADER =
  STUDIO_COMMON_GLSL +
  `
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vDiscXY;

out vec4 fragColor;

uniform mat4 uModel;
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
uniform float uColorBlend;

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
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 tangentWorld = normalize(mat3(uModel) * vec3(-sin(phi), cos(phi), 0.0));

  float px = fwidth(vDiscXY.x) + fwidth(vDiscXY.y);
  float sh = sampleShadowPcf(vWorldPos, N);
  float keyFactor = sh * keyPoolFalloff(vWorldPos);

  vec3 col;
  if (r < 0.050) {
    vec3 texLabel = texture(uLabelTex, vDiscXY / 0.1 + 0.5).rgb;
    col = shadeStudioSurface(vWorldPos, N, texLabel * texLabel, 0.75, 0.0, 1.0);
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

    float modAmp = texture(uModulationTex, vec2(fract(turnFrac), (revIdx + floor(turnFrac) + 0.5) / uModRows)).r;
    float sigma = 0.014 + 0.085 * modAmp;

    // Classic jet-black PVC vs colored translucent vinyl pressing
    vec3 coloredBody = uVinylColor * (0.20 + 0.16 * modAmp);
    vec3 grooveBase = mix(vec3(0.0016) + modAmp * 0.003, coloredBody * (0.14 + 0.86 * keyFactor) + coloredBody * 0.08, uColorBlend);
    vec3 groove = grooveBase;

    for (int i = 0; i < 3; i++) {
      vec3 L = i == 0 ? LIGHT_KEY : (i == 1 ? LIGHT_RIM : LIGHT_STRIP);
      vec3 H = normalize(L + V);
      vec3 lc = i == 0 ? KEY_RADIANCE * keyFactor : (i == 1 ? RIM_RADIANCE * 1.6 : vec3(0.5, 0.56, 0.66));
      float th = dot(tangentWorld, H);
      float aniso = exp((-th * th) / (2.0 * sigma * sigma)) * (0.0085 / sigma) * (0.3 + 0.7 * max(dot(N, H), 0.0));
      vec3 iridescence = vec3(0.72, 0.70, 0.67) + 0.28 * cos(6.2832 * (th * 9.0 + r * 55.0 + vec3(0.0, 0.33, 0.67)));
      vec3 streakTint = mix(iridescence, mix(iridescence, normalize(uVinylColor + vec3(0.18)) * 1.15, 0.42), uColorBlend);
      groove += aniso * lc * streakTint;
    }

    // Subtle colored subsurface scatter inside modulated grooves
    groove += uColorBlend * uVinylColor * (0.06 + 0.12 * modAmp) * (0.35 + 0.65 * keyFactor);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 landDiff = mix(vec3(0.002), uVinylColor * 0.26, uColorBlend);
    vec3 landAmbient = mix(vec3(0.0012), uVinylColor * (0.045 + 0.05 * uStudioLight), uColorBlend);
    vec3 land = landAmbient
      + sampleStudioEnv(reflect(-V, N), 0.07) * (0.045 + 0.955 * fresnel) * (0.5 + 0.5 * sh)
      + evalGgxBrdf(N, V, LIGHT_KEY, vec3(0.045), landDiff, 0.12) * KEY_RADIANCE * keyFactor
      + uColorBlend * evalGgxBrdf(N, V, LIGHT_RIM, vec3(0.045), landDiff * 0.6, 0.18) * RIM_RADIANCE;

    col = mix(land, groove, coverage);

    for (int i = 0; i < uScratchCount; i++) {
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

  fragColor = vec4(acesTonemap(col), 1.0);
}
`;
