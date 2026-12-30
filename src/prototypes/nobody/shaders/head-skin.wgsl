struct HeadLiveVert {
  posStrain: vec4f,
  normFlush: vec4f,
  uvMeta: vec4f,
  localPos: vec4f,
};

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
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> headIndices: array<u32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var skinAlbedoTex: texture_2d_array<f32>;
@group(0) @binding(5) var skinDetailTex: texture_2d_array<f32>;
@group(0) @binding(6) var hairRootTex: texture_2d<f32>;
@group(0) @binding(7) var ltcTex: texture_2d<f32>;
@group(0) @binding(8) var shadowTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) uv: vec2f,
  @location(3) phys: vec4f,
  @location(4) localPos: vec3f,
  @location(5) lightClip: vec4f,
  @location(6) bary: vec3f,
};

const PI: f32 = 3.14159265;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let vIdx = headIndices[vid];
  let v = liveVerts[vIdx];
  let corner = vid % 3u;
  let bary = select(
    select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), corner == 1u),
    vec3f(1.0, 0.0, 0.0),
    corner == 0u
  );
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(v.posStrain.xyz, 1.0);
  out.worldPos = v.posStrain.xyz;
  out.worldNorm = v.normFlush.xyz;
  out.uv = v.uvMeta.xy;
  out.phys = vec4f(v.posStrain.w, v.normFlush.w, v.uvMeta.z, v.localPos.w);
  out.localPos = v.localPos.xyz;
  out.lightClip = S.lightViewProj * vec4f(v.posStrain.xyz, 1.0);
  out.bary = bary;
  return out;
}

fn edgeK(x: f32) -> f32 {
  let y = abs(x);
  let p = (0.8543985 + (0.4965155 + 0.0145206 * y) * y)
    / (3.4175940 + (4.1616724 + y) * y);
  return select(0.5 * inverseSqrt(max(1.0 - x * x, 1e-7)) - p, p, x > 0.0);
}

fn edgeN(a: vec3f, b: vec3f, n: vec3f) -> f32 {
  return dot(cross(a, b), n) * edgeK(dot(a, b));
}

struct Horizon {
  t: f32,
  enter: vec3f,
  exit: vec3f,
};

fn clipEdge(a: vec3f, za: f32, b: vec3f, zb: f32, n: vec3f, h: ptr<function, Horizon>) {
  if (za <= 0.0 && zb <= 0.0) {
    return;
  }
  var p = a;
  var q = b;
  if (za <= 0.0 || zb <= 0.0) {
    let m = normalize(a * abs(zb) + b * abs(za));
    if (za <= 0.0) {
      p = m;
      (*h).enter = m;
    } else {
      q = m;
      (*h).exit = m;
    }
  }
  (*h).t += edgeN(p, q, n);
}

fn quadCosineIntegral(n: vec3f, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> f32 {
  let z = vec4f(dot(n, a), dot(n, b), dot(n, c), dot(n, d));
  if (all(z <= vec4f(0.0))) {
    return 0.0;
  }
  if (all(z > vec4f(0.0))) {
    return max(0.0, edgeN(a, b, n) + edgeN(b, c, n) + edgeN(c, d, n) + edgeN(d, a, n));
  }
  var h = Horizon(0.0, vec3f(0.0), vec3f(0.0));
  clipEdge(a, z.x, b, z.y, n, &h);
  clipEdge(b, z.y, c, z.z, n, &h);
  clipEdge(c, z.z, d, z.w, n, &h);
  clipEdge(d, z.w, a, z.x, n, &h);
  return max(0.0, h.t + edgeN(h.exit, h.enter, n));
}

fn softboxDiffuse(center: vec3f, halfU: vec3f, halfV: vec3f, P: vec3f, N: vec3f) -> f32 {
  let m = center - P;
  let u = halfU;
  let v = halfV;
  let p = 0.55 * u;
  let q = 0.55 * v;
  let outer = quadCosineIntegral(
    N,
    normalize(m - u - v),
    normalize(m + u - v),
    normalize(m + u + v),
    normalize(m - u + v)
  );
  let inner = quadCosineIntegral(
    N,
    normalize(m - p - q),
    normalize(m + p - q),
    normalize(m + p + q),
    normalize(m - p + q)
  );
  return PI * (0.65 * outer + 0.35 * inner);
}

fn softboxLtcForm(center: vec3f, halfU: vec3f, halfV: vec3f, P: vec3f, M: mat3x3f) -> f32 {
  let m = M * (center - P);
  let u = M * halfU;
  let v = M * halfV;
  let p = 0.55 * u;
  let q = 0.55 * v;
  let n = vec3f(0.0, 0.0, 1.0);
  let outer = quadCosineIntegral(
    n,
    normalize(m - u - v),
    normalize(m + u - v),
    normalize(m + u + v),
    normalize(m - u + v)
  );
  let inner = quadCosineIntegral(
    n,
    normalize(m - p - q),
    normalize(m + p - q),
    normalize(m + p + q),
    normalize(m - p + q)
  );
  return 0.65 * outer + 0.35 * inner;
}

fn ltcFetch(rowBase: f32, nv: f32, alpha: f32) -> vec4f {
  let fx = clamp(sqrt(max(0.0, 1.0 - nv)) * 15.0, 0.0, 14.999);
  let fy = clamp(log(clamp(alpha, 0.05, 0.7) / 0.05) / log(14.0), 0.0, 1.0) * 7.0;
  let x0 = i32(floor(fx));
  let x1 = min(x0 + 1, 15);
  let y0 = i32(floor(fy));
  let y1 = min(y0 + 1, 7);
  let base = i32(rowBase);
  let tx = fx - f32(x0);
  let ty = fy - f32(y0);
  let c00 = textureLoad(ltcTex, vec2i(x0, base + y0), 0);
  let c10 = textureLoad(ltcTex, vec2i(x1, base + y0), 0);
  let c01 = textureLoad(ltcTex, vec2i(x0, base + y1), 0);
  let c11 = textureLoad(ltcTex, vec2i(x1, base + y1), 0);
  return mix(mix(c00, c10, tx), mix(c01, c11, tx), ty);
}

fn evalLtcSpecular(
  center: vec3f,
  halfU: vec3f,
  halfV: vec3f,
  P: vec3f,
  N: vec3f,
  V: vec3f,
  alpha: f32,
  f0: f32
) -> f32 {
  let nv = max(dot(N, V), 0.02);
  let t = ltcFetch(0.0, nv, alpha);
  let b = ltcFetch(8.0, nv, alpha);
  let M = mat3x3f(
    vec3f(t.x, 0.0, t.z),
    vec3f(0.0, 1.0, 0.0),
    vec3f(t.y, 0.0, t.w)
  );
  let tx = normalize(V - N * dot(V, N) + vec3f(1e-6, 0.0, 0.0));
  let basis = transpose(mat3x3f(tx, cross(N, tx), N));
  let form = softboxLtcForm(center, halfU, halfV, P, M * basis);
  return (f0 * b.x + (1.0 - f0) * b.y) * form;
}

fn sampleShadow(lightClip: vec4f, ndl: f32) -> f32 {
  let ndc = lightClip.xyz / lightClip.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (any(uv < vec2f(0.004)) || any(uv > vec2f(0.996))) {
    return 1.0;
  }
  let bias = mix(0.0038, 0.0012, clamp(ndl, 0.0, 1.0));
  let texel = 1.0 / 1024.0;
  let offsets = array<vec2f, 16>(
    vec2f(-0.94, -0.39), vec2f(-0.81, 0.58), vec2f(-0.32, -0.93), vec2f(-0.24, 0.28),
    vec2f(0.18, -0.45), vec2f(0.28, 0.88), vec2f(0.84, -0.52), vec2f(0.92, 0.36),
    vec2f(-0.55, 0.08), vec2f(-0.46, 0.78), vec2f(-0.08, -0.18), vec2f(0.06, 0.54),
    vec2f(0.52, -0.82), vec2f(0.62, 0.04), vec2f(0.44, 0.48), vec2f(-0.68, -0.68)
  );
  var vis = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let d = textureSampleLevel(shadowTex, linSamp, uv + offsets[i] * texel * 4.2, 0.0).r;
    vis += select(0.0, 1.0, ndc.z - bias <= d);
  }
  return vis / 16.0;
}

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(127.1, 311.7));
  let r = q + dot(q, q + 34.12);
  return fract(r.x * r.y);
}

fn noise2(p: vec2f) -> f32 {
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

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N_geo = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let uv = in.uv;
  let w = S.ageWeights;
  let displayMode = u32(S.renderParams.x);

  let alb0 = textureSample(skinAlbedoTex, linSamp, uv, 0).rgb;
  let alb1 = textureSample(skinAlbedoTex, linSamp, uv, 1).rgb;
  let alb2 = textureSample(skinAlbedoTex, linSamp, uv, 2).rgb;
  let alb3 = textureSample(skinAlbedoTex, linSamp, uv, 3).rgb;
  var albedo = w.x * alb0 + w.y * alb1 + w.z * alb2 + w.w * alb3;

  let det0 = textureSample(skinDetailTex, linSamp, uv, 0);
  let det1 = textureSample(skinDetailTex, linSamp, uv, 1);
  let det2 = textureSample(skinDetailTex, linSamp, uv, 2);
  let det3 = textureSample(skinDetailTex, linSamp, uv, 3);
  let det = w.x * det0 + w.y * det1 + w.z * det2 + w.w * det3;

  let kok = textureSample(hairRootTex, linSamp, uv).r;
  let isLowerFace = smoothstep(0.56, 0.45, uv.y);
  let beardMask = S.renderParams.w * 0.58;
  let scalpMask = mix(0.82, 0.28, w.w);
  let kokStrength = mix(scalpMask, beardMask, isLowerFace);
  albedo *= 1.0 - 0.62 * kok * kokStrength;

  let youngFull = w.x + w.y * 0.85;
  if (youngFull > 0.01) {
    let crownDist = length(vec2f(in.localPos.x * 1.15, (in.localPos.y - 0.095) * 1.35));
    let aboveForehead = smoothstep(0.058, 0.090, in.localPos.y + 0.22 * max(0.0, -in.localPos.z));
    let sideHair = smoothstep(0.056, 0.074, abs(in.localPos.x)) * smoothstep(0.016, 0.056, in.localPos.y) * smoothstep(0.036, 0.000, in.localPos.z);
    let youngScalp = clamp(max(aboveForehead * (1.0 - smoothstep(0.075, 0.145, crownDist)), sideHair), 0.0, 1.0);
    let hairUnderCol = mix(vec3f(0.048, 0.034, 0.024), vec3f(0.032, 0.024, 0.018), w.y);
    albedo = mix(albedo, mix(albedo * 0.34, hairUnderCol, 0.62), youngScalp * youngFull * 0.78);
  }
  if (w.z > 0.01) {
    let crown58 = smoothstep(0.078, 0.108, in.localPos.y + 0.28 * max(0.0, -in.localPos.z));
    let side58 = smoothstep(0.062, 0.078, abs(in.localPos.x)) * smoothstep(0.018, 0.058, in.localPos.y) * smoothstep(0.025, -0.010, in.localPos.z);
    let scalp58 = clamp(max(crown58, side58), 0.0, 1.0);
    albedo = mix(albedo, albedo * 0.56 + vec3f(0.018, 0.015, 0.013), scalp58 * w.z * 0.55);
  }

  let melShift = S.skinParams.x;
  let flushShift = S.skinParams.y;
  let sssStrength = S.skinParams.z;
  let poreScale = S.skinParams.w;

  if (abs(melShift - 1.0) > 0.005) {
    albedo = pow(max(albedo, vec3f(1e-4)), vec3f(melShift * 0.92, melShift * 1.02, melShift * 1.12));
  }
  if (abs(flushShift - 1.0) > 0.005) {
    let fDelta = flushShift - 1.0;
    albedo *= vec3f(1.0 + 0.14 * fDelta, 1.0 - 0.16 * fDelta, 1.0 - 0.20 * fDelta);
  }

  let strain = in.phys.x;
  let pullFlush = in.phys.y;
  let earTrans = in.phys.z;
  let coldFactor = S.envParams.z;
  let heatFactor = S.envParams.w;

  albedo = mix(albedo, albedo * vec3f(1.08, 1.10, 1.04) + vec3f(0.03), strain * 0.55);
  albedo *= mix(vec3f(1.0), vec3f(1.18, 0.78, 0.74), pullFlush * 0.65);

  let noseCheekCold = smoothstep(0.075, 0.012, length(in.localPos.xy - vec2f(0.0, -0.018)))
    + 0.75 * smoothstep(0.055, 0.015, length(vec2f(abs(in.localPos.x) - 0.044, in.localPos.y + 0.016)));
  albedo *= mix(vec3f(1.0), vec3f(1.12, 0.80, 0.78), clamp(noseCheekCold, 0.0, 1.0) * coldFactor * 0.65);
  albedo *= mix(vec3f(1.0), vec3f(1.10, 0.86, 0.80), heatFactor * 0.42);

  let wetness = S.envParams.x;
  let sweat = S.envParams.y;
  let filmAmount = clamp(wetness + sweat * 0.65, 0.0, 1.0);
  albedo *= 1.0 - 0.12 * wetness - 0.05 * sweat;

  if (displayMode == 2u) {
    return vec4f(albedo, 1.0);
  }
  if (displayMode == 3u) {
    let minB = min(in.bary.x, min(in.bary.y, in.bary.z));
    let fw = max(fwidth(minB), 1e-4);
    let edge = 1.0 - smoothstep(0.0, fw * 1.35, minB);
    let wireCol = mix(albedo * 0.22, vec3f(0.55, 0.74, 0.86), edge * 0.85);
    return vec4f(wireCol, 1.0);
  }

  let slope = (det.xy - vec2f(0.5)) / 0.45 * poreScale;
  let dp1 = dpdx(in.worldPos);
  let dp2 = dpdy(in.worldPos);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let detUv = duv1.x * duv2.y - duv1.y * duv2.x;
  let invDet = select(0.0, 1.0 / detUv, abs(detUv) > 1e-11);
  let tuRaw = (dp1 * duv2.y - dp2 * duv1.y) * invDet;
  let tvRaw = (dp2 * duv1.x - dp1 * duv2.x) * invDet;
  let tuLen = length(tuRaw);
  let tvLen = length(tvRaw);
  let Tu = select(vec3f(1.0, 0.0, 0.0), normalize(tuRaw - N_geo * dot(N_geo, tuRaw)), tuLen > 1e-7);
  let Tv = select(vec3f(0.0, 1.0, 0.0), normalize(tvRaw - N_geo * dot(N_geo, tvRaw)), tvLen > 1e-7);

  let N_detail = normalize(N_geo - (slope.x * Tu + slope.y * Tv) * 0.85);
  let N_spec = normalize(N_geo - (slope.x * Tu + slope.y * Tv) * 1.32);

  var N_film = N_detail;
  var beadMask = 0.0;
  if (filmAmount > 0.02) {
    let dripUV = vec2f(uv.x * 165.0, uv.y * 110.0 + S.camUp.w * (0.28 * wetness + 0.09 * sweat));
    let nA = noise2(dripUV);
    let nB = noise2(dripUV * 2.3 + vec2f(11.3, 4.7));
    let nAx = noise2(dripUV + vec2f(0.08, 0.0)) - nA;
    let nAy = noise2(dripUV + vec2f(0.0, 0.08)) - nA;
    beadMask = smoothstep(0.56, 0.84, nA * 0.65 + nB * 0.35) * filmAmount;
    N_film = normalize(N_geo - (slope.x * Tu + slope.y * Tv) * 0.38 - (nAx * Tu + nAy * Tv) * (1.8 * beadMask));
  }

  let surfAlbedo = select(albedo, vec3f(0.42, 0.39, 0.36), displayMode == 1u);
  let isClay = displayMode == 1u;

  let lKeyDir = normalize(S.keyCenter.xyz - in.worldPos);
  let shadowRaw = sampleShadow(in.lightClip, dot(N_geo, lKeyDir));
  let shadowDiff = mix(0.08, 1.0, shadowRaw);
  let shadowSpec = mix(0.02, 1.0, shadowRaw);

  let rimBlocker = smoothstep(S.rimHalfU.w + 0.015, S.rimHalfU.w - 0.018, in.localPos.z);

  let eKeyN = softboxDiffuse(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_detail);
  let eKeyS = softboxDiffuse(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_geo);
  let eFillN = softboxDiffuse(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_detail);
  let eFillS = softboxDiffuse(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_geo);
  let eRimN = softboxDiffuse(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_detail) * rimBlocker;
  let eRimS = softboxDiffuse(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_geo) * rimBlocker;

  let sssWeight = select(vec3f(0.58, 0.24, 0.14) * sssStrength, vec3f(0.0), isClay);
  let keyE = S.keyRad.rgb * shadowDiff * mix(vec3f(eKeyN), vec3f(eKeyS), sssWeight);
  let fillE = S.fillRad.rgb * mix(vec3f(eFillN), vec3f(eFillS), sssWeight);
  let rimE = S.rimRad.rgb * mix(vec3f(eRimN), vec3f(eRimS), sssWeight);

  let ndlKey = dot(N_geo, lKeyDir);
  let wrapRed = smoothstep(-0.32, 0.42, ndlKey) * (1.0 - smoothstep(0.02, 0.48, ndlKey));
  let sssTermBleed = S.keyRad.rgb * vec3f(0.28, 0.065, 0.025) * wrapRed * mix(0.35, 1.0, shadowRaw) * sssStrength * select(1.0, 0.0, isClay);

  let isEar = smoothstep(0.062, 0.078, abs(in.localPos.x))
    * smoothstep(-0.048, -0.018, in.localPos.y)
    * smoothstep(0.048, 0.022, in.localPos.y);
  let isNoseWing = smoothstep(0.022, 0.010, length(vec2f(abs(in.localPos.x) - 0.015, in.localPos.y + 0.024)))
    * smoothstep(0.082, 0.102, in.localPos.z);
  let transMask = max(isEar * earTrans, isNoseWing * 0.35);

  let backKey = max(dot(-N_geo, lKeyDir), 0.0);
  let lRimDir = normalize(S.rimCenter.xyz - in.worldPos);
  let backRim = max(dot(-N_geo, lRimDir), 0.0);
  let viewBack = pow(clamp(dot(-lKeyDir, V) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  var backTrans = (S.keyRad.rgb * backKey * (0.35 + 0.65 * viewBack) + S.rimRad.rgb * backRim * 0.55)
    * vec3f(0.82, 0.14, 0.05) * transMask * sssStrength * 0.055;

  var flashDiff = vec3f(0.0);
  var flashSpec = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist = length(toF);
    let fDist2 = fDist * fDist + 0.038;
    let fL = toF / max(fDist, 1e-4);
    let spot = smoothstep(0.52, 0.92, dot(-fL, S.flashDir.xyz));
    let fRad = vec3f(1.22, 1.12, 0.98) * spot * 0.11 / fDist2;
    let fNdl = max(dot(N_detail, fL), 0.0);
    flashDiff = fRad * fNdl * PI;
    let fBack = max(dot(-N_geo, fL), 0.0);
    let fView = pow(clamp(dot(-fL, V), 0.0, 1.0), 1.4);
    let flashProx = smoothstep(0.24, 0.06, fDist);
    backTrans += vec3f(1.35, 0.12, 0.03) * isEar * earTrans * sssStrength * flashProx * (0.45 + 1.65 * fView) * fBack * 0.11 / fDist2;
    let fH = normalize(fL + V);
    let fNdh = max(dot(N_spec, fH), 0.0);
    flashSpec = fRad * pow(fNdh, 44.0) * 0.10 * fNdl;
  }
  if (isClay) {
    backTrans = vec3f(0.0);
  }

  let studioAmbient = 6.3 * (1.0 - 0.84 * S.flashPos.w)
    * mix(vec3f(0.0204, 0.0199, 0.0192), vec3f(0.0329, 0.0345, 0.0378), smoothstep(0.0, -1.0, N_geo.z));
  let youngShadowLift = (w.x * 0.18 + w.y * 0.09) * (1.0 - 0.84 * S.flashPos.w)
    * vec3f(1.08, 0.94, 0.86);
  let totalDiffE = keyE + fillE + rimE + flashDiff + studioAmbient + youngShadowLift;

  let roughBase = clamp(det.b, 0.24, 0.58);
  let oilFactor = clamp(det.a, 0.0, 1.0);
  let alphaNarrow = clamp(roughBase * (0.88 - 0.22 * oilFactor), 0.14, 0.52);
  let alphaBroad = clamp(roughBase + 0.16, 0.34, 0.70);
  let narrowShare = clamp(0.32 + 0.30 * oilFactor, 0.22, 0.68);
  let neckFade = 1.0 - 0.45 * smoothstep(-0.125, -0.16, in.worldPos.y);
  let f0Skin = select(0.028 * (0.78 + 0.44 * oilFactor) * neckFade, 0.022, isClay);

  let sKeyN = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_spec, V, alphaNarrow, f0Skin);
  let sKeyB = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_detail, V, alphaBroad, f0Skin);
  let sFillB = evalLtcSpecular(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_detail, V, alphaBroad, f0Skin);
  let sRimN = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_spec, V, alphaNarrow, f0Skin) * rimBlocker;
  let sRimB = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_detail, V, alphaBroad, f0Skin) * rimBlocker;

  var specCol = S.keyRad.rgb * shadowSpec * mix(sKeyB, sKeyN, narrowShare)
    + S.fillRad.rgb * sFillB
    + S.rimRad.rgb * mix(sRimB, sRimN, narrowShare)
    + flashSpec;

  if (filmAmount > 0.02 && !isClay) {
    let wetAlpha = mix(0.11, 0.055, clamp(wetness + beadMask * 0.5, 0.0, 1.0));
    let wKey = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_film, V, wetAlpha, 0.022);
    let wRim = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_film, V, wetAlpha, 0.022) * rimBlocker;
    let wFill = evalLtcSpecular(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_film, V, wetAlpha + 0.04, 0.022);
    let filmSpec = (S.keyRad.rgb * shadowSpec * wKey + S.rimRad.rgb * wRim + S.fillRad.rgb * wFill)
      * (0.68 + 1.45 * beadMask) * filmAmount;
    specCol = specCol * (1.0 - 0.30 * filmAmount) + filmSpec;
  }

  let nvGeo = max(dot(N_geo, V), 0.02);
  let peachFuzz = pow(1.0 - nvGeo, 3.4) * (1.0 - 0.7 * oilFactor) * (1.0 - 0.8 * wetness)
    * (S.rimRad.rgb * rimBlocker * 0.065 + S.keyRad.rgb * shadowDiff * 0.025)
    * select(1.0, 0.0, isClay);

  var color = (surfAlbedo / PI) * (totalDiffE + sssTermBleed) + backTrans + specCol + peachFuzz;

  let shoulderCut = smoothstep(-0.235, -0.185, in.worldPos.y);
  let bg = studioBackdrop(S.cameraPos.xyz, normalize(in.worldPos - S.cameraPos.xyz));
  color = mix(bg, color, shoulderCut);

  return vec4f(color, 1.0);
}
