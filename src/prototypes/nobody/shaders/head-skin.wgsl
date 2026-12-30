import {
  HeadLiveVert,
  PI,
  SceneUniforms,
  computeSignedCoC,
  kilIsik,
  kilOrtam,
  softboxDiffuse,
  softboxLtcForm,
  studioBackdrop,
  studioRoomIrradiance,
} from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> headIndices: array<u32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var skinAlbedoTex: texture_2d_array<f32>;
@group(0) @binding(5) var skinDetailTex: texture_2d_array<f32>;
@group(0) @binding(6) var hairTau58Tex: texture_2d<f32>;
@group(0) @binding(7) var hairTauYoungTex: texture_2d<f32>;
@group(0) @binding(8) var hairKokTex: texture_2d<f32>;
@group(0) @binding(9) var ltcTex: texture_2d<f32>;
@group(0) @binding(10) var uvVisTex: texture_2d<f32>;
@group(0) @binding(11) var uvTransTex: texture_2d<f32>;
@group(0) @binding(12) var uvWetTex: texture_2d<f32>;
@group(0) @binding(13) var sss05Tex: texture_2d<f32>;
@group(0) @binding(14) var sss1Tex: texture_2d<f32>;
@group(0) @binding(15) var sss2Tex: texture_2d<f32>;
@group(0) @binding(16) var sss4Tex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) uv: vec2f,
  @location(3) phys: vec4f,
  @location(4) localPos: vec3f,
  @location(5) worldTan: vec4f,
  @location(6) bary: vec3f,
};

const WD = array<f32, 7>(0.07, 0.10, 0.14, 0.20, 0.28, 0.36, 0.44);
const WA = array<vec4f, 7>(
  vec4f(0.248, 0.580, 0.055, 0.117),
  vec4f(0.179, 0.484, 0.114, 0.223),
  vec4f(0.129, 0.393, 0.122, 0.323),
  vec4f(0.091, 0.293, 0.138, 0.326),
  vec4f(0.065, 0.215, 0.134, 0.296),
  vec4f(0.051, 0.169, 0.117, 0.275),
  vec4f(0.041, 0.140, 0.100, 0.255),
);
const WB = array<vec3f, 7>(
  vec3f(0.0, 0.0, 0.0),
  vec3f(0.0, 0.0, 0.0),
  vec3f(0.027, 0.007, 0.0),
  vec3f(0.138, 0.015, 0.0),
  vec3f(0.226, 0.064, 0.0),
  vec3f(0.249, 0.139, 0.001),
  vec3f(0.250, 0.198, 0.015),
);

struct BurleyWeights {
  a: vec4f,
  b: vec3f,
};

fn evalBurleyWeights(d: f32) -> BurleyWeights {
  var i = 0;
  for (var k = 1; k < 6; k++) {
    if (d > WD[k]) {
      i = k;
    }
  }
  let t = clamp(log(max(d, 0.04) / WD[i]) / log(WD[i + 1] / WD[i]), 0.0, 1.0);
  let a = mix(WA[i], WA[i + 1], t);
  let b = mix(WB[i], WB[i + 1], t);
  let s = dot(a, vec4f(1.0)) + dot(b, vec3f(1.0));
  return BurleyWeights(a / s, b / s);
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
  f0: f32,
) -> f32 {
  let nv = max(dot(N, V), 0.08);
  let t = ltcFetch(0.0, nv, alpha);
  let b = ltcFetch(8.0, nv, alpha);
  let M = mat3x3f(
    vec3f(t.x, 0.0, t.z),
    vec3f(0.0, 1.0, 0.0),
    vec3f(t.y, 0.0, t.w),
  );
  let tx = normalize(V - N * dot(V, N) + vec3f(1e-6, 0.0, 0.0));
  let basis = transpose(mat3x3f(tx, cross(N, tx), N));
  let form = softboxLtcForm(center, halfU, halfV, P, M * basis);
  return (f0 * b.x + (1.0 - f0) * b.y) * form;
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let vIdx = headIndices[vid];
  let v = liveVerts[vIdx];
  let corner = vid % 3u;
  let bary = select(
    select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), corner == 1u),
    vec3f(1.0, 0.0, 0.0),
    corner == 0u,
  );
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(v.posStrain.xyz, 1.0);
  out.worldPos = v.posStrain.xyz;
  out.worldNorm = v.normFlush.xyz;
  out.uv = v.uvMeta.xy;
  out.phys = vec4f(v.posStrain.w, v.normFlush.w, v.uvMeta.z, v.localPos.w);
  out.localPos = v.localPos.xyz;
  out.worldTan = v.tangentU;
  out.bary = bary;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N_geo = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let uv = in.uv;
  let w = S.ageWeights;
  let displayMode = u32(S.renderParams.x);
  let coc = computeSignedCoC(S, in.worldPos);

  let Tu = normalize(in.worldTan.xyz - N_geo * dot(N_geo, in.worldTan.xyz) + vec3f(1e-6, 0.0, 0.0));
  let Tv = normalize(cross(N_geo, Tu)) * in.worldTan.w;

  let alb0 = textureSample(skinAlbedoTex, linSamp, uv, 0).rgb;
  let alb1 = textureSample(skinAlbedoTex, linSamp, uv, 1).rgb;
  let alb2 = textureSample(skinAlbedoTex, linSamp, uv, 2).rgb;
  let alb3 = textureSample(skinAlbedoTex, linSamp, uv, 3).rgb;
  var albedo = (w.x * alb0 + w.y * alb1 + w.z * alb2 + w.w * alb3) * 0.86;

  let det0 = textureSample(skinDetailTex, linSamp, uv, 0);
  let det1 = textureSample(skinDetailTex, linSamp, uv, 1);
  let det2 = textureSample(skinDetailTex, linSamp, uv, 2);
  let det3 = textureSample(skinDetailTex, linSamp, uv, 3);
  let det = w.x * det0 + w.y * det1 + w.z * det2 + w.w * det3;

  let youngFrac = clamp(w.x + w.y, 0.0, 1.0);
  let tau58 = textureSample(hairTau58Tex, linSamp, uv).rg;
  let tauYoung = textureSample(hairTauYoungTex, linSamp, uv).rg;
  let oldThin = 1.0 - w.w * 0.65 * smoothstep(0.055, 0.115, in.localPos.y);
  let tau = mix(tau58 * oldThin, tauYoung, youngFrac);

  let kok = textureSample(hairKokTex, linSamp, uv).rgb;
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

  let strain = in.phys.x;
  let pullFlush = in.phys.y;
  let coldFactor = S.envParams.z;
  let heatFactor = S.envParams.w;

  albedo = mix(albedo, albedo * vec3f(1.08, 1.10, 1.04) + vec3f(0.025), strain * 0.55);
  albedo *= mix(vec3f(1.0), vec3f(1.18, 0.78, 0.74), pullFlush * 0.65);

  let noseCheekCold = smoothstep(0.075, 0.012, length(in.localPos.xy - vec2f(0.0, -0.018)))
    + 0.75 * smoothstep(0.055, 0.015, length(vec2f(abs(in.localPos.x) - 0.044, in.localPos.y + 0.016)));
  albedo *= mix(vec3f(1.0), vec3f(1.12, 0.80, 0.78), clamp(noseCheekCold, 0.0, 1.0) * coldFactor * 0.62);
  albedo *= mix(vec3f(1.0), vec3f(1.09, 0.87, 0.82), heatFactor * 0.38);

  let wetData = textureSample(uvWetTex, linSamp, uv);
  let wetFilm = max(wetData.r, S.envParams.x * 0.25);
  let wetPool = wetData.g;
  let wetBeads = wetData.b;
  let sweat = max(wetData.a, S.envParams.y * 0.25);
  let filmAmount = clamp(wetFilm + sweat * 0.65, 0.0, 1.0);
  albedo *= 1.0 - 0.08 * wetFilm - 0.05 * wetPool - 0.03 * sweat;

  if (displayMode == 2u) {
    return vec4f(albedo, coc);
  }
  if (displayMode == 3u) {
    let minB = min(in.bary.x, min(in.bary.y, in.bary.z));
    let fw = max(fwidth(minB), 1e-4);
    let edge = 1.0 - smoothstep(0.0, fw * 1.25, minB);
    let wireCol = mix(albedo * 0.16, vec3f(0.72, 0.78, 0.84), edge * 0.88);
    return vec4f(wireCol, coc);
  }

  let slope = (det.xy - vec2f(0.5)) / 0.45 * poreScale;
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

  let visData = textureSample(uvVisTex, linSamp, uv);
  let keyVis = visData.x;
  let rimVis = visData.y;
  let bounceAO = visData.z;
  let backTrans = select(textureSample(uvTransTex, linSamp, uv).rgb * sssStrength, vec3f(0.0), isClay);

  let lKeyDir = normalize(S.keyCenter.xyz - in.worldPos);
  let lFillDir = normalize(S.fillCenter.xyz - in.worldPos);
  let lRimDir = normalize(S.rimCenter.xyz - in.worldPos);

  let kKey = keyVis * kilIsik(tau, dot(N_geo, lKeyDir));
  let kFill = kilIsik(tau, dot(N_geo, lFillDir));
  let kRim = rimVis * kilIsik(tau, dot(N_geo, lRimDir));

  let eKey0 = softboxDiffuse(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_detail) * kKey;
  let eKey2 = softboxDiffuse(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_geo) * kKey;
  let eFill0 = softboxDiffuse(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_detail) * kFill;
  let eFill2 = softboxDiffuse(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_geo) * kFill;
  let eRim0 = softboxDiffuse(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_detail) * kRim;
  let eRim2 = softboxDiffuse(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_geo) * kRim;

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
    diffuseCol = (surfAlbedo / PI) * fineE0 * bounceAO;
  } else {
    let dScale = clamp(sssStrength, 0.1, 1.8);
    let wr = evalBurleyWeights(0.36 * dScale);
    let wg = evalBurleyWeights(0.128 * dScale);
    let wb = evalBurleyWeights(0.096 * dScale);

    let w0 = vec3f(wr.a.x, wg.a.x, wb.a.x);
    let w1 = vec3f(wr.a.y, wg.a.y, wb.a.y);
    let w2 = vec3f(wr.a.z, wg.a.z, wb.a.z);
    let w05 = vec3f(wr.a.w, wg.a.w, wb.a.w);
    let w10 = vec3f(wr.b.x, wg.b.x, wb.b.x);
    let w20 = vec3f(wr.b.y, wg.b.y, wb.b.y);
    let w40 = vec3f(wr.b.z, wg.b.z, wb.b.z);

    let sqrtA = sqrt(max(surfAlbedo, vec3f(1e-4)));
    let s05 = textureSampleLevel(sss05Tex, linSamp, uv, 0.0).rgb;
    let s10 = textureSampleLevel(sss1Tex, linSamp, uv, 0.0).rgb;
    let s20 = textureSampleLevel(sss2Tex, linSamp, uv, 0.0).rgb;
    let s40 = textureSampleLevel(sss4Tex, linSamp, uv, 0.0).rgb;

    let fineScatter = surfAlbedo * (w0 * fineE0 + w1 * fineE1 + w2 * fineE2);
    let wideScatter = sqrtA * (w05 * s05 + w10 * s10 + w20 * s20 + w40 * s40);
    diffuseCol = (fineScatter + wideScatter) / PI;
  }

  let dnX = dpdx(N_geo);
  let dnY = dpdy(N_geo);
  let curvRough2 = min(0.14, 0.45 * (dot(dnX, dnX) + dot(dnY, dnY)));

  let roughBase = clamp(det.b, 0.24, 0.56);
  let oilFactor = clamp(det.a, 0.0, 1.0);
  let alphaNarrow = clamp(sqrt(pow(roughBase * (0.86 - 0.20 * oilFactor), 2.0) + curvRough2), 0.14, 0.55);
  let alphaBroad = clamp(sqrt(pow(roughBase + 0.18, 2.0) + curvRough2), 0.36, 0.72);
  let narrowShare = clamp(0.30 + 0.28 * oilFactor, 0.22, 0.64);
  let neckFade = 1.0 - 0.42 * smoothstep(-0.125, -0.165, in.worldPos.y);
  let f0Skin = select(0.030 * (0.82 + 0.42 * oilFactor) * neckFade, 0.022, isClay);

  let nvGeo = max(dot(N_geo, V), 0.02);
  let underJawFade = smoothstep(-0.72, -0.18, N_geo.y);
  let rimHorizon = smoothstep(-0.04, 0.26, dot(N_geo, lRimDir)) * smoothstep(0.03, 0.22, nvGeo) * underJawFade;
  let sKeyN = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_narrow, V, alphaNarrow, f0Skin);
  let sKeyB = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_broad, V, alphaBroad, f0Skin);
  let sFillB = evalLtcSpecular(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_broad, V, alphaBroad, f0Skin);
  let sRimN = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_narrow, V, alphaNarrow, f0Skin) * rimVis * rimHorizon;
  let sRimB = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_broad, V, alphaBroad, f0Skin) * rimVis * rimHorizon;

  let keySpecVis = mix(0.04, 1.0, keyVis) * mix(0.28, 1.0, underJawFade);
  var specCol = S.keyRad.rgb * keySpecVis * (narrowShare * sKeyN + (1.0 - narrowShare) * sKeyB * 1.15)
    + S.fillRad.rgb * sFillB * mix(0.35, 1.0, underJawFade)
    + S.rimRad.rgb * (narrowShare * sRimN * 1.18 + (1.0 - narrowShare) * sRimB * 1.32)
    + flashSpec;

  if (filmAmount > 0.02 && !isClay) {
    let wetAlpha = mix(0.10, 0.042, clamp(wetPool * 0.85 + wetBeads * 0.72, 0.0, 1.0));
    let wKey = evalLtcSpecular(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, in.worldPos, N_film, V, wetAlpha, 0.032);
    let wRim = evalLtcSpecular(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, in.worldPos, N_film, V, wetAlpha, 0.032) * rimVis * rimHorizon;
    let wFill = evalLtcSpecular(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, in.worldPos, N_film, V, wetAlpha + 0.035, 0.026);
    let dropletBoost = 0.85 + 2.25 * wetBeads + 1.35 * wetPool;
    let filmSpec = (S.keyRad.rgb * keySpecVis * wKey + S.rimRad.rgb * wRim * 1.25 + S.fillRad.rgb * wFill)
      * dropletBoost * filmAmount;
    specCol = specCol * (1.0 - 0.32 * filmAmount) + filmSpec;
  }

  let peachFuzz = pow(1.0 - nvGeo, 3.8) * (1.0 - 0.65 * oilFactor) * (1.0 - 0.8 * wetFilm)
    * underJawFade
    * (S.rimRad.rgb * rimVis * rimHorizon * 0.075 + S.keyRad.rgb * keyVis * 0.022)
    * select(1.0, 0.0, isClay);

  var color = max(diffuseCol + backTrans + specCol + peachFuzz, vec3f(0.0));

  let shoulderCut = smoothstep(-0.235, -0.185, in.worldPos.y);
  let bg = studioBackdrop(S, S.cameraPos.xyz, normalize(in.worldPos - S.cameraPos.xyz));
  color = mix(bg, color, shoulderCut);

  return vec4f(color, coc);
}
