struct SceneUniforms {
  viewProj: mat4x4f,
  lightViewProj: mat4x4f,
  headMatrix: mat4x4f,
  cameraPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  ageWeights: vec4f,
  keyCenter: vec4f,
  keyHalfU: vec4f,
  keyHalfV: vec4f,
  keyRad: vec4f,
  fillCenter: vec4f,
  fillHalfU: vec4f,
  fillHalfV: vec4f,
  fillRad: vec4f,
  rimCenter: vec4f,
  rimHalfU: vec4f,
  rimHalfV: vec4f,
  rimRad: vec4f,
  flashPos: vec4f,
  flashDir: vec4f,
  dryerPos: vec4f,
  dryerDir: vec4f,
  skinParams: vec4f,
  envParams: vec4f,
  renderParams: vec4f,
  shirtScale: vec4f,
  shirtOffset: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var shadowTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) norm: vec3f,
  @location(2) uv: vec2f,
  @location(3) d8Rib: vec4f,
};

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) uv: vec2f,
  @location(3) isRib: f32,
  @location(4) lightClip: vec4f,
};

const PI: f32 = 3.14159265;

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(123.34, 456.21));
  let r = q + dot(q, q + 45.32);
  return fract(r.x * r.y);
}

fn valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x),
    mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x),
    u.y
  );
}

fn studioBackdrop(origin: vec3f, rayDir: vec3f) -> vec3f {
  let focusPt = vec3f(0.0, -0.01, 0.05);
  let t = (dot(focusPt - origin, S.camFwd.xyz) + 1.5) / max(dot(rayDir, S.camFwd.xyz), 0.05);
  let q = origin + t * rayDir - focusPt;
  let r = (vec2f(dot(q, S.camRight.xyz), dot(q, S.camUp.xyz)) - vec2f(0.44, -0.144)) / vec2f(0.74, 0.50);
  let darkCol = vec3f(0.974, 1.0, 1.091) * (0.0164 + 0.0309 * exp(-dot(r, r)));
  let flashDim = 1.0 - 0.80 * S.flashPos.w;
  let lightBoost = mix(1.45, 1.0, S.camFwd.w);
  let baseCol = darkCol * lightBoost * flashDim;
  let coldTint = mix(vec3f(1.0), vec3f(0.92, 0.97, 1.12), S.envParams.z * 0.55);
  let heatTint = mix(vec3f(1.0), vec3f(1.08, 0.97, 0.90), S.envParams.w * 0.45);
  return baseCol * coldTint * heatTint;
}

fn sampleShadow(lightClip: vec4f) -> f32 {
  let ndc = lightClip.xyz / lightClip.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) {
    return 1.0;
  }
  let texel = 1.0 / 1024.0;
  var vis = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let d = textureSampleLevel(shadowTex, linSamp, uv + vec2f(f32(dx), f32(dy)) * texel * 1.8, 0.0).r;
      vis += select(0.0, 1.0, ndc.z - 0.0025 <= d);
    }
  }
  return vis / 9.0;
}

fn rectIrradiance(center: vec3f, halfU: vec3f, halfV: vec3f, P: vec3f, N: vec3f) -> f32 {
  let toL = center - P;
  let dist2 = max(dot(toL, toL), 0.04);
  let L = toL * inverseSqrt(dist2);
  let nL = normalize(cross(halfV, halfU));
  let area = 4.0 * length(halfU) * length(halfV);
  let ndl = max(dot(N, L), 0.0);
  let wrap = max((dot(N, L) + 0.25) / 1.25, 0.0);
  let facing = max(dot(-L, nL), 0.15);
  return (0.85 * ndl + 0.15 * wrap) * facing * area / dist2;
}

@vertex
fn vs_main(in: VsIn) -> VsOut {
  let childW = S.shirtScale.w;
  let breathe = S.shirtOffset.w;
  let pScaled = in.pos * S.shirtScale.xyz + S.shirtOffset.xyz + childW * in.d8Rib.xyz;
  let chestMask = smoothstep(-0.14, -0.26, pScaled.y);
  var p = pScaled;
  p.y += breathe * 0.0028 * chestMask;
  p.z += breathe * 0.0026 * chestMask;

  var n = normalize(in.norm / S.shirtScale.xyz);
  p += n * (0.0024 * smoothstep(-0.13, -0.175, pScaled.y));

  if (S.dryerPos.w > 0.5) {
    let toP = p - S.dryerPos.xyz;
    let dist = length(toP);
    let cone = smoothstep(0.32, 0.04, dist) * smoothstep(0.15, 0.85, dot(normalize(toP), S.dryerDir.xyz));
    let wave = sin(p.x * 52.0 - p.y * 44.0 - S.camUp.w * 26.0) * 0.0026 * cone * chestMask;
    p += n * wave;
  }

  let wp = (S.headMatrix * vec4f(p, 1.0)).xyz;
  let wn = normalize((S.headMatrix * vec4f(n, 0.0)).xyz);

  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.worldNorm = wn;
  out.uv = in.uv;
  out.isRib = in.d8Rib.w;
  out.lightClip = S.lightViewProj * vec4f(wp, 1.0);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N0 = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let displayMode = u32(S.renderParams.x);

  let dp1 = dpdx(in.worldPos);
  let dp2 = dpdy(in.worldPos);
  let duv1 = dpdx(in.uv);
  let duv2 = dpdy(in.uv);
  let det = duv1.x * duv2.y - duv1.y * duv2.x;
  let invDet = select(0.0, 1.0 / det, abs(det) > 1e-10);
  let T = normalize((dp1 * duv2.y - dp2 * duv1.y) * invDet - N0 * dot(N0, (dp1 * duv2.y - dp2 * duv1.y) * invDet) + vec3f(1e-6, 0.0, 0.0));
  let B = normalize(cross(N0, T));

  let ribFreq = select(260.0, 118.0, in.isRib > 0.5);
  let knitX = sin(in.uv.x * ribFreq * 2.0 * PI);
  let knitY = sin(in.uv.y * 190.0 * 2.0 * PI + 0.5 * knitX);
  let knitNoise = valueNoise(in.uv * vec2f(140.0, 95.0)) - 0.5;
  let ribAmp = select(0.055, 0.14, in.isRib > 0.5);
  let N = normalize(N0 - T * (knitX * ribAmp + knitNoise * 0.06) - B * (knitY * 0.035));

  let wet = S.envParams.x * smoothstep(-0.28, -0.14, in.worldPos.y) * 0.7;
  let baseAlbedo = vec3f(0.017, 0.018, 0.020)
    * (1.0 + 0.10 * knitNoise + 0.06 * knitX * select(0.35, 1.0, in.isRib > 0.5))
    * mix(1.0, 0.52, wet);
  let clayAlbedo = vec3f(0.32, 0.30, 0.28);
  let albedo = select(baseAlbedo, clayAlbedo, displayMode == 1u);

  if (displayMode == 2u) {
    return vec4f(baseAlbedo * 3.0, 1.0);
  }
  if (displayMode == 3u) {
    let grid = abs(fract(in.uv * vec2f(160.0, 48.0) - 0.5));
    let wire = 1.0 - smoothstep(0.0, 0.08, min(grid.x, grid.y));
    return vec4f(mix(vec3f(0.02), vec3f(0.38, 0.52, 0.65), wire), 1.0);
  }

  let shadow = mix(0.28, 1.0, sampleShadow(in.lightClip));
  let eKey = S.keyRad.rgb * rectIrradiance(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N) * shadow;
  let eFill = S.fillRad.rgb * rectIrradiance(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N);
  let eRim = S.rimRad.rgb * rectIrradiance(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N);

  var eFlash = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = max(dot(toF, toF), 0.01);
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.62, 0.94, dot(-fL, S.flashDir.xyz));
    eFlash = vec3f(1.25, 1.18, 1.06) * spot * max(dot(N, fL), 0.0) * 0.45 / fDist2;
  }

  let ambient = vec3f(0.028, 0.029, 0.032) * (1.0 - 0.78 * S.flashPos.w);
  let totalE = eKey + eFill + eRim + eFlash + ambient;

  let nv = max(dot(N, V), 0.04);
  let sheenF = pow(1.0 - nv, 3.2);
  let lKey = normalize(S.keyCenter.xyz - in.worldPos);
  let lRim = normalize(S.rimCenter.xyz - in.worldPos);
  let hKey = normalize(lKey + V);
  let hRim = normalize(lRim + V);
  let sheenKey = pow(max(1.0 - dot(N, hKey) * dot(N, hKey), 0.001), 1.6) * max(dot(N, lKey), 0.0) * shadow;
  let sheenRim = pow(max(1.0 - dot(N, hRim) * dot(N, hRim), 0.001), 1.6) * max(dot(N, lRim), 0.0);

  let sheenCol = vec3f(0.038, 0.040, 0.044) * mix(1.0, 0.35, wet);
  var col = (albedo / PI) * totalE
    + sheenCol * (sheenKey * S.keyRad.rgb * 0.14 + sheenRim * S.rimRad.rgb * 0.35 + ambient * sheenF * 0.65);

  let bottomFade = smoothstep(-0.34, -0.22, in.worldPos.y);
  let bg = studioBackdrop(S.cameraPos.xyz, normalize(in.worldPos - S.cameraPos.xyz));
  col = mix(bg, col, bottomFade);

  return vec4f(col, 1.0);
}
