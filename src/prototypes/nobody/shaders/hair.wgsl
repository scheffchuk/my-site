import {
  HeadLiveVert,
  PI,
  SceneUniforms,
  ShadowAtlasUniforms,
  computeSignedCoC,
  shadowAtlasUv,
  studioRoomIrradiance,
} from "./common.wgsl";

struct HairStrand {
  rootVIdx: vec4f,
  midRad: vec4f,
  tipPacked: vec4f,
};

struct HairPassUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(2) var<uniform> HP: HairPassUniforms;
@group(0) @binding(3) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(4) var<storage, read> strands: array<HairStrand>;
@group(0) @binding(5) var shadowAtlas: texture_depth_2d;
@group(0) @binding(6) var shadowCmpSamp: sampler_comparison;
@group(0) @binding(7) var hairTableTex: texture_3d<f32>;
@group(0) @binding(8) var hairAlbumTex: texture_2d<f32>;
@group(0) @binding(9) var linSamp: sampler;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) tangent: vec3f,
  @location(2) rootNorm: vec3f,
  @location(3) strandUv: vec2f,
  @location(4) hairProps: vec4f,
  @location(5) coverage: f32,
};

const ALPHA_SCALE: f32 = 0.0436;
const BETA_M: f32 = 0.18;

fn sqr(x: f32) -> f32 {
  return x * x;
}

fn vLong() -> f32 {
  return sqr(0.726 * BETA_M + 0.812 * BETA_M * BETA_M + 3.7 * pow(BETA_M, 20.0));
}

fn lnI0(x: f32) -> f32 {
  if (x > 12.0) {
    return x - 0.5 * log(2.0 * PI * x) + 1.0 / (8.0 * x) + 1.0 / (16.0 * x * x);
  }
  var term = 1.0;
  var sum = 1.0;
  let q = 0.25 * x * x;
  for (var i = 1; i < 12; i++) {
    term *= q / f32(i * i);
    sum += term;
  }
  return log(sum);
}

fn evalMp(sinTi: f32, cosTi: f32, sinTo: f32, cosTo: f32, v: f32) -> f32 {
  let a = cosTi * cosTo / v;
  let b = sinTi * sinTo / v;
  let e = lnI0(a) - b;
  if (v <= 0.1) {
    return exp(e - 1.0 / v + 0.6931 + log(1.0 / (2.0 * v)));
  }
  return exp(e) / (v * (exp(1.0 / v) - exp(-1.0 / v)));
}

fn evalM4(sinTi: f32, cosTi: f32, sinTo: f32, cosTo: f32, extra: f32, isGray: f32) -> vec4f {
  let A = vec3f(2.0 * ALPHA_SCALE, -ALPHA_SCALE, -4.0 * ALPHA_SCALE);
  let ca = cos(A);
  let sa = sin(A);
  let v = vLong();
  let s = sinTo * ca - cosTo * sa;
  let c = abs(cosTo * ca + sinTo * sa);
  return vec4f(
    evalMp(sinTi, cosTi, s.x, c.x, v + extra),
    evalMp(sinTi, cosTi, s.y, c.y, 0.25 * v + extra),
    evalMp(sinTi, cosTi, s.z, c.z, 4.0 * v + extra),
    evalMp(sinTi, cosTi, sinTo, cosTo, 4.0 * v + extra + 0.6 * isGray),
  );
}

fn sampleHairTable(phi: f32, thetaO: f32, sigmaA: f32, isGray: f32) -> vec4f {
  let z = clamp(sqrt(max(sigmaA, 0.0) / 8.0), 0.0, 1.0) * 15.0;
  let uvw = vec3f(
    (abs(phi) / PI * 63.0 + 0.5) / 64.0,
    (abs(thetaO) / (0.5 * PI * 0.99) * 31.0 + 0.5) / 32.0,
    (z + 0.5 + 16.0 * isGray) / 32.0,
  );
  return textureSampleLevel(hairTableTex, linSamp, uvw, 0.0);
}

fn sampleHairAlbum(thetaO: f32, sigmaA: vec3f, isGray: f32) -> mat2x3f {
  var total = vec3f(0.0);
  var fwd = vec3f(0.0);
  let u = (abs(thetaO) / (0.5 * PI * 0.99) * 31.0 + 0.5) / 32.0;
  for (var c = 0; c < 3; c++) {
    let z = clamp(sqrt(max(sigmaA[c], 0.0) / 8.0), 0.0, 1.0) * 15.0;
    let q = textureSampleLevel(hairAlbumTex, linSamp, vec2f(u, (z + 0.5 + 16.0 * isGray) / 32.0), 0.0);
    total[c] = q.x;
    fwd[c] = q.y;
  }
  return mat2x3f(total, fwd);
}

fn evalBezier(p0: vec3f, p1: vec3f, p2: vec3f, t: f32) -> vec3f {
  let u = 1.0 - t;
  return u * u * p0 + 2.0 * u * t * p1 + t * t * p2;
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let strandIdx = vid / 12u;
  let localV = vid % 12u;
  let seg = localV / 6u;
  let tri = localV % 6u;

  let st = strands[strandIdx];
  let vIdx = u32(st.rootVIdx.w);
  let packed = st.tipPacked.w;
  let melaninBucket = floor(packed / 1024.0);
  let melanin = melaninBucket / 40.0;
  let rem = packed - melaninBucket * 1024.0;
  let flags = u32(floor(rem));
  let seed = clamp(fract(rem) / 0.95, 0.0, 1.0);

  let tur = flags & 15u;
  let ageBand = (flags >> 4u) & 7u;
  let isGray58 = (flags >> 7u) & 1u;

  let w = S.ageWeights;
  let ageApprox = 8.0 * w.x + 24.0 * w.y + 58.0 * w.z + 90.0 * w.w;

  var visible = 1.0;
  if (ageBand == 1u) {
    let youngKeep = clamp(w.x * 1.15 + w.y * 1.0, 0.0, 1.0);
    if (seed > youngKeep) {
      visible = 0.0;
    }
  } else if (ageBand == 2u) {
    let beardKeep = S.renderParams.w;
    if (seed > beardKeep) {
      visible = 0.0;
    }
  } else if (tur == 0u && w.w > 0.05) {
    let lv0 = liveVerts[vIdx];
    let crown = smoothstep(0.055, 0.115, lv0.localPos.y) * smoothstep(-0.04, 0.06, lv0.localPos.z);
    let thinProb = 1.0 - w.w * (0.24 + 0.62 * crown);
    if (seed > thinProb) {
      visible = 0.0;
    }
  }

  var out: VsOut;
  if (visible < 0.5 || u32(S.renderParams.x) != 0u) {
    out.clipPos = vec4f(2.0, 2.0, 2.0, 1.0);
    out.worldPos = vec3f(0.0);
    out.tangent = vec3f(0.0, 1.0, 0.0);
    out.rootNorm = vec3f(0.0, 0.0, 1.0);
    out.strandUv = vec2f(0.0);
    out.hairProps = vec4f(0.0);
    out.coverage = 0.0;
    return out;
  }

  let lv = liveVerts[vIdx];
  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let ageScale = mix(1.0, 0.90, w.x);

  let pRoot = lv.posStrain.xyz + (headRot * st.rootVIdx.xyz) * ageScale;
  let isCrown = smoothstep(0.050, 0.085, lv.localPos.y);
  let youngGrow = 1.0 + (w.x * 0.24 + w.y * 0.16) * select(0.0, isCrown, tur == 0u);
  let lenScale = select(youngGrow, mix(0.68, 1.0, smoothstep(16.0, 32.0, ageApprox)), tur == 1u);

  var pMid = pRoot + (headRot * st.midRad.xyz) * ageScale * lenScale;
  var pTip = pRoot + (headRot * st.tipPacked.xyz) * ageScale * lenScale;

  let wetClump = S.envParams.x;
  if (wetClump > 0.02 && tur == 0u) {
    let rootN = normalize(lv.normFlush.xyz);
    let lift = max(0.0, dot(pTip - pRoot, rootN));
    pTip -= rootN * (lift * 0.28 * wetClump);
    pMid -= rootN * (lift * 0.14 * wetClump);
  }

  if (S.dryerPos.w > 0.5) {
    let toH = pRoot - S.dryerPos.xyz;
    let dist = length(toH);
    let cone = smoothstep(0.32, 0.04, dist) * smoothstep(0.15, 0.85, dot(normalize(toH), S.dryerDir.xyz));
    let flutter = 0.62 + 0.38 * sin(S.camUp.w * 32.0 + seed * 47.0 + pRoot.x * 72.0);
    let bendLen = length(st.tipPacked.xyz) * cone * flutter * select(1.05, 0.38, tur == 1u);
    pMid += S.dryerDir.xyz * bendLen * 0.48;
    pTip += S.dryerDir.xyz * bendLen * 1.25;
  }

  let pCtrl = 2.0 * pMid - 0.5 * (pRoot + pTip);

  let isEnd = select(0u, 1u, tri == 1u || tri == 4u || tri == 5u);
  let side = select(-1.0, 1.0, tri == 2u || tri == 3u || tri == 5u);

  let t0 = f32(seg) * 0.5;
  let t1 = f32(seg + 1u) * 0.5;
  let tParam = select(t0, t1, isEnd == 1u);
  let pA = evalBezier(pRoot, pCtrl, pTip, t0);
  let pB = evalBezier(pRoot, pCtrl, pTip, t1);
  let pCenter = select(pA, pB, isEnd == 1u);
  let tang = normalize(pB - pA + vec3f(1e-7, 0.0, 0.0));

  let viewDir = normalize(S.cameraPos.xyz - pCenter);
  let sideVec = normalize(cross(tang, viewDir) + vec3f(1e-7, 0.0, 0.0));

  let distCam = length(S.cameraPos.xyz - pCenter);
  let pixelWorld = distCam * S.cameraPos.w * 2.0 / max(S.cameraOptics.z, 320.0);
  let minHalfWidth = pixelWorld * select(0.52, select(0.46, 0.38, tur == 4u), tur != 0u);
  let taper = select(
    mix(1.0, 0.42, tParam),
    mix(1.0, 0.14, pow(tParam, 1.25)),
    tur >= 3u,
  );
  let youthBoost = 1.0 + (w.x * 0.24 + w.y * 0.22) * select(0.0, isCrown, tur == 0u);
  let scalpWidth = mix(1.46, 1.28, w.w) * youthBoost;
  let typeWidth = select(
    select(scalpWidth, 1.02, tur == 1u),
    select(1.04, select(0.76, 0.42, tur == 4u), tur >= 3u),
    tur >= 2u,
  );
  let physHalfWidth = st.midRad.w * typeWidth * taper;
  let halfWidth = max(physHalfWidth, minHalfWidth);
  let covGain = select(
    select(3.6, 3.9, tur == 1u),
    select(3.8, select(2.4, 1.15, tur == 4u), tur >= 3u),
    tur >= 2u,
  );
  let covFloor = select(
    select(0.42, 0.38, tur == 1u),
    select(0.38, select(0.28, 0.12, tur == 4u), tur >= 3u),
    tur >= 2u,
  );
  let frontHairline = smoothstep(0.044, 0.072, lv.localPos.z) * smoothstep(0.095, 0.068, lv.localPos.y);
  let hairlineSoft = select(1.0, 1.0 - frontHairline * (0.28 + 0.42 * (w.z + w.w)), tur == 0u);
  let coverage = clamp(physHalfWidth / max(halfWidth, 1e-6) * covGain, covFloor, 1.0) * hairlineSoft;

  let wp = pCenter + sideVec * (side * halfWidth);

  var grayness = 0.0;
  let baseGray58 = select(0.0, 1.0, isGray58 == 1u);
  if (tur == 0u) {
    let midGray = baseGray58 * smoothstep(34.0, 58.0, ageApprox);
    let oldGray = smoothstep(0.06, 0.78, w.w * 1.18 + (seed - 0.5) * 0.35);
    grayness = max(midGray * 0.86, oldGray * w.w);
  } else if (tur == 1u) {
    let midBeard = baseGray58 * smoothstep(36.0, 58.0, ageApprox) * 0.82;
    grayness = mix(midBeard, 0.92, w.w);
  } else if (tur == 2u) {
    let midBrow = select(0.0, 0.52, seed < 0.26 && ageApprox > 48.0);
    grayness = mix(midBrow, 0.82, w.w);
  } else {
    grayness = w.w * 0.24;
  }

  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.tangent = tang;
  out.rootNorm = normalize(lv.normFlush.xyz);
  out.strandUv = vec2f(side * 0.5 + 0.5, tParam);
  out.hairProps = vec4f(melanin, grayness, seed, f32(tur));
  out.coverage = coverage;
  return out;
}

fn sampleHairKeyVis(P: vec3f) -> f32 {
  var vis = 0.0;
  for (var t = 0u; t < 12u; t += 3u) {
    let clip = SA.viewProj[t] * vec4f(P, 1.0);
    let suv = shadowAtlasUv(clip, t);
    vis += textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv.xy, suv.z);
  }
  return vis * 0.25;
}

fn evalChiangHair(
  T: vec3f,
  V: vec3f,
  N: vec3f,
  L: vec3f,
  tParam: f32,
  sigmaA: vec3f,
  isGray: f32,
  tauLayer: f32,
  lightAngularSpread: f32,
  albedoPair: mat2x3f,
) -> vec3f {
  let sinTo = clamp(dot(T, V), -0.995, 0.995);
  let cosTo = sqrt(max(1e-4, 1.0 - sinTo * sinTo));
  let thetaO = asin(sinTo);
  let Vd = (V - sinTo * T) / cosTo;
  let Y = cross(T, Vd);

  let sinTi = clamp(dot(T, L), -0.995, 0.995);
  let cosTi = sqrt(max(1e-4, 1.0 - sinTi * sinTi));
  let Ld = (L - sinTi * T) / cosTi;
  let phi = atan2(dot(Ld, Y), dot(Ld, Vd));

  let tau = tauLayer * (1.0 - tParam) * cosTi / max(dot(N, L), 0.22);
  let e = exp(-tau);
  let m1 = evalM4(sinTi, cosTi, sinTo, cosTo, lightAngularSpread, isGray);
  let m2 = evalM4(sinTi, cosTi, sinTo, cosTo, lightAngularSpread + (0.1 + tau) * vLong(), isGray);

  var f1 = vec3f(0.0);
  var f2 = vec3f(0.0);
  for (var c = 0; c < 3; c++) {
    let np = sampleHairTable(phi, thetaO, sigmaA[c], isGray);
    f1[c] = dot(m1, np);
    f2[c] = dot(m2, np);
  }
  let af = clamp(albedoPair[1], vec3f(1e-4), vec3f(0.96));
  let safeTau = clamp(tau, 0.0, 20.0);
  return max(e * f1 + (1.0 - e) * pow(af, vec3f(safeTau)) * f2, vec3f(0.0));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let T = normalize(in.tangent);
  let N = normalize(in.rootNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let t = in.strandUv.y;
  let crossCoord = abs(in.strandUv.x * 2.0 - 1.0);
  let tur = u32(in.hairProps.w);

  let edgeAlpha = 1.0 - smoothstep(0.18, 1.0, crossCoord);
  let grazingCrown = select(1.0, smoothstep(0.06, 0.42, abs(dot(N, V))), tur == 0u && (S.ageWeights.z + S.ageWeights.w > 0.25));
  let tipAlpha = mix(0.95, 0.48, t * t) * select(1.0, select(0.88, 0.68, tur >= 3u), tur != 0u);
  let alpha = edgeAlpha * tipAlpha * in.coverage * mix(0.55, 1.0, grazingCrown);
  let isFringePass = HP.params.x > 0.5;
  if (!isFringePass) {
    if (tur != 0u || crossCoord > 0.44 || t > 0.64 || in.coverage < 0.58 || grazingCrown < 0.45) {
      discard;
    }
  } else {
    if (alpha < 0.03) {
      discard;
    }
  }

  let melanin = in.hairProps.x;
  let gray = in.hairProps.y;
  let seed = in.hairProps.z;
  let w = S.ageWeights;

  let darkEu = mix(1.25 + 1.45 * melanin, 1.75 + 1.65 * melanin, w.y + w.z * 0.85);
  let euBase = mix(darkEu, 0.05 + 0.07 * seed, gray);
  let youthWarm = w.x * 0.09 + w.y * 0.03;
  let pheo = mix(0.01 + youthWarm, -0.24, gray);
  var sigmaA = euBase * vec3f(0.419, 0.697, 1.37)
    + max(pheo, 0.0) * vec3f(0.187, 0.40, 1.05)
    + max(-pheo, 0.0) * vec3f(1.0, 1.04, 1.12);

  sigmaA *= select(1.0, mix(1.38, 0.78, t), tur == 0u);
  if (tur == 2u) {
    sigmaA *= mix(0.92, 1.24, w.z + w.y * 0.6);
  } else if (tur == 3u || tur == 4u) {
    sigmaA *= 1.72;
  }
  sigmaA *= mix(1.0, 1.55, S.envParams.x);

  let sinTo = clamp(dot(T, V), -0.995, 0.995);
  let thetaO = asin(sinTo);
  let isGrayLut = select(0.0, 1.0, gray > 0.45);
  let album = sampleHairAlbum(thetaO, sigmaA, isGrayLut);

  let keyVis = mix(0.24, 1.0, sampleHairKeyVis(in.worldPos));
  let lKey = normalize(S.keyCenter.xyz - in.worldPos);
  let lFill = normalize(S.fillCenter.xyz - in.worldPos);
  let lRim = normalize(S.rimCenter.xyz - in.worldPos);
  let tauLayer = select(0.35, 1.15, tur == 0u);

  let kVis = keyVis * smoothstep(-0.35, 0.25, dot(N, lKey));
  let fVis = smoothstep(-0.35, 0.25, dot(N, lFill));
  let rVis = smoothstep(-0.35, 0.30, dot(N, lRim));

  var col = S.keyRad.rgb * 0.42 * kVis * evalChiangHair(T, V, N, lKey, t, sigmaA, isGrayLut, tauLayer, 0.06, album)
    + S.fillRad.rgb * 0.48 * fVis * evalChiangHair(T, V, N, lFill, t, sigmaA, isGrayLut, tauLayer, 0.14, album)
    + S.rimRad.rgb * 0.58 * rVis * evalChiangHair(T, V, N, lRim, t, sigmaA, isGrayLut, tauLayer, 0.04, album);

  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = dot(toF, toF) + 0.045;
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.50, 0.92, dot(-fL, S.flashDir.xyz));
    col += vec3f(1.22, 1.12, 0.98) * spot * 0.10 / fDist2
      * evalChiangHair(T, V, N, fL, t, sigmaA, isGrayLut, tauLayer, 0.03, album);
  }

  let roomE = studioRoomIrradiance(N, S.flashPos.w);
  let skinBounce = vec3f(0.38, 0.23, 0.17) * (S.keyRad.rgb * kVis * 0.38 + roomE * 0.5);
  col += album[0] * (roomE * 0.19 + skinBounce * 0.32);

  let rootShadow = mix(vec3f(0.38, 0.32, 0.28), vec3f(1.0), smoothstep(0.0, 0.72, t));
  let tuftVar = 0.74 + 0.52 * seed;
  col *= rootShadow * tuftVar;

  let neutralWeight = (w.x * 0.72 + w.y * 0.72 + w.z * 0.84 + w.w * 0.92) * select(0.65, 0.94, tur == 0u || tur == 1u);
  let rawLuma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let ashBrown = mix(vec3f(1.16, 0.98, 0.80), vec3f(1.08, 0.97, 0.87), w.y + w.z);
  let neutralTint = mix(ashBrown, vec3f(1.03, 0.99, 0.96), gray);
  col = mix(col, vec3f(rawLuma) * neutralTint, neutralWeight);

  let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let cap = mix(0.22, 0.52, gray);
  if (luma > cap) {
    let compressed = cap + (luma - cap) / (1.0 + (luma - cap) / 0.22);
    col *= compressed / max(luma, 1e-5);
  }

  let outAlpha = select(1.0, clamp(alpha * 0.94, 0.0, 0.97), isFringePass);
  return vec4f(max(col, vec3f(0.0)), select(computeSignedCoC(S, in.worldPos), outAlpha, isFringePass));
}
