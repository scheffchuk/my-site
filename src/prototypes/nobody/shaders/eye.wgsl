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

struct EyeUniforms {
  leftMatrix: mat4x4f,
  rightMatrix: mat4x4f,
  eyeParams: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> E: EyeUniforms;
@group(0) @binding(2) var linSamp: sampler;
@group(0) @binding(3) var wrapSamp: sampler;
@group(0) @binding(4) var irisTex: texture_2d_array<f32>;
@group(0) @binding(5) var scleraTex: texture_2d<f32>;
@group(0) @binding(6) var causticTex: texture_2d<f32>;
@group(0) @binding(7) var shadowTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) localPos: vec3f,
  @location(2) worldNorm: vec3f,
  @location(3) eyeSide: f32,
  @location(4) lightClip: vec4f,
};

const PI: f32 = 3.14159265;
const EYE_R_MM: f32 = 11.6;
const CORNEA_R_MM: f32 = 7.8;
const CORNEA_T_MM: f32 = 12.55;
const IRIS_R_MM: f32 = 5.9;
const IOR_CORNEA: f32 = 1.336;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VsOut {
  let triVert = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(0u, 1u), vec2u(1u, 0u),
    vec2u(1u, 0u), vec2u(0u, 1u), vec2u(1u, 1u)
  )[vid % 6u];
  let q = vid / 6u;
  let segU = 40u;
  let segV = 22u;
  let a = f32((q % segU) + triVert.x) / f32(segU) * 2.0 * PI;
  let b = f32((q / segU) + triVert.y) / f32(segV) * 2.15;
  let dir = vec3f(sin(b) * cos(a), sin(b) * sin(a), cos(b));

  let rho = length(dir.xy) * EYE_R_MM;
  let corneaBlend = select(0.0, 1.0 - smoothstep(4.8, 6.2, rho), dir.z > 0.0);
  let bulgeMm = 0.92 * corneaBlend * max(0.0, 1.0 - (rho * rho) / (6.3 * 6.3));
  let posM = dir * (EYE_R_MM + bulgeMm) * 0.001;

  var m = E.rightMatrix;
  if (inst == 0u) {
    m = E.leftMatrix;
  }
  let wp = (m * vec4f(posM, 1.0)).xyz;
  let corneaNorm = normalize(vec3f(dir.xy * (1.0 + 0.35 * corneaBlend), dir.z));
  let wn = normalize((m * vec4f(corneaNorm, 0.0)).xyz);

  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.localPos = posM * 1000.0;
  out.worldNorm = wn;
  out.eyeSide = select(-1.0, 1.0, inst == 0u);
  out.lightClip = S.lightViewProj * vec4f(wp, 1.0);
  return out;
}

fn fresnelCornea(cosTheta: f32) -> f32 {
  let c = clamp(cosTheta, 0.0, 1.0);
  let g = sqrt(IOR_CORNEA * IOR_CORNEA - 1.0 + c * c);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}

fn softboxCatchlight(center: vec3f, halfU: vec3f, halfV: vec3f, rad: vec3f, P: vec3f, R: vec3f, soft: f32) -> vec3f {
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
  let hotCore = mix(0.65, 1.0, smoothstep(0.75, 0.35, max(abs(uv.x), abs(uv.y))));
  return rad * e.x * e.y * hotCore;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let displayMode = u32(S.renderParams.x);
  if (displayMode == 1u) {
    let N = normalize(in.worldNorm);
    let L = normalize(S.keyCenter.xyz - in.worldPos);
    let ndl = max(dot(N, L), 0.0);
    return vec4f(vec3f(0.42, 0.39, 0.36) * (0.08 + 0.52 * ndl), 1.0);
  }

  let N = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let mu = max(dot(N, V), 0.04);
  let F = fresnelCornea(mu);

  var m = E.rightMatrix;
  if (in.eyeSide > 0.0) {
    m = E.leftMatrix;
  }
  let invRot = transpose(mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz));
  let localN = normalize(invRot * N);
  let localV = normalize(invRot * V);
  let refrLocal = refract(-localV, localN, 1.0 / IOR_CORNEA);

  let pMm = in.localPos;
  let irisPlaneZ = CORNEA_T_MM - 3.15;
  let tIris = max(0.0, (irisPlaneZ - pMm.z) / min(refrLocal.z, -0.25));
  let qIris = pMm.xy + refrLocal.xy * tIris;

  let rp = clamp(E.eyeParams.x, 0.95, 3.6);
  let rCornea = length(vec2f(pMm.x, pMm.y / 0.96));
  let isSclera = select(1.0, smoothstep(IRIS_R_MM - 0.35, IRIS_R_MM + 0.45, rCornea), pMm.z > 0.0);

  let rIris = length(vec2f(qIris.x, qIris.y / 0.96));
  let ang = fract(atan2(qIris.y, qIris.x) / (2.0 * PI) + 1.0);
  let rho = clamp((rIris - rp) / max(IRIS_R_MM - rp, 0.5), 0.0, 1.0);
  let layer = select(1, 0, in.eyeSide > 0.0);
  let irisSample = textureSample(irisTex, wrapSamp, vec2f(ang, rho), layer);
  let pupilMask = smoothstep(rp - 0.14, rp + 0.18, rIris);

  let lKeyDir = normalize(S.keyCenter.xyz - in.worldPos);
  let lKeyLocal = normalize(invRot * lKeyDir);
  let caustUv = clamp(qIris / 12.8 + 0.5, vec2f(0.02), vec2f(0.98));
  let causticVal = textureSample(causticTex, linSamp, caustUv).r;
  let oppositeGlow = smoothstep(-0.1, 0.9, -dot(normalize(qIris + vec2f(1e-4)), normalize(lKeyLocal.xy + vec2f(1e-4))))
    * smoothstep(rp + 0.3, IRIS_R_MM - 0.5, rIris);

  let limbalDark = 1.0 - 0.58 * smoothstep(4.5, 5.65, rIris);
  let arcus = S.ageWeights.w * 0.22 * smoothstep(4.65, 5.15, rIris) * smoothstep(5.85, 5.35, rIris);

  var irisCol = irisSample.rgb * limbalDark * mix(0.62, 1.15, irisSample.a);
  let irisLuma = dot(irisCol, vec3f(0.2126, 0.7152, 0.0722));
  irisCol = mix(vec3f(irisLuma), irisCol, 0.80);
  irisCol = mix(irisCol, vec3f(0.46, 0.48, 0.49), arcus);
  irisCol = mix(vec3f(0.004, 0.004, 0.005), irisCol, pupilMask);

  let arcMm = EYE_R_MM * acos(clamp(pMm.z / max(length(pMm), 1.0), -1.0, 1.0));
  let scUv = clamp(normalize(pMm.xy + vec2f(1e-5)) * (arcMm / 36.0) + 0.5, vec2f(0.01), vec2f(0.99));
  let vein = textureSample(scleraTex, linSamp, scUv).rgb;
  let cornerDist = smoothstep(7.2, 13.8, arcMm);
  let oldYellow = S.ageWeights.z * 0.06 + S.ageWeights.w * 0.14;
  var scleraCol = mix(vec3f(0.66, 0.62, 0.58), vec3f(0.54, 0.38, 0.35), cornerDist * 0.72);
  scleraCol *= vec3f(1.0, 1.0 - 0.45 * oldYellow, 1.0 - 0.85 * oldYellow);
  scleraCol *= exp(-vein.r * vec3f(0.18, 1.15, 1.10) * (0.75 + 0.6 * S.ageWeights.w));
  scleraCol *= mix(vec3f(0.62, 0.62, 0.64), vec3f(1.0), smoothstep(5.6, 7.6, arcMm));

  let lidShadow = mix(0.18, 1.0, smoothstep(4.2, -1.2, pMm.y))
    * mix(0.52, 1.0, smoothstep(-5.8, -1.6, pMm.y));
  let shNdc = in.lightClip.xyz / in.lightClip.w;
  let shUv = vec2f(shNdc.x * 0.5 + 0.5, 0.5 - shNdc.y * 0.5);
  let shSample = textureSampleLevel(shadowTex, linSamp, clamp(shUv, vec2f(0.002), vec2f(0.998)), 0.0).r;
  let keyMapVis = select(0.28, 1.0, shNdc.z - 0.0045 <= shSample);
  let browSocketShadow = mix(0.38, 1.0, smoothstep(0.0, 0.65, dot(N, lKeyDir) + 0.22)) * mix(0.45, 1.0, keyMapVis);

  let ndlKey = max(dot(N, lKeyDir), 0.0);
  let lFillDir = normalize(S.fillCenter.xyz - in.worldPos);
  let ndlFill = max(dot(N, lFillDir), 0.0);

  let irisLight = S.keyRad.rgb * (0.14 + 0.48 * ndlKey + 0.28 * oppositeGlow * (0.6 + causticVal)) * browSocketShadow
    + S.fillRad.rgb * (0.14 + 0.36 * ndlFill)
    + vec3f(0.075, 0.078, 0.082) * (1.0 - 0.78 * S.flashPos.w);
  let scleraLight = S.keyRad.rgb * (0.10 + 0.46 * ndlKey) * browSocketShadow
    + S.fillRad.rgb * (0.12 + 0.36 * ndlFill)
    + vec3f(0.068, 0.068, 0.072) * (1.0 - 0.78 * S.flashPos.w);

  var flashE = vec3f(0.0);
  var flashCatch = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = dot(toF, toF) + 0.048;
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.52, 0.92, dot(-fL, S.flashDir.xyz));
    flashE = vec3f(1.22, 1.12, 0.98) * spot * max(dot(N, fL), 0.0) * 0.14 / fDist2;
    let R = reflect(-V, N);
    flashCatch = vec3f(2.0, 1.85, 1.6) * pow(max(dot(R, fL), 0.0), 180.0) * spot * 0.35 / fDist2;
  }

  let shadedIris = (irisCol / PI) * (irisLight + flashE) * lidShadow;
  let shadedSclera = (scleraCol / PI) * (scleraLight + flashE) * lidShadow;
  let baseEye = mix(shadedIris, shadedSclera, isSclera);

  let R = reflect(-V, N);
  let catchSoft = mix(0.05, 0.22, isSclera);
  let cKey = softboxCatchlight(S.keyCenter.xyz, S.keyHalfU.xyz * 0.92, S.keyHalfV.xyz * 0.92, S.keyRad.rgb * 2.45, in.worldPos, R, catchSoft);
  let cFill = softboxCatchlight(S.fillCenter.xyz, S.fillHalfU.xyz * 0.75, S.fillHalfV.xyz * 0.75, S.fillRad.rgb * 0.85, in.worldPos, R, catchSoft + 0.08);
  let cRim = softboxCatchlight(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, S.rimRad.rgb * 0.65, in.worldPos, R, catchSoft + 0.10);

  let reflectMask = mix(1.0, 0.32, isSclera) * smoothstep(5.4, 1.2, pMm.y);
  let specRefl = (cKey + cFill + cRim + flashCatch) * F * reflectMask * 2.15;

  let meniscus = smoothstep(-3.1, -4.4, pMm.y) * smoothstep(-5.5, -4.5, pMm.y)
    * smoothstep(0.0, 0.5, dot(N, lKeyDir) + 0.2) * S.keyRad.rgb * 0.08;

  let finalCol = baseEye * (1.0 - F * 0.6) + specRefl + meniscus;
  return vec4f(finalCol, 1.0);
}
