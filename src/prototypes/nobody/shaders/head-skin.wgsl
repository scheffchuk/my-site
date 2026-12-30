import {
  HeadLiveVert,
  PI,
  SceneUniforms,
  computeSignedCoC,
  evalIrradianceVec,
  kilIsik,
  kilOrtam,
  softboxDiffuseVec,
  softboxLtcFormFast,
  studioBackdrop,
  studioRoomIrradiance,
} from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var linSamp: sampler;
@group(0) @binding(3) var skinAlbedoTex: texture_2d_array<f32>;
@group(0) @binding(4) var skinDetailTex: texture_2d_array<f32>;
@group(0) @binding(5) var hairTau58Tex: texture_2d<f32>;
@group(0) @binding(6) var hairTauYoungTex: texture_2d<f32>;
@group(0) @binding(7) var hairKokTex: texture_2d<f32>;
@group(0) @binding(8) var ltcMatTex: texture_2d<f32>;
@group(0) @binding(9) var ltcAmpTex: texture_2d<f32>;
@group(0) @binding(10) var uvVisTex: texture_2d<f32>;
@group(0) @binding(11) var uvTransTex: texture_2d<f32>;
@group(0) @binding(12) var uvWetTex: texture_2d<f32>;
@group(0) @binding(13) var uvWideSssTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) uvPhys: vec4f,
  @location(3) localPos: vec3f,
  @location(4) worldTan: vec4f,
  @location(5) eKeyDirL: vec4f,
  @location(6) eGeo: vec3f,
};

struct LtcLobe {
  matBasis: mat3x3f,
  amp: f32,
};

fn prepareLtcLobe(N: vec3f, V: vec3f, alpha: f32, f0: f32) -> LtcLobe {
  let nv = max(dot(N, V), 0.08);
  let u = (clamp(sqrt(max(0.0, 1.0 - nv)) * 15.0, 0.0, 15.0) + 0.5) * (1.0 / 16.0);
  let v = (clamp(log(clamp(alpha, 0.05, 0.7) * 20.0) * 0.3789232, 0.0, 1.0) * 7.0 + 0.5) * (1.0 / 8.0);
  let t = textureSampleLevel(ltcMatTex, linSamp, vec2f(u, v), 0.0);
  let b = textureSampleLevel(ltcAmpTex, linSamp, vec2f(u, v), 0.0);
  let M = mat3x3f(
    vec3f(t.x, 0.0, t.z),
    vec3f(0.0, 1.0, 0.0),
    vec3f(t.y, 0.0, t.w),
  );
  let tx = normalize(V - N * dot(V, N) + vec3f(1e-6, 0.0, 0.0));
  let basis = transpose(mat3x3f(tx, cross(N, tx), N));
  return LtcLobe(M * basis, f0 * b.x + (1.0 - f0) * b.y);
}

fn evalIrradiancePre(dir: vec3f, l: f32, N: vec3f) -> f32 {
  if (l < 1e-6) {
    return 0.0;
  }
  let z = dot(N, dir);
  let r = sqrt(min(l, 1.0));
  if (z >= r) {
    return PI * l * z;
  }
  if (z <= -r) {
    return 0.0;
  }
  let u = (z + r) / (2.0 * r);
  let om = 1.0 - u;
  return PI * l * r * u * u * (1.0 - 0.605 * om * om);
}

fn evalAreaGgx(N: vec3f, V: vec3f, L: vec3f, l: f32, alpha2: f32, f0: f32) -> f32 {
  let ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) {
    return 0.0;
  }
  let ndv = max(dot(N, V), 0.04);
  let H = normalize(L + V);
  let ndh = max(dot(N, H), 0.0);
  let lc = min(l, 0.95);
  let a2 = min(0.92, alpha2 + 0.16 * lc);
  let d = ndh * ndh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let vis = 0.5 / (ndl * sqrt(a2 + (1.0 - a2) * ndv * ndv) + ndv * sqrt(a2 + (1.0 - a2) * ndl * ndl));
  let om = 1.0 - max(dot(V, H), 0.0);
  let om2 = om * om;
  let F = f0 + (1.0 - f0) * om2 * om2 * om;
  let omega = PI * lc * (1.0 + 0.25 * lc);
  return D * vis * F * ndl * omega;
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let v = liveVerts[vid];
  let wp = v.posStrain.xyz;
  let wn = normalize(v.normFlush.xyz);
  let eKey = softboxDiffuseVec(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, wp);
  let eFill = softboxDiffuseVec(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, wp);
  let eRim = softboxDiffuseVec(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, wp);
  let keyL = length(eKey);
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.worldNorm = v.normFlush.xyz;
  out.uvPhys = vec4f(v.uvMeta.xy, v.posStrain.w, v.normFlush.w);
  out.localPos = v.localPos.xyz;
  out.worldTan = v.tangentU;
  out.eKeyDirL = vec4f(eKey / max(keyL, 1e-6), keyL);
  out.eGeo = vec3f(
    evalIrradianceVec(eKey, wn),
    evalIrradianceVec(eFill, wn),
    evalIrradianceVec(eRim, wn),
  );
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N_geo = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let uv = in.uvPhys.xy;
  let w = S.ageWeights;
  let displayMode = u32(S.renderParams.x);
  let coc = computeSignedCoC(S, in.worldPos);

  let Tu = normalize(in.worldTan.xyz - N_geo * dot(N_geo, in.worldTan.xyz) + vec3f(1e-6, 0.0, 0.0));
  let Tv = normalize(cross(N_geo, Tu)) * in.worldTan.w;

  let duvDx = dpdx(uv);
  let duvDy = dpdy(uv);
  var albedo = vec3f(0.0);
  var det = vec4f(0.0);
  if (w.x > 0.001) {
    albedo += w.x * textureSampleGrad(skinAlbedoTex, linSamp, uv, 0, duvDx, duvDy).rgb;
    det += w.x * textureSampleGrad(skinDetailTex, linSamp, uv, 0, duvDx, duvDy);
  }
  if (w.y > 0.001) {
    albedo += w.y * textureSampleGrad(skinAlbedoTex, linSamp, uv, 1, duvDx, duvDy).rgb;
    det += w.y * textureSampleGrad(skinDetailTex, linSamp, uv, 1, duvDx, duvDy);
  }
  if (w.z > 0.001) {
    albedo += w.z * textureSampleGrad(skinAlbedoTex, linSamp, uv, 2, duvDx, duvDy).rgb;
    det += w.z * textureSampleGrad(skinDetailTex, linSamp, uv, 2, duvDx, duvDy);
  }
  if (w.w > 0.001) {
    albedo += w.w * textureSampleGrad(skinAlbedoTex, linSamp, uv, 3, duvDx, duvDy).rgb;
    det += w.w * textureSampleGrad(skinDetailTex, linSamp, uv, 3, duvDx, duvDy);
  }
  albedo *= 0.86;

  let youngFrac = clamp(w.x + w.y, 0.0, 1.0);
  var tau58 = vec2f(0.0);
  var tauYoung = vec2f(0.0);
  if (youngFrac < 0.999) {
    tau58 = textureSampleGrad(hairTau58Tex, linSamp, uv, duvDx, duvDy).rg;
  }
  if (youngFrac > 0.001) {
    tauYoung = textureSampleGrad(hairTauYoungTex, linSamp, uv, duvDx, duvDy).rg;
  }
  let oldThin = 1.0 - w.w * 0.65 * smoothstep(0.055, 0.115, in.localPos.y);
  let tau = mix(tau58 * oldThin, tauYoung, youngFrac);

  let kok = textureSampleGrad(hairKokTex, linSamp, uv, duvDx, duvDy).rgb;
  let isLowerFace = smoothstep(0.64, 0.54, uv.y);
  let kokWeight = mix(mix(0.95, 0.45, w.w), S.renderParams.w * 0.82, isLowerFace);
  albedo *= mix(vec3f(1.0), kok, kokWeight);

  if (youngFrac > 0.01) {
    let youngScalp = smoothstep(0.12, 0.44, tauYoung.x) * smoothstep(0.042, 0.072, in.localPos.y + 0.35 * max(0.0, -in.localPos.z));
    let hairUnderCol = mix(vec3f(0.044, 0.032, 0.022), vec3f(0.020, 0.016, 0.012), w.y);
    let underStrength = mix(0.74, 0.88, w.y);
    albedo = mix(albedo, mix(albedo * 0.28, hairUnderCol, 0.72), youngScalp * youngFrac * underStrength);
  }
  if (w.z > 0.01) {
    let adultScalp = smoothstep(0.08, 0.48, tau58.x);
    albedo = mix(albedo, albedo * 0.56 + vec3f(0.014, 0.012, 0.011), adultScalp * w.z * 0.54);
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

  let strain = in.uvPhys.z;
  let pullFlush = in.uvPhys.w;
  let coldFactor = S.envParams.z;
  let heatFactor = S.envParams.w;

  if (strain > 0.001) {
    albedo = mix(albedo, albedo * vec3f(1.08, 1.10, 1.04) + vec3f(0.025), strain * 0.55);
  }
  if (pullFlush > 0.001) {
    albedo *= mix(vec3f(1.0), vec3f(1.18, 0.78, 0.74), pullFlush * 0.65);
  }
  if (coldFactor > 0.005) {
    let noseCheekCold = smoothstep(0.075, 0.012, length(in.localPos.xy - vec2f(0.0, -0.018)))
      + 0.75 * smoothstep(0.055, 0.015, length(vec2f(abs(in.localPos.x) - 0.044, in.localPos.y + 0.016)));
    albedo *= mix(vec3f(1.0), vec3f(1.12, 0.80, 0.78), clamp(noseCheekCold, 0.0, 1.0) * coldFactor * 0.62);
  }
  if (heatFactor > 0.005) {
    albedo *= mix(vec3f(1.0), vec3f(1.09, 0.87, 0.82), heatFactor * 0.38);
  }

  var wetFilm = 0.0;
  var wetPool = 0.0;
  var wetBeads = 0.0;
  var filmAmount = 0.0;
  if (S.jitterParams.w > 0.5) {
    let wetData = textureSampleLevel(uvWetTex, linSamp, uv, 0.0);
    wetFilm = max(wetData.r, S.envParams.x * 0.25);
    wetPool = wetData.g;
    wetBeads = wetData.b;
    let sweat = max(wetData.a, S.envParams.y * 0.25);
    filmAmount = clamp(wetFilm + sweat * 0.65, 0.0, 1.0);
    albedo *= 1.0 - 0.08 * wetFilm - 0.05 * wetPool - 0.03 * sweat;
  }

  if (displayMode == 2u) {
    return vec4f(albedo, coc);
  }

  let slope = (det.xy - vec2f(0.5)) * (poreScale * (1.0 / 0.45));
  let slopeVec = slope.x * Tu + slope.y * Tv;
  let N_detail = normalize(N_geo - slopeVec * 0.78);
  let N_narrow = normalize(N_geo - slopeVec * 1.22);
  let N_broad = normalize(N_geo - slopeVec * 0.36);

  var N_film = N_broad;
  if (filmAmount > 0.02) {
    let wetTexel = 1.0 / 512.0;
    let wDx = textureSampleLevel(uvWetTex, linSamp, uv + vec2f(wetTexel, 0.0), 0.0).b - wetBeads;
    let wDy = textureSampleLevel(uvWetTex, linSamp, uv + vec2f(0.0, wetTexel), 0.0).b - wetBeads;
    let poolSmooth = mix(0.65, 0.18, wetPool);
    N_film = normalize(
      N_geo - slopeVec * (0.48 * poolSmooth) - (wDx * Tu + wDy * Tv) * (3.2 * (0.35 + wetBeads + wetPool)),
    );
  }

  let isClay = displayMode == 1u;
  let surfAlbedo = select(albedo, vec3f(0.46, 0.44, 0.42), isClay);

  let visData = textureSampleLevel(uvVisTex, linSamp, uv, 0.0);
  let keyVis = visData.x;
  let rimVis = visData.y;
  let bounceAO = visData.z;
  var backTrans = vec3f(0.0);
  if (!isClay && visData.w > 0.005) {
    backTrans = textureSampleLevel(uvTransTex, linSamp, uv, 0.0).rgb * sssStrength;
  }

  let toKey = S.keyCenter.xyz - in.worldPos;
  let toFill = S.fillCenter.xyz - in.worldPos;
  let toRim = S.rimCenter.xyz - in.worldPos;
  let lKeyDir = normalize(toKey);
  let fillDist2 = max(dot(toFill, toFill), 0.25);
  let lFillDir = toFill * inverseSqrt(fillDist2);
  let rimDist2 = max(dot(toRim, toRim), 0.25);
  let lRimDir = toRim * inverseSqrt(rimDist2);

  let ndlKeyGeo = dot(N_geo, lKeyDir);
  let kKey = keyVis * kilIsik(tau, ndlKeyGeo);
  let kFill = kilIsik(tau, dot(N_geo, lFillDir));
  let kRim = rimVis * kilIsik(tau, dot(N_geo, lRimDir));

  let eKey0 = evalIrradiancePre(in.eKeyDirL.xyz, in.eKeyDirL.w, N_detail) * kKey;
  let eKey2 = in.eGeo.x * kKey;
  let dN = N_detail - N_geo;
  let eFill2 = in.eGeo.y * kFill;
  let eFill0 = max(0.0, in.eGeo.y + dot(dN, lFillDir) * 1.45) * kFill;
  let eRim2 = in.eGeo.z * kRim;
  let eRim0 = max(0.0, in.eGeo.z + dot(dN, lRimDir) * 0.24) * kRim;

  var flashDiff0 = vec3f(0.0);
  var flashSpec = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist = length(toF);
    let fDist2 = fDist * fDist + 0.036;
    let fL = toF / max(fDist, 1e-4);
    let spot = smoothstep(0.50, 0.92, dot(-fL, S.flashDir.xyz));
    let fRad = vec3f(1.22, 1.12, 0.98) * spot * 0.12 / fDist2;
    let fNdl = max(dot(N_detail, fL), 0.0);
    flashDiff0 = fRad * fNdl * PI;
    let fH = normalize(fL + V);
    let fNdh = max(dot(N_narrow, fH), 0.0);
    flashSpec = fRad * pow(fNdh, 48.0) * 0.12 * fNdl;
  }

  let roomAmb = studioRoomIrradiance(N_geo, S.flashPos.w) * kilOrtam(tau);
  let underChinMask = smoothstep(-0.04, -0.115, in.localPos.y) * smoothstep(0.075, 0.015, abs(in.localPos.x));
  let shadowBounce = (0.045 + 0.11 * underChinMask)
    * (1.0 - 0.84 * S.flashPos.w)
    * vec3f(1.14, 0.84, 0.72) * (1.0 - keyVis * 0.72);

  let fineE0 = S.keyRad.rgb * eKey0 * 0.84 + S.fillRad.rgb * eFill0 * 0.95 + S.rimRad.rgb * eRim0 * 1.15 + flashDiff0 + roomAmb + shadowBounce;
  let fineE2 = S.keyRad.rgb * eKey2 * 0.84 + S.fillRad.rgb * eFill2 * 0.95 + S.rimRad.rgb * eRim2 * 1.15 + flashDiff0 + roomAmb + shadowBounce;
  let fineE1 = mix(fineE0, fineE2, 0.55);

  var diffuseCol: vec3f;
  if (isClay || sssStrength < 0.01) {
    diffuseCol = (surfAlbedo * (1.0 / PI)) * fineE0 * bounceAO;
  } else {
    let sqrtA = sqrt(max(surfAlbedo, vec3f(1e-4)));
    let wideSss = textureSampleLevel(uvWideSssTex, linSamp, uv, 0.0).rgb;
    let fineScatter = surfAlbedo * (S.burleyW0.rgb * fineE0 + S.burleyW1.rgb * fineE1 + S.burleyW2.rgb * fineE2);
    diffuseCol = (fineScatter + sqrtA * wideSss) * (1.0 / PI);
  }

  let dnX = dpdx(N_geo);
  let dnY = dpdy(N_geo);
  let curvRough2 = min(0.14, 0.45 * (dot(dnX, dnX) + dot(dnY, dnY)));

  let roughBase = clamp(det.b, 0.24, 0.56);
  let oilFactor = clamp(det.a, 0.0, 1.0);
  let rn = roughBase * (0.86 - 0.20 * oilFactor);
  let rb = roughBase + 0.18;
  let alphaNarrow2 = clamp(rn * rn + curvRough2, 0.0196, 0.3025);
  let alphaBroad2 = clamp(rb * rb + curvRough2, 0.1296, 0.5184);
  let narrowShare = clamp(0.30 + 0.28 * oilFactor, 0.22, 0.64);
  let neckFade = 1.0 - 0.42 * smoothstep(-0.125, -0.165, in.worldPos.y);
  let f0Skin = select(0.030 * (0.82 + 0.42 * oilFactor) * neckFade, 0.022, isClay);

  let nvGeo = max(dot(N_geo, V), 0.02);
  let underJawFade = smoothstep(-0.72, -0.18, N_geo.y);
  let rimHorizon = smoothstep(-0.04, 0.26, dot(N_geo, lRimDir)) * smoothstep(0.03, 0.22, nvGeo) * underJawFade;
  let rimMask = rimVis * rimHorizon;
  let keySpecVis = mix(0.04, 1.0, keyVis) * mix(0.28, 1.0, underJawFade);

  var sKeyN = 0.0;
  var sKeyB = 0.0;
  if (keySpecVis > 0.002 && ndlKeyGeo > -0.35) {
    sKeyN = evalAreaGgx(N_narrow, V, lKeyDir, in.eKeyDirL.w, alphaNarrow2, f0Skin);
    sKeyB = evalAreaGgx(N_broad, V, lKeyDir, in.eKeyDirL.w, alphaBroad2, f0Skin);
  }
  let fillL = min(0.85, S.fillCenter.w * 0.24 / fillDist2);
  let sFillB = evalAreaGgx(N_broad, V, lFillDir, fillL, alphaBroad2, f0Skin);
  var sRimN = 0.0;
  var sRimB = 0.0;
  if (rimMask > 0.002) {
    let rimL = min(0.45, S.rimCenter.w * 0.24 / rimDist2);
    sRimN = evalAreaGgx(N_narrow, V, lRimDir, rimL, alphaNarrow2, f0Skin) * rimMask;
    sRimB = evalAreaGgx(N_broad, V, lRimDir, rimL, alphaBroad2, f0Skin) * rimMask;
  }

  var specCol = S.keyRad.rgb * keySpecVis * (narrowShare * sKeyN + (1.0 - narrowShare) * sKeyB * 1.15)
    + S.fillRad.rgb * sFillB * mix(0.35, 1.0, underJawFade)
    + S.rimRad.rgb * (narrowShare * sRimN * 1.18 + (1.0 - narrowShare) * sRimB * 1.32)
    + flashSpec;

  if (filmAmount > 0.02 && !isClay) {
    let wetAlpha = mix(0.10, 0.042, clamp(wetPool * 0.85 + wetBeads * 0.72, 0.0, 1.0));
    let lobeW = prepareLtcLobe(N_film, V, wetAlpha, 0.032);
    let wKey = lobeW.amp * softboxLtcFormFast(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, lobeW.matBasis);
    var wRim = 0.0;
    if (rimMask > 0.002) {
      let rimL = min(0.45, S.rimCenter.w * 0.24 / rimDist2);
      wRim = evalAreaGgx(N_film, V, lRimDir, rimL, wetAlpha * wetAlpha, 0.032) * rimMask;
    }
    let wFill = evalAreaGgx(N_film, V, lFillDir, fillL, (wetAlpha + 0.035) * (wetAlpha + 0.035), 0.026);
    let dropletBoost = 0.85 + 2.25 * wetBeads + 1.35 * wetPool;
    let filmSpec = (S.keyRad.rgb * keySpecVis * wKey + S.rimRad.rgb * wRim * 1.25 + S.fillRad.rgb * wFill)
      * dropletBoost * filmAmount;
    specCol = specCol * (1.0 - 0.32 * filmAmount) + filmSpec;
  }

  let peachFuzz = pow(1.0 - nvGeo, 3.8) * (1.0 - 0.65 * oilFactor) * (1.0 - 0.8 * wetFilm)
    * underJawFade
    * (S.rimRad.rgb * rimMask * 0.075 + S.keyRad.rgb * keyVis * 0.022)
    * select(1.0, 0.0, isClay);

  var color = max(diffuseCol + backTrans + specCol + peachFuzz, vec3f(0.0));

  if (in.worldPos.y < -0.184) {
    let shoulderCut = smoothstep(-0.235, -0.185, in.worldPos.y);
    let bg = studioBackdrop(S, S.cameraPos.xyz, normalize(in.worldPos - S.cameraPos.xyz));
    color = mix(bg, color, shoulderCut);
  }

  return vec4f(color, coc);
}
