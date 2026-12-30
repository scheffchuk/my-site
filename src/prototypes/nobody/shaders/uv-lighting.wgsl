import {
  PI,
  SceneUniforms,
  ShadowAtlasUniforms,
  kilIsik,
  kilOrtam,
  shadowAtlasUv,
  softboxDiffuseFast,
  studioRoomIrradiance,
} from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(2) var uvPosTex: texture_2d<f32>;
@group(0) @binding(3) var uvNormTex: texture_2d<f32>;
@group(0) @binding(4) var shadowAtlas: texture_depth_2d;
@group(0) @binding(5) var shadowCmpSamp: sampler_comparison;
@group(0) @binding(6) var linSamp: sampler;
@group(0) @binding(7) var skinAlbedoTex: texture_2d_array<f32>;
@group(0) @binding(8) var hairTau58Tex: texture_2d<f32>;
@group(0) @binding(9) var hairTauYoungTex: texture_2d<f32>;
@group(0) @binding(10) var hairKokTex: texture_2d<f32>;
@group(0) @binding(11) var visOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var transOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var irradOut: texture_storage_2d<rgba16float, write>;

fn earBeerLambert(distMm: f32) -> vec3f {
  let s = max(distMm, 1.5);
  return vec3f(0.24, 0.088, 0.062) * exp(-vec3f(0.30, 0.94, 1.05) * s) * smoothstep(8.5, 5.2, s);
}

fn noseBeerLambert(distMm: f32) -> vec3f {
  let s = max(distMm, 1.2);
  return vec3f(0.45, 0.70, 0.38) * exp(-vec3f(0.85, 2.20, 2.95) * s) * smoothstep(9.5, 6.8, s);
}

fn deepCavityCrimson(distMm: f32, isEar: bool) -> vec3f {
  if (isEar) {
    return vec3f(0.065, 0.016, 0.011) * exp(-0.09 * distMm) * smoothstep(1.8, 4.8, distMm);
  }
  return vec3f(0.078, 0.016, 0.009) * exp(-0.045 * distMm) * smoothstep(3.5, 9.5, distMm);
}

fn rimBlockerFactor(worldPos: vec3f) -> f32 {
  let blockerDist = S.rimHalfU.w;
  if (blockerDist <= 0.001) {
    return 1.0;
  }
  let uDir = normalize(S.rimHalfU.xyz);
  let focusPt = vec3f(0.0, -0.01, 0.05);
  let ahead = dot(uDir, focusPt - worldPos);
  let edge = blockerDist + 0.6 * max(0.0, worldPos.y - 0.02);
  return 1.0 - smoothstep(edge - 0.014, edge + 0.014, ahead);
}

fn sampleTileVisibility(tileIdx: u32, P: vec3f, N: vec3f, ndl: f32) -> f32 {
  let biasM = 0.00065 + 0.0018 * sqrt(max(0.0, 1.0 - ndl * ndl));
  let Pbias = P + N * biasM;
  let clip = SA.viewProj[tileIdx] * vec4f(Pbias, 1.0);
  let suv = shadowAtlasUv(clip, tileIdx);
  if (suv.z <= 0.0 || suv.z >= 1.0) {
    return 1.0;
  }
  return textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv.xy, suv.z);
}

fn sampleTileThicknessMm(tileIdx: u32, P: vec3f) -> f32 {
  let clip = SA.viewProj[tileIdx] * vec4f(P, 1.0);
  let suv = shadowAtlasUv(clip, tileIdx);
  let atlasDim = vec2f(textureDimensions(shadowAtlas));
  let coord = vec2i(clamp(suv.xy * atlasDim, vec2f(0.0), atlasDim - vec2f(1.0)));
  let entryZ = textureLoad(shadowAtlas, coord, 0);
  return max(0.0, (suv.z - entryZ) * 1850.0);
}

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(visOut);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }

  var sampleCoord = id.xy;
  var posData = textureLoad(uvPosTex, sampleCoord, 0);
  var valid = posData.w > 0.001;

  if (!valid) {
    let dirs = array<vec2i, 8>(
      vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1),
      vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1), vec2i(-1, -1),
    );
    let maxCoord = vec2i(dim) - vec2i(1);
    for (var rad = 1; rad <= 3 && !valid; rad++) {
      for (var k = 0; k < 8; k++) {
        let q = clamp(vec2i(id.xy) + dirs[k] * rad, vec2i(0), maxCoord);
        let pd = textureLoad(uvPosTex, q, 0);
        if (pd.w > 0.001) {
          sampleCoord = vec2u(q);
          posData = pd;
          valid = true;
          break;
        }
      }
    }
  }

  if (!valid) {
    textureStore(visOut, id.xy, vec4f(1.0, 1.0, 1.0, 0.0));
    textureStore(transOut, id.xy, vec4f(0.0, 0.0, 0.0, 0.0));
    textureStore(irradOut, id.xy, vec4f(0.0, 0.0, 0.0, 0.0));
    return;
  }

  let P = posData.xyz;
  let normData = textureLoad(uvNormTex, sampleCoord, 0);
  let N = normalize(normData.xyz);
  let earTransMeta = normData.w;
  let uv = (vec2f(sampleCoord) + 0.5) / vec2f(dim);

  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let localP = transpose(headRot) * P;

  let isEar = smoothstep(0.058, 0.075, abs(localP.x))
    * smoothstep(-0.050, -0.018, localP.y)
    * smoothstep(0.048, 0.020, localP.y);
  let isNoseWing = smoothstep(0.024, 0.010, length(vec2f(abs(localP.x) - 0.015, localP.y + 0.024)))
    * smoothstep(0.078, 0.100, localP.z);
  let isThin = isEar > 0.05 || isNoseWing > 0.05;

  var keyW = 0.0;
  var keyVisSum = 0.0;
  var backTrans = vec3f(0.0);
  var minThick = 30.0;
  let Pthick = P - 0.0004 * N;
  for (var t = 0u; t < 6u; t++) {
    let toL = SA.lightOrigin[t].xyz - P;
    let dist2 = max(dot(toL, toL), 0.04);
    let L = toL * inverseSqrt(dist2);
    let ndl = dot(N, L);
    let facing = max(dot(-L, SA.lightFwd[t].xyz), 0.05);
    let wt = facing / dist2;
    if (isThin) {
      let thickMm = sampleTileThicknessMm(t, Pthick);
      minThick = min(minThick, thickMm);
      if (ndl <= 0.0) {
        let backFactor = -ndl * wt;
        let colT = select(
          noseBeerLambert(max(thickMm, 3.5)) * isNoseWing,
          earBeerLambert(max(thickMm * 0.65, 2.2)) * isEar * max(earTransMeta, 0.35),
          isEar > isNoseWing,
        );
        backTrans += S.keyRad.rgb * colT * backFactor * 0.14;
      }
    }
    if (ndl > 0.0) {
      let v = sampleTileVisibility(t, P, N, ndl);
      keyW += ndl * wt;
      keyVisSum += ndl * wt * v;
    }
  }
  let keyVis = select(0.18, keyVisSum / max(keyW, 1e-5), keyW > 1e-5);

  var rimW = 0.0;
  var rimVisSum = 0.0;
  let blocker = rimBlockerFactor(P);
  for (var t = 6u; t < 8u; t++) {
    let toL = SA.lightOrigin[t].xyz - P;
    let dist2 = max(dot(toL, toL), 0.04);
    let L = toL * inverseSqrt(dist2);
    let ndl = dot(N, L);
    let wt = max(dot(-L, SA.lightFwd[t].xyz), 0.05) / dist2;
    if (ndl > 0.0) {
      let v = sampleTileVisibility(t, P, N, ndl);
      rimW += ndl * wt;
      rimVisSum += ndl * wt * v;
    } else if (isEar > 0.05) {
      let thickMm = sampleTileThicknessMm(t, Pthick);
      backTrans += S.rimRad.rgb * earBeerLambert(max(thickMm * 0.65, 2.2)) * isEar * max(earTransMeta, 0.35) * (-ndl) * wt * 0.18;
    }
  }
  let rimVis = select(0.0, rimVisSum / max(rimW, 1e-5), rimW > 1e-5) * blocker * smoothstep(-0.68, -0.15, N.y);

  if (isThin) {
    let cav = deepCavityCrimson(max(minThick, 2.5), isEar > isNoseWing) * max(isEar, isNoseWing);
    backTrans += (S.keyRad.rgb + S.fillRad.rgb) * cav * 0.18;
  }

  var flashDiff = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - P;
    let fDist = length(toF);
    let fDist2 = fDist * fDist + 0.036;
    let fL = toF / max(fDist, 1e-4);
    let spot = smoothstep(0.50, 0.92, dot(-fL, S.flashDir.xyz));
    let fRad = vec3f(1.22, 1.12, 0.98) * spot * 0.12 / fDist2;
    flashDiff = fRad * max(dot(N, fL), 0.0) * PI;
    let fBack = max(dot(-N, fL), 0.0);
    let flashProx = smoothstep(0.25, 0.05, fDist);
    backTrans += vec3f(1.45, 0.14, 0.04) * isEar * max(earTransMeta, 0.35) * flashProx * fBack * 0.16 / fDist2;
  }

  let w = S.ageWeights;
  let youngFrac = clamp(w.x + w.y, 0.0, 1.0);
  var tau58 = vec2f(0.0);
  var tauYoung = vec2f(0.0);
  if (youngFrac < 0.999) {
    tau58 = textureSampleLevel(hairTau58Tex, linSamp, uv, 0.0).rg;
  }
  if (youngFrac > 0.001) {
    tauYoung = textureSampleLevel(hairTauYoungTex, linSamp, uv, 0.0).rg;
  }
  let oldThin = 1.0 - w.w * 0.65 * smoothstep(0.055, 0.115, localP.y);
  let tau = mix(tau58 * oldThin, tauYoung, youngFrac);

  let lKeyDir = normalize(S.keyCenter.xyz - P);
  let lFillDir = normalize(S.fillCenter.xyz - P);
  let lRimDir = normalize(S.rimCenter.xyz - P);

  let eKey = softboxDiffuseFast(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, P, N)
    * keyVis * kilIsik(tau, dot(N, lKeyDir));
  let eFill = softboxDiffuseFast(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, P, N)
    * kilIsik(tau, dot(N, lFillDir));
  let eRim = softboxDiffuseFast(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, P, N)
    * rimVis * kilIsik(tau, dot(N, lRimDir));

  let roomAmb = studioRoomIrradiance(N, S.flashPos.w) * kilOrtam(tau);
  let underChinMask = smoothstep(-0.04, -0.115, localP.y) * smoothstep(0.075, 0.015, abs(localP.x));
  let underNoseMask = smoothstep(0.022, 0.005, length(vec2f(localP.x, localP.y + 0.030)))
    * smoothstep(0.0, -0.6, N.y);
  let shadowBounce = (0.045 + 0.11 * underChinMask + 0.14 * underNoseMask)
    * (1.0 - 0.84 * S.flashPos.w)
    * vec3f(1.14, 0.84, 0.72) * (1.0 - keyVis * 0.72);

  let totalE = S.keyRad.rgb * eKey * 0.84
    + S.fillRad.rgb * eFill * 0.95
    + S.rimRad.rgb * eRim * 1.15
    + flashDiff
    + roomAmb
    + shadowBounce;

  var albedo = vec3f(0.0);
  if (w.x > 0.001) {
    albedo += w.x * textureSampleLevel(skinAlbedoTex, linSamp, uv, 0, 0.0).rgb;
  }
  if (w.y > 0.001) {
    albedo += w.y * textureSampleLevel(skinAlbedoTex, linSamp, uv, 1, 0.0).rgb;
  }
  if (w.z > 0.001) {
    albedo += w.z * textureSampleLevel(skinAlbedoTex, linSamp, uv, 2, 0.0).rgb;
  }
  if (w.w > 0.001) {
    albedo += w.w * textureSampleLevel(skinAlbedoTex, linSamp, uv, 3, 0.0).rgb;
  }
  albedo *= 0.86;

  let kok = textureSampleLevel(hairKokTex, linSamp, uv, 0.0).rgb;
  let isLowerFace = smoothstep(0.64, 0.54, uv.y);
  let kokWeight = mix(mix(0.95, 0.45, w.w), S.renderParams.w * 0.82, isLowerFace);
  albedo *= mix(vec3f(1.0), kok, kokWeight);

  let melShift = S.skinParams.x;
  if (abs(melShift - 1.0) > 0.005) {
    albedo = pow(max(albedo, vec3f(1e-4)), vec3f(melShift * 0.92, melShift * 1.02, melShift * 1.12));
  }
  let flushShift = S.skinParams.y;
  if (abs(flushShift - 1.0) > 0.005) {
    let fDelta = flushShift - 1.0;
    albedo *= vec3f(1.0 + 0.14 * fDelta, 1.0 - 0.16 * fDelta, 1.0 - 0.20 * fDelta);
  }

  let preScatter = sqrt(max(albedo, vec3f(1e-4))) * totalE;
  let bounceAO = clamp(0.68 + 0.32 * keyVis + 0.18 * underChinMask, 0.45, 1.0);

  let hasTrans = select(0.0, 1.0, dot(backTrans, vec3f(1.0)) > 1e-4);
  textureStore(visOut, id.xy, vec4f(keyVis, rimVis, bounceAO, hasTrans));
  textureStore(transOut, id.xy, vec4f(backTrans, 1.0));
  textureStore(irradOut, id.xy, vec4f(preScatter, 1.0));
}
