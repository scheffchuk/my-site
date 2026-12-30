import {
  HeadLiveVert,
  PI,
  SceneUniforms,
  ShadowAtlasUniforms,
  shadowAtlasUv,
  studioRoomIrradiance,
} from "./common.wgsl";

struct HairStrand {
  rootVIdx: vec4f,
  midRad: vec4f,
  tipPacked: vec4f,
};

struct HairPrepared {
  p0Width0: vec4f,
  p2Width2: vec4f,
  colRootAlpha: vec4f,
  colTipCap: vec4f,
};

struct HairIndirect {
  fringeIndexCount: u32,
  fringeInstCount: atomic<u32>,
  fringeFirstIndex: u32,
  fringeBaseVertex: u32,
  fringeFirstInst: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
  coreIndexCount: u32,
  coreInstCount: atomic<u32>,
  coreFirstIndex: u32,
  coreBaseVertex: u32,
  coreFirstInst: u32,
  _pad3: u32,
  _pad4: u32,
  _pad5: u32,
};

struct HairPrepUniforms {
  counts: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(2) var<uniform> HP: HairPrepUniforms;
@group(0) @binding(3) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(4) var<storage, read> strands: array<HairStrand>;
@group(0) @binding(5) var shadowAtlas: texture_depth_2d;
@group(0) @binding(6) var shadowCmpSamp: sampler_comparison;
@group(0) @binding(7) var hairTableTex: texture_3d<f32>;
@group(0) @binding(8) var hairAlbumTex: texture_2d<f32>;
@group(0) @binding(9) var linSamp: sampler;
@group(0) @binding(10) var<storage, read_write> prepared: array<HairPrepared>;
@group(0) @binding(11) var<storage, read_write> fringeIndices: array<u32>;
@group(0) @binding(12) var<storage, read_write> coreIndices: array<u32>;
@group(0) @binding(13) var<storage, read_write> indirect: HairIndirect;

const V_LONG: f32 = 0.024646427;
const COS_A: vec3f = vec3f(0.9962004, 0.9990497, 0.9848358);
const SIN_A: vec3f = vec3f(0.0870892, -0.0435862, -0.1734886);

fn fastLnI0(x: f32) -> f32 {
  if (x > 3.75) {
    return x - 0.5 * log(6.2831853 * x) + 0.125 / x;
  }
  let t = (x * (1.0 / 3.75)) * (x * (1.0 / 3.75));
  let i0 = 1.0 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * 0.0360768))));
  return log(i0);
}

fn evalMp(sinTi: f32, cosTi: f32, sinTo: f32, cosTo: f32, v: f32) -> f32 {
  let invV = 1.0 / v;
  let e = fastLnI0(cosTi * cosTo * invV) - sinTi * sinTo * invV;
  if (v <= 0.1) {
    return exp(e - invV + 0.6931 + log(0.5 * invV));
  }
  return exp(e) * invV / (exp(invV) - exp(-invV));
}

fn evalM4(sinTi: f32, cosTi: f32, sinTo: f32, cosTo: f32, extra: f32, isGray: f32) -> vec4f {
  let s = sinTo * COS_A - cosTo * SIN_A;
  let c = abs(cosTo * COS_A + sinTo * SIN_A);
  return vec4f(
    evalMp(sinTi, cosTi, s.x, c.x, V_LONG + extra),
    evalMp(sinTi, cosTi, s.y, c.y, 0.25 * V_LONG + extra),
    evalMp(sinTi, cosTi, s.z, c.z, 4.0 * V_LONG + extra),
    evalMp(sinTi, cosTi, sinTo, cosTo, 4.0 * V_LONG + extra + 0.6 * isGray),
  );
}

fn sampleHairTable(phi: f32, thetaO: f32, sigmaA: f32, isGray: f32) -> vec4f {
  let z = clamp(sqrt(max(sigmaA, 0.0) * 0.125), 0.0, 1.0) * 15.0;
  let uvw = vec3f(
    (abs(phi) * (63.0 / PI) + 0.5) * (1.0 / 64.0),
    (abs(thetaO) * (31.0 / (0.5 * PI * 0.99)) + 0.5) * (1.0 / 32.0),
    (z + 0.5 + 16.0 * isGray) * (1.0 / 32.0),
  );
  return textureSampleLevel(hairTableTex, linSamp, uvw, 0.0);
}

fn sampleHairAlbum(thetaO: f32, sigmaA: vec3f, isGray: f32) -> mat2x3f {
  let u = (abs(thetaO) * (31.0 / (0.5 * PI * 0.99)) + 0.5) * (1.0 / 32.0);
  let gOff = 0.5 + 16.0 * isGray;
  let z0 = clamp(sqrt(max(sigmaA.x, 0.0) * 0.125), 0.0, 1.0) * 15.0;
  let z1 = clamp(sqrt(max(sigmaA.y, 0.0) * 0.125), 0.0, 1.0) * 15.0;
  let z2 = clamp(sqrt(max(sigmaA.z, 0.0) * 0.125), 0.0, 1.0) * 15.0;
  let q0 = textureSampleLevel(hairAlbumTex, linSamp, vec2f(u, (z0 + gOff) * (1.0 / 32.0)), 0.0);
  let q1 = textureSampleLevel(hairAlbumTex, linSamp, vec2f(u, (z1 + gOff) * (1.0 / 32.0)), 0.0);
  let q2 = textureSampleLevel(hairAlbumTex, linSamp, vec2f(u, (z2 + gOff) * (1.0 / 32.0)), 0.0);
  return mat2x3f(vec3f(q0.x, q1.x, q2.x), vec3f(q0.y, q1.y, q2.y));
}

fn sampleHairKeyVis(P: vec3f) -> f32 {
  let clip0 = SA.viewProj[1] * vec4f(P, 1.0);
  let suv0 = shadowAtlasUv(clip0, 1u);
  let v0 = textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv0.xy, suv0.z);
  let clip1 = SA.viewProj[4] * vec4f(P, 1.0);
  let suv1 = shadowAtlasUv(clip1, 4u);
  let v1 = textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv1.xy, suv1.z);
  return 0.5 * (v0 + v1);
}

fn evalChiangHair(
  T: vec3f,
  N: vec3f,
  L: vec3f,
  sinTo: f32,
  cosTo: f32,
  thetaO: f32,
  Vd: vec3f,
  Y: vec3f,
  sigmaA: vec3f,
  isGray: f32,
  tauHalf: f32,
  lightAngularSpread: f32,
  albedoPair: mat2x3f,
  singleLobe: bool,
) -> vec3f {
  let sinTi = clamp(dot(T, L), -0.995, 0.995);
  let cosTi = sqrt(max(1e-4, 1.0 - sinTi * sinTi));
  let Ld = (L - sinTi * T) / cosTi;
  let phi = atan2(dot(Ld, Y), dot(Ld, Vd));

  let tau = tauHalf * cosTi / max(dot(N, L), 0.22);
  let e = exp(-tau);
  let m1 = evalM4(sinTi, cosTi, sinTo, cosTo, lightAngularSpread, isGray);

  let np0 = sampleHairTable(phi, thetaO, sigmaA.x, isGray);
  let np1 = sampleHairTable(phi, thetaO, sigmaA.y, isGray);
  let np2 = sampleHairTable(phi, thetaO, sigmaA.z, isGray);
  let f1 = vec3f(dot(m1, np0), dot(m1, np1), dot(m1, np2));

  var f2 = f1;
  if (!singleLobe && tau > 0.08) {
    let m2 = evalM4(sinTi, cosTi, sinTo, cosTo, lightAngularSpread + (0.1 + tau) * V_LONG, isGray);
    f2 = vec3f(dot(m2, np0), dot(m2, np1), dot(m2, np2));
  }

  let af = clamp(albedoPair[1], vec3f(1e-4), vec3f(0.96));
  let safeTau = clamp(tau, 0.0, 20.0);
  return max(e * f1 + (1.0 - e) * pow(af, vec3f(safeTau)) * f2, vec3f(0.0));
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let strandIdx = gid.x;
  let count = u32(HP.counts.x);
  if (strandIdx >= count || u32(S.renderParams.x) != 0u) {
    return;
  }

  let st = strands[strandIdx];
  let vIdx = u32(st.rootVIdx.w);
  let packed = st.tipPacked.w;
  let melaninBucket = floor(packed * (1.0 / 1024.0));
  let melanin = melaninBucket * 0.025;
  let rem = packed - melaninBucket * 1024.0;
  let flags = u32(floor(rem));
  let seed = clamp(fract(rem) * (1.0 / 0.95), 0.0, 1.0);

  let tur = flags & 15u;
  let ageBand = (flags >> 4u) & 7u;
  let isGray58 = (flags >> 7u) & 1u;

  let w = S.ageWeights;
  if (ageBand == 1u) {
    let youngKeep = clamp(w.x * 1.15 + w.y, 0.0, 1.0);
    if (seed > youngKeep) {
      return;
    }
  } else if (ageBand == 2u) {
    if (seed > S.renderParams.w) {
      return;
    }
  }

  let lv = liveVerts[vIdx];
  if (ageBand != 1u && ageBand != 2u && tur == 0u && w.w > 0.05) {
    let crown = smoothstep(0.055, 0.115, lv.localPos.y) * smoothstep(-0.04, 0.06, lv.localPos.z);
    let thinProb = 1.0 - w.w * (0.24 + 0.62 * crown);
    if (seed > thinProb) {
      return;
    }
  }

  let rootN = normalize(lv.normFlush.xyz);
  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let ageScale = mix(1.0, 0.90, w.x);
  let ageApprox = 8.0 * w.x + 24.0 * w.y + 58.0 * w.z + 90.0 * w.w;

  let pRoot = lv.posStrain.xyz + (headRot * st.rootVIdx.xyz) * ageScale;
  let isCrown = smoothstep(0.050, 0.085, lv.localPos.y);
  let youngGrow = 1.0 + (w.x * 0.24 + w.y * 0.16) * select(0.0, isCrown, tur == 0u);
  let lenScale = select(youngGrow, mix(0.68, 1.0, smoothstep(16.0, 32.0, ageApprox)), tur == 1u);

  var pTip = pRoot + (headRot * st.tipPacked.xyz) * (ageScale * lenScale);
  let pMid = 0.5 * (pRoot + pTip);

  let toCam = S.cameraPos.xyz - pMid;
  let distCam = length(toCam);
  let viewDir = toCam / max(distCam, 1e-5);

  if (dot(rootN, viewDir) < -0.35) {
    return;
  }

  let clipMid = S.viewProj * vec4f(pMid, 1.0);
  if (clipMid.w > 0.0) {
    let ndc = clipMid.xyz / clipMid.w;
    if (abs(ndc.x) > 1.22 || abs(ndc.y) > 1.22 || ndc.z < -0.05 || ndc.z > 1.05) {
      return;
    }
  }

  let wetClump = S.envParams.x;
  if (wetClump > 0.02 && tur == 0u) {
    let lift = max(0.0, dot(pTip - pRoot, rootN));
    pTip -= rootN * (lift * 0.28 * wetClump);
  }

  if (S.dryerPos.w > 0.5) {
    let toH = pRoot - S.dryerPos.xyz;
    let dist = length(toH);
    let cone = smoothstep(0.32, 0.04, dist) * smoothstep(0.15, 0.85, dot(toH / max(dist, 1e-5), S.dryerDir.xyz));
    let flutter = 0.62 + 0.38 * sin(S.camUp.w * 32.0 + seed * 47.0 + pRoot.x * 72.0);
    let bendLen = length(st.tipPacked.xyz) * cone * flutter * select(1.05, 0.38, tur == 1u);
    pTip += S.dryerDir.xyz * (bendLen * 1.25);
  }

  let pixelWorld = distCam * S.cameraPos.w * 2.0 / max(S.cameraOptics.z, 320.0);
  let minHalfWidth = pixelWorld * select(0.52, select(0.46, 0.38, tur == 4u), tur != 0u);
  let youthBoost = 1.0 + (w.x * 0.24 + w.y * 0.22) * select(0.0, isCrown, tur == 0u);
  let scalpWidth = mix(1.46, 1.28, w.w) * youthBoost;
  let typeWidth = select(
    select(scalpWidth, 1.02, tur == 1u),
    select(1.04, select(0.76, 0.42, tur == 4u), tur >= 3u),
    tur >= 2u,
  );
  let basePhys = st.midRad.w * typeWidth;
  let taperTip = select(0.42, 0.14, tur >= 3u);
  let w0 = max(basePhys, minHalfWidth);
  let w2 = max(basePhys * taperTip, minHalfWidth);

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
  let coverage = clamp(basePhys * 0.71 / max(0.5 * (w0 + w2), 1e-6) * covGain, covFloor, 1.0) * hairlineSoft;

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

  let darkEu = mix(1.25 + 1.45 * melanin, 1.75 + 1.65 * melanin, w.y + w.z * 0.85);
  let euBase = mix(darkEu, 0.05 + 0.07 * seed, grayness);
  let youthWarm = w.x * 0.09 + w.y * 0.03;
  let pheo = mix(0.01 + youthWarm, -0.24, grayness);
  var sigmaA = euBase * vec3f(0.419, 0.697, 1.37)
    + max(pheo, 0.0) * vec3f(0.187, 0.40, 1.05)
    + max(-pheo, 0.0) * vec3f(1.0, 1.04, 1.12);
  if (tur == 0u) {
    sigmaA *= 1.08;
  } else if (tur == 2u) {
    sigmaA *= mix(0.92, 1.24, w.z + w.y * 0.6);
  } else if (tur == 3u || tur == 4u) {
    sigmaA *= 1.72;
  }
  sigmaA *= mix(1.0, 1.55, S.envParams.x);

  let isGrayLut = select(0.0, 1.0, grayness > 0.45);
  let keyVis = mix(0.24, 1.0, sampleHairKeyVis(pMid));
  let tauHalf = select(0.175, 0.575, tur == 0u);

  let T = normalize(pTip - pRoot + vec3f(1e-7, 0.0, 0.0));
  let sinTo = clamp(dot(T, viewDir), -0.995, 0.995);
  let cosTo = sqrt(max(1e-4, 1.0 - sinTo * sinTo));
  let thetaO = asin(sinTo);
  let Vd = (viewDir - sinTo * T) / cosTo;
  let Y = cross(T, Vd);
  let album = sampleHairAlbum(thetaO, sigmaA, isGrayLut);

  let lKey = normalize(S.keyCenter.xyz - pMid);
  let lFill = normalize(S.fillCenter.xyz - pMid);
  let lRim = normalize(S.rimCenter.xyz - pMid);

  let kVis = keyVis * smoothstep(-0.35, 0.25, dot(rootN, lKey));
  let fVis = smoothstep(-0.35, 0.25, dot(rootN, lFill));
  let rVis = smoothstep(-0.35, 0.30, dot(rootN, lRim));

  var col = vec3f(0.0);
  if (kVis > 0.002) {
    col += S.keyRad.rgb * (0.42 * kVis) * evalChiangHair(T, rootN, lKey, sinTo, cosTo, thetaO, Vd, Y, sigmaA, isGrayLut, tauHalf, 0.06, album, false);
  }
  if (fVis > 0.002) {
    col += S.fillRad.rgb * album[0] * (0.48 * fVis * (0.28 + 0.72 * max(dot(rootN, lFill), 0.0)) * (1.0 / PI));
  }
  if (rVis > 0.04) {
    col += S.rimRad.rgb * (0.58 * rVis) * evalChiangHair(T, rootN, lRim, sinTo, cosTo, thetaO, Vd, Y, sigmaA, isGrayLut, tauHalf, 0.04, album, true);
  }

  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - pMid;
    let fDist2 = dot(toF, toF) + 0.045;
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.50, 0.92, dot(-fL, S.flashDir.xyz));
    if (spot > 0.002) {
      col += vec3f(1.22, 1.12, 0.98) * (spot * 0.10 / fDist2)
        * evalChiangHair(T, rootN, fL, sinTo, cosTo, thetaO, Vd, Y, sigmaA, isGrayLut, tauHalf, 0.03, album, true);
    }
  }

  let roomE = studioRoomIrradiance(rootN, S.flashPos.w);
  let skinBounce = vec3f(0.38, 0.23, 0.17) * (S.keyRad.rgb * kVis * 0.38 + roomE * 0.5);
  col += album[0] * (roomE * 0.19 + skinBounce * 0.32);

  col *= (0.74 + 0.52 * seed);

  let neutralWeight = (w.x * 0.72 + w.y * 0.72 + w.z * 0.84 + w.w * 0.92) * select(0.65, 0.94, tur == 0u || tur == 1u);
  let rawLuma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let ashBrown = mix(vec3f(1.16, 0.98, 0.80), vec3f(1.08, 0.97, 0.87), w.y + w.z);
  let neutralTint = mix(ashBrown, vec3f(1.03, 0.99, 0.96), grayness);
  col = max(mix(col, vec3f(rawLuma) * neutralTint, neutralWeight), vec3f(0.0));

  let scalpGrad = select(0.0, (1.0 - grayness) * 0.14, tur == 0u);
  let colRoot = col * (1.0 - scalpGrad);
  let colTip = col * (1.0 + scalpGrad);

  let grazingCrown = select(
    1.0,
    smoothstep(0.06, 0.42, abs(dot(rootN, viewDir))),
    tur == 0u && (w.z + w.w > 0.25),
  );
  let tipAlphaMul = select(1.0, select(0.88, 0.68, tur >= 3u), tur != 0u);
  let alphaBase = coverage * tipAlphaMul * mix(0.55, 1.0, grazingCrown);
  let cap = mix(0.22, 0.52, grayness);

  let invHeadRot = transpose(headRot);
  let pRootLocal = invHeadRot * pRoot;
  let pTipLocal = invHeadRot * pTip;

  let slot = atomicAdd(&indirect.fringeInstCount, 1u);
  prepared[slot] = HairPrepared(
    vec4f(pRootLocal, w0),
    vec4f(pTipLocal, w2),
    vec4f(colRoot, alphaBase),
    vec4f(colTip, cap),
  );
  fringeIndices[slot] = slot;

  if (tur == 0u && coverage >= 0.58 && grazingCrown >= 0.45) {
    let coreSlot = atomicAdd(&indirect.coreInstCount, 1u);
    coreIndices[coreSlot] = slot;
  }
}
