import {
  PI,
  SceneUniforms,
  ShadowAtlasUniforms,
  computeSignedCoC,
  shadowAtlasUv,
} from "./common.wgsl";

struct EyeUniforms {
  leftMatrix: mat4x4f,
  rightMatrix: mat4x4f,
  eyeParams: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> E: EyeUniforms;
@group(0) @binding(2) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var wrapSamp: sampler;
@group(0) @binding(5) var irisTex: texture_2d_array<f32>;
@group(0) @binding(6) var irisHeightTex: texture_2d<f32>;
@group(0) @binding(7) var scleraTex: texture_2d<f32>;
@group(0) @binding(8) var causticTex: texture_2d<f32>;
@group(0) @binding(9) var shadowAtlas: texture_depth_2d;
@group(0) @binding(10) var shadowCmpSamp: sampler_comparison;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) localPos: vec3f,
  @location(2) socketPos: vec3f,
  @location(3) worldNorm: vec3f,
  @location(4) eyeSide: f32,
};

const EYE_R_MM: f32 = 11.6;
const CORNEA_T_MM: f32 = 12.55;
const IRIS_R_MM: f32 = 5.9;
const IOR_CORNEA: f32 = 1.336;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VsOut {
  let triVert = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(0u, 1u), vec2u(1u, 0u),
    vec2u(1u, 0u), vec2u(0u, 1u), vec2u(1u, 1u),
  )[vid % 6u];
  let q = vid / 6u;
  let segU = 44u;
  let segV = 24u;
  let a = f32((q % segU) + triVert.x) / f32(segU) * 2.0 * PI;
  let b = f32((q / segU) + triVert.y) / f32(segV) * 2.15;
  let dir = vec3f(sin(b) * cos(a), sin(b) * sin(a), cos(b));

  let rho = length(dir.xy) * EYE_R_MM;
  let corneaBlend = select(0.0, 1.0 - smoothstep(4.7, 6.2, rho), dir.z > 0.0);
  let bulgeMm = 0.94 * corneaBlend * max(0.0, 1.0 - (rho * rho) / (6.25 * 6.25));
  let posM = dir * (EYE_R_MM + bulgeMm) * 0.001;

  var m = E.rightMatrix;
  if (inst == 0u) {
    m = E.leftMatrix;
  }
  let wp = (m * vec4f(posM, 1.0)).xyz;
  let corneaNorm = normalize(vec3f(dir.xy * (1.0 + 0.36 * corneaBlend), dir.z));
  let wn = normalize((m * vec4f(corneaNorm, 0.0)).xyz);

  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let eyeCenter = m[3].xyz;
  let socketMm = (transpose(headRot) * (wp - eyeCenter)) * 1000.0;

  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.localPos = posM * 1000.0;
  out.socketPos = socketMm;
  out.worldNorm = wn;
  out.eyeSide = select(-1.0, 1.0, inst == 0u);
  return out;
}

fn fresnelCornea(cosTheta: f32) -> f32 {
  let c = clamp(cosTheta, 0.0, 1.0);
  let g = sqrt(IOR_CORNEA * IOR_CORNEA - 1.0 + c * c);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}

fn sampleIrisHeightMm(uv: vec2f, isLeft: bool) -> f32 {
  let h = textureSampleLevel(irisHeightTex, wrapSamp, uv, 0.0);
  let raw = select(h.g, h.r, isLeft);
  return raw * 0.32 - 0.14;
}

fn lidMarginY(xMm: f32, eyeSide: f32, blink: f32, ageW: vec4f) -> vec2f {
  let xNorm = clamp(xMm / 12.2, -1.0, 1.0);
  let arch = max(0.0, 1.0 - xNorm * xNorm);
  let upperBase = mix(4.65, 3.65, ageW.w) - 0.35 * ageW.z;
  let upperY = mix(upperBase * pow(arch, 0.68) - 0.35, -3.4, blink);
  let lowerY = -4.25 * pow(arch, 0.72) + 0.15 * xNorm * eyeSide + 0.55 * blink;
  return vec2f(upperY, lowerY);
}

fn softboxCatchlight(
  center: vec3f,
  halfU: vec3f,
  halfV: vec3f,
  rad: vec3f,
  P: vec3f,
  R: vec3f,
  soft: f32,
  withLashes: bool,
  socketPos: vec3f,
  upperLidY: f32,
) -> vec3f {
  let nL = normalize(cross(halfV, halfU));
  let denom = dot(R, nL);
  if (abs(denom) < 1e-5) {
    return vec3f(0.0);
  }
  let t = dot(center - P, nL) / denom;
  if (t <= 0.0) {
    return vec3f(0.0);
  }
  let hit = P + R * t - center;
  let u2 = dot(halfU, halfU);
  let v2 = dot(halfV, halfV);
  let uv = vec2f(dot(hit, halfU) / u2, dot(hit, halfV) / v2);
  let e = smoothstep(vec2f(1.0 + soft), vec2f(1.0 - soft), abs(uv));
  let hotCore = mix(0.68, 1.0, smoothstep(0.75, 0.32, max(abs(uv.x), abs(uv.y))));
  var lashAtten = 1.0;
  if (withLashes) {
    let distLid = max(0.0, upperLidY - socketPos.y);
    let combZone = smoothstep(2.4, 0.25, distLid);
    let lashPattern = 0.5 + 0.5 * sin(socketPos.x * 7.8 + distLid * 1.4 + sin(socketPos.x * 2.3) * 1.2);
    lashAtten = 1.0 - combZone * (0.28 + 0.42 * smoothstep(0.45, 0.85, lashPattern));
  }
  return rad * e.x * e.y * hotCore * lashAtten;
}

fn sampleEyeKeyVisibility(P: vec3f, N: vec3f) -> f32 {
  var sum = 0.0;
  let Pbias = P + N * 0.0055 + vec3f(0.0, 0.002, 0.004);
  for (var t = 0u; t < 6u; t += 2u) {
    let clip = SA.viewProj[t] * vec4f(Pbias, 1.0);
    let suv = shadowAtlasUv(clip, t);
    sum += textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv.xy, suv.z);
  }
  return sum * (1.0 / 3.0);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let displayMode = u32(S.renderParams.x);
  let coc = computeSignedCoC(S, in.worldPos);
  if (displayMode == 1u) {
    let N = normalize(in.worldNorm);
    let L = normalize(S.keyCenter.xyz - in.worldPos);
    let ndl = max(dot(N, L), 0.0);
    return vec4f(vec3f(0.45, 0.43, 0.41) * (0.14 + 0.52 * ndl), coc);
  }

  let N = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let mu = max(dot(N, V), 0.04);
  let F = fresnelCornea(mu);
  let isLeft = in.eyeSide > 0.0;

  var m = E.rightMatrix;
  if (isLeft) {
    m = E.leftMatrix;
  }
  let invRot = transpose(mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz));
  let localN = normalize(invRot * N);
  let localV = normalize(invRot * V);
  let refrLocal = refract(-localV, localN, 1.0 / IOR_CORNEA);

  let pMm = in.localPos;
  let rp = clamp(E.eyeParams.x, 0.95, 3.6);
  let rCornea = length(vec2f(pMm.x, pMm.y / 0.96));
  let isSclera = select(1.0, smoothstep(IRIS_R_MM - 0.35, IRIS_R_MM + 0.48, rCornea), pMm.z > 0.0);

  let tTop = max(0.0, (CORNEA_T_MM - 2.86 - pMm.z) / min(refrLocal.z, -0.22));
  let tBot = max(tTop + 0.05, (CORNEA_T_MM - 3.48 - pMm.z) / min(refrLocal.z, -0.22));
  var qIris = pMm.xy + refrLocal.xy * mix(tTop, tBot, 0.45);
  var hitT = mix(tTop, tBot, 0.45);
  var hitH = 0.0;
  if (isSclera < 0.98) {
    var prevT = tTop;
    for (var s = 1; s <= 10; s++) {
      let t = mix(tTop, tBot, f32(s) / 10.0);
      let qp = pMm + refrLocal * t;
      let rq = length(vec2f(qp.x, qp.y / 0.96));
      let uAng = fract(atan2(qp.y, qp.x) / (2.0 * PI) + 1.0);
      let uRho = clamp((rq - rp) / max(IRIS_R_MM - rp, 0.5), 0.0, 1.0);
      let zSurface = CORNEA_T_MM - 3.12 - 0.22 * (rq - rp) / max(IRIS_R_MM - rp, 0.5)
        + sampleIrisHeightMm(vec2f(uAng, uRho), isLeft);
      if (qp.z <= zSurface || s == 10) {
        hitT = mix(prevT, t, 0.5);
        let qMid = pMm + refrLocal * hitT;
        qIris = qMid.xy;
        hitH = sampleIrisHeightMm(vec2f(uAng, uRho), isLeft);
        break;
      }
      prevT = t;
    }
  }

  let rIris = length(vec2f(qIris.x, qIris.y / 0.96));
  let ang = fract(atan2(qIris.y, qIris.x) / (2.0 * PI) + 1.0);
  let rho = clamp((rIris - rp) / max(IRIS_R_MM - rp, 0.5), 0.0, 1.0);
  let layer = select(1, 0, isLeft);
  let irisSample = textureSample(irisTex, wrapSamp, vec2f(ang, rho), layer);
  let pupilMask = smoothstep(rp - 0.12, rp + 0.16, rIris);

  let duA = 0.004;
  let duR = 0.012;
  let hP_a = sampleIrisHeightMm(vec2f(ang + duA, rho), isLeft);
  let hM_a = sampleIrisHeightMm(vec2f(ang - duA, rho), isLeft);
  let hP_r = sampleIrisHeightMm(vec2f(ang, clamp(rho + duR, 0.0, 1.0)), isLeft);
  let hM_r = sampleIrisHeightMm(vec2f(ang, clamp(rho - duR, 0.0, 1.0)), isLeft);
  let ur = normalize(qIris + vec2f(1e-5, 0.0));
  let ut = vec2f(-ur.y, ur.x);
  let gradR = (hP_r - hM_r) / max(2.0 * duR * (IRIS_R_MM - rp), 0.05);
  let gradT = (hP_a - hM_a) / max(2.0 * duA * 2.0 * PI * max(rIris, 1.0), 0.05);
  let irisNormLocal = normalize(vec3f(-(ur * gradR + ut * gradT) * 1.1, 1.0));

  let lKeyDir = normalize(S.keyCenter.xyz - in.worldPos);
  let lKeyLocal = normalize(invRot * lKeyDir);
  var reliefShadow = 1.0;
  if (isSclera < 0.98 && pupilMask > 0.05) {
    let stepDir = lKeyLocal.xy / max(lKeyLocal.z, 0.35);
    for (var j = 1; j <= 4; j++) {
      let sMm = f32(j) * 0.08;
      let qS = qIris + stepDir * sMm;
      let rS = length(vec2f(qS.x, qS.y / 0.96));
      let aS = fract(atan2(qS.y, qS.x) / (2.0 * PI) + 1.0);
      let rhS = clamp((rS - rp) / max(IRIS_R_MM - rp, 0.5), 0.0, 1.0);
      let hS = sampleIrisHeightMm(vec2f(aS, rhS), isLeft);
      reliefShadow = min(reliefShadow, 1.0 - 0.55 * smoothstep(0.0, 0.035 + 0.25 * sMm, hS - hitH - sMm * 0.35));
    }
  }

  let caustUv = clamp(qIris / 12.8 + 0.5, vec2f(0.02), vec2f(0.98));
  let causticVal = textureSample(causticTex, linSamp, caustUv).r;
  let oppositeGlow = smoothstep(-0.08, 0.92, -dot(ur, normalize(lKeyLocal.xy + vec2f(1e-4))))
    * smoothstep(rp + 0.25, IRIS_R_MM - 0.55, rIris);

  let limbalDark = 1.0 - 0.54 * smoothstep(4.45, 5.65, rIris);
  let arcus = S.ageWeights.w * 0.24 * smoothstep(4.65, 5.15, rIris) * smoothstep(5.85, 5.35, rIris);

  let stromaAO = irisSample.a * irisSample.a;
  var irisCol = irisSample.rgb * limbalDark * mix(0.55, 1.12, stromaAO);
  let irisLuma = dot(irisCol, vec3f(0.2126, 0.7152, 0.0722));
  irisCol = mix(vec3f(irisLuma), irisCol, 0.88);
  irisCol = mix(irisCol, vec3f(0.42, 0.44, 0.46), arcus);
  irisCol = mix(vec3f(0.0055, 0.0050, 0.0048), irisCol, pupilMask);

  let arcMm = EYE_R_MM * acos(clamp(pMm.z / max(length(pMm), 1.0), -1.0, 1.0));
  let scUv = clamp(normalize(pMm.xy + vec2f(1e-5)) * (arcMm / 36.0) + 0.5, vec2f(0.01), vec2f(0.99));
  let vein = textureSample(scleraTex, linSamp, scUv).rgb;
  let cornerDist = smoothstep(6.6, 13.4, arcMm);
  let oldYellow = S.ageWeights.z * 0.08 + S.ageWeights.w * 0.18;
  var scleraCol = mix(vec3f(0.48, 0.44, 0.41), vec3f(0.40, 0.25, 0.23), cornerDist * 0.78);
  scleraCol *= vec3f(1.0, 1.0 - 0.42 * oldYellow, 1.0 - 0.82 * oldYellow);
  scleraCol *= exp(-vein.r * vec3f(0.20, 1.25, 1.18) * (0.8 + 0.55 * S.ageWeights.w));
  scleraCol *= mix(vec3f(0.62, 0.62, 0.64), vec3f(1.0), smoothstep(5.5, 7.6, arcMm));

  let lids = lidMarginY(in.socketPos.x, in.eyeSide, E.eyeParams.y, S.ageWeights);
  let distUpper = max(0.0, lids.x - in.socketPos.y);
  let distLower = max(0.0, in.socketPos.y - lids.y);
  let distCorner = smoothstep(7.2, 12.0, abs(in.socketPos.x));

  let upperLidShadow = (1.0 - vec3f(0.32, 0.40, 0.44) * exp(-distUpper / 2.2))
    * (1.0 - vec3f(0.42, 0.54, 0.60) * exp(-(distUpper * distUpper) / 2.0));
  let lowerLidAO = mix(0.58, 1.0, smoothstep(0.0, 2.2, distLower));
  let cornerAO = mix(1.0, 0.54, distCorner);
  let socketShadow = upperLidShadow * lowerLidAO * cornerAO;

  let keyVis = sampleEyeKeyVisibility(in.worldPos, N);
  let sideShade = select(1.0, 0.80, isLeft);
  let eyeKeyVis = mix(0.64, 1.0, keyVis) * sideShade;

  let ndlKey = max(dot(N, lKeyDir), 0.0);
  let ndlIris = clamp(dot(irisNormLocal, lKeyLocal), 0.25, 1.0);
  let lFillDir = normalize(S.fillCenter.xyz - in.worldPos);
  let ndlFill = max(dot(N, lFillDir), 0.0);

  let roomAmb = vec3f(0.085, 0.085, 0.090) * (1.0 - 0.68 * S.flashPos.w) * (0.45 + 0.55 * lowerLidAO);
  let irisLight = S.keyRad.rgb * (0.14 + 0.46 * ndlKey * ndlIris * reliefShadow + 0.34 * oppositeGlow * (0.55 + causticVal)) * eyeKeyVis
    + S.fillRad.rgb * (0.18 + 0.38 * ndlFill)
    + roomAmb;
  let scleraLight = S.keyRad.rgb * (0.10 + 0.44 * ndlKey) * eyeKeyVis
    + S.fillRad.rgb * (0.16 + 0.36 * ndlFill)
    + roomAmb * 0.85;

  var flashE = vec3f(0.0);
  var flashCatch = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = dot(toF, toF) + 0.042;
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.32, 0.88, dot(-fL, S.flashDir.xyz));
    let faceBounce = vec3f(0.24, 0.19, 0.16) * (0.28 + 0.72 * spot);
    flashE = vec3f(1.22, 1.12, 0.98) * spot * (0.18 + 0.82 * max(dot(N, fL), 0.0)) * 0.44 / fDist2 + faceBounce;
    let R = reflect(-V, N);
    flashCatch = vec3f(2.8, 2.5, 2.2) * pow(max(dot(R, fL), 0.0), 160.0) * (0.25 + 0.75 * spot) * 0.55 / fDist2;
  }

  let shadedIris = (irisCol / PI) * (irisLight + flashE) * socketShadow;
  let shadedSclera = (scleraCol / PI) * (scleraLight + flashE) * socketShadow;
  let baseEye = mix(shadedIris, shadedSclera, isSclera);

  if (displayMode == 2u) {
    return vec4f(mix(irisCol, scleraCol, isSclera), coc);
  }
  if (displayMode == 3u) {
    return vec4f(mix(irisCol, scleraCol, isSclera) * 0.20, coc);
  }

  let R = reflect(-V, N);
  let catchSoft = mix(0.045, 0.24, isSclera);
  let cKey = softboxCatchlight(
    S.keyCenter.xyz,
    S.keyHalfU.xyz * 0.85,
    S.keyHalfV.xyz * 0.85,
    S.keyRad.rgb * 3.1,
    in.worldPos,
    R,
    catchSoft,
    true,
    in.socketPos,
    lids.x,
  );
  let cFill = softboxCatchlight(
    S.fillCenter.xyz,
    S.fillHalfU.xyz * 0.72,
    S.fillHalfV.xyz * 0.72,
    S.fillRad.rgb * 0.95,
    in.worldPos,
    R,
    catchSoft + 0.10,
    false,
    in.socketPos,
    lids.x,
  );
  let cRim = softboxCatchlight(
    S.rimCenter.xyz,
    S.rimHalfU.xyz,
    S.rimHalfV.xyz,
    S.rimRad.rgb * 0.75,
    in.worldPos,
    R,
    catchSoft + 0.12,
    false,
    in.socketPos,
    lids.x,
  );

  let lidReflMask = smoothstep(0.15, 1.35, distUpper);
  let reflectMask = mix(1.0, 0.34, isSclera) * lidReflMask;
  let specRefl = (cKey + cFill + cRim + flashCatch) * F * reflectMask * 2.4;

  let meniscusBand = smoothstep(1.35, 0.25, distLower) * smoothstep(-0.35, 0.12, distLower)
    * smoothstep(10.5, 5.0, abs(in.socketPos.x));
  let meniscusN = normalize(N + vec3f(0.0, 0.42, 0.25));
  let meniscusH = normalize(lKeyDir + V);
  let meniscusSpec = pow(max(dot(meniscusN, meniscusH), 0.0), 96.0)
    * S.keyRad.rgb * (0.28 + 0.45 * eyeKeyVis) * meniscusBand * (1.0 + 0.7 * S.envParams.x);

  let finalCol = max(baseEye * (1.0 - F * 0.55) + specRefl + meniscusSpec, vec3f(0.0));
  return vec4f(finalCol, coc);
}
