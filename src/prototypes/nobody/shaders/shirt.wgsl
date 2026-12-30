import {
  PI,
  SceneUniforms,
  ShadowAtlasUniforms,
  computeSignedCoC,
  evalIrradianceVec,
  noise2,
  shadowAtlasUv,
  softboxDiffuseVec,
  studioBackdrop,
  studioRoomIrradiance,
} from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(2) var shadowAtlas: texture_depth_2d;
@group(0) @binding(3) var shadowCmpSamp: sampler_comparison;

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
  @location(4) eKeyVec: vec3f,
  @location(5) eFillVec: vec3f,
  @location(6) eRimVec: vec3f,
};

fn sampleShirtKeyVis(P: vec3f, N: vec3f) -> f32 {
  let Pbias = P + N * 0.0014;
  let clip0 = SA.viewProj[1] * vec4f(Pbias, 1.0);
  let suv0 = shadowAtlasUv(clip0, 1u);
  let v0 = textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv0.xy, suv0.z);
  let clip1 = SA.viewProj[4] * vec4f(Pbias, 1.0);
  let suv1 = shadowAtlasUv(clip1, 4u);
  let v1 = textureSampleCompareLevel(shadowAtlas, shadowCmpSamp, suv1.xy, suv1.z);
  return 0.5 * (v0 + v1);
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

  let n = normalize(in.norm / S.shirtScale.xyz);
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
  out.eKeyVec = softboxDiffuseVec(S.keyCenter.xyz, S.keyHalfU.xyz, S.keyHalfV.xyz, wp);
  out.eFillVec = softboxDiffuseVec(S.fillCenter.xyz, S.fillHalfU.xyz, S.fillHalfV.xyz, wp);
  out.eRimVec = softboxDiffuseVec(S.rimCenter.xyz, S.rimHalfU.xyz, S.rimHalfV.xyz, wp);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N0 = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let displayMode = u32(S.renderParams.x);
  let coc = computeSignedCoC(S, in.worldPos);

  let dp1 = dpdx(in.worldPos);
  let dp2 = dpdy(in.worldPos);
  let duv1 = dpdx(in.uv);
  let duv2 = dpdy(in.uv);
  let det = duv1.x * duv2.y - duv1.y * duv2.x;
  let invDet = select(0.0, 1.0 / det, abs(det) > 1e-10);
  let tRaw = (dp1 * duv2.y - dp2 * duv1.y) * invDet;
  let T = normalize(tRaw - N0 * dot(N0, tRaw) + vec3f(1e-6, 0.0, 0.0));
  let B = normalize(cross(N0, T));

  let ribFreq = select(280.0, 126.0, in.isRib > 0.5);
  let knitX = sin(in.uv.x * ribFreq * 2.0 * PI);
  let knitY = sin(in.uv.y * 210.0 * 2.0 * PI + 0.5 * knitX);
  let knitNoise = noise2(in.uv * vec2f(150.0, 105.0)) - 0.5;
  let ribAmp = select(0.045, 0.14, in.isRib > 0.5);
  let N = normalize(N0 - T * (knitX * ribAmp + knitNoise * 0.05) - B * (knitY * 0.03));

  let wet = S.envParams.x * smoothstep(-0.28, -0.14, in.worldPos.y) * 0.7;
  let baseAlbedo = vec3f(0.0085, 0.0088, 0.0096)
    * (1.0 + 0.12 * knitNoise + 0.08 * knitX * select(0.35, 1.0, in.isRib > 0.5))
    * mix(1.0, 0.45, wet);
  let clayAlbedo = vec3f(0.34, 0.32, 0.30);
  let albedo = select(baseAlbedo, clayAlbedo, displayMode == 1u);

  if (displayMode == 2u) {
    return vec4f(baseAlbedo * 3.0, coc);
  }
  if (displayMode == 3u) {
    let grid = abs(fract(in.uv * vec2f(160.0, 48.0) - 0.5));
    let wire = 1.0 - smoothstep(0.0, 0.08, min(grid.x, grid.y));
    return vec4f(mix(vec3f(0.015), vec3f(0.55, 0.62, 0.68), wire), coc);
  }

  let keyVis = mix(0.22, 1.0, sampleShirtKeyVis(in.worldPos, N0));
  let eKey = S.keyRad.rgb * evalIrradianceVec(in.eKeyVec, N) * keyVis;
  let eFill = S.fillRad.rgb * evalIrradianceVec(in.eFillVec, N);
  let eRim = S.rimRad.rgb * evalIrradianceVec(in.eRimVec, N);

  var eFlash = vec3f(0.0);
  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = max(dot(toF, toF), 0.01);
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.60, 0.94, dot(-fL, S.flashDir.xyz));
    eFlash = vec3f(1.25, 1.18, 1.06) * spot * max(dot(N, fL), 0.0) * 0.45 / fDist2;
  }

  let ambient = studioRoomIrradiance(N0, S.flashPos.w) * 0.55;
  let totalE = eKey + eFill + eRim + eFlash + ambient;

  let nv = max(dot(N, V), 0.04);
  let sheenF = pow(1.0 - nv, 3.8);
  let lKey = normalize(S.keyCenter.xyz - in.worldPos);
  let lRim = normalize(S.rimCenter.xyz - in.worldPos);
  let hKey = normalize(lKey + V);
  let hRim = normalize(lRim + V);
  let sheenKey = pow(max(1.0 - dot(N, hKey) * dot(N, hKey), 0.001), 1.8) * max(dot(N, lKey), 0.0) * keyVis;
  let sheenRim = pow(max(1.0 - dot(N, hRim) * dot(N, hRim), 0.001), 1.8) * max(dot(N, lRim), 0.0);

  let sheenCol = vec3f(0.018, 0.019, 0.021) * mix(1.0, 0.3, wet);
  var col = (albedo / PI) * totalE
    + sheenCol * (sheenKey * S.keyRad.rgb * 0.12 + sheenRim * S.rimRad.rgb * 0.32 + ambient * sheenF * 0.25);

  if (in.worldPos.y < -0.189) {
    let bottomVignette = smoothstep(-0.31, -0.19, in.worldPos.y);
    let bg = studioBackdrop(S, S.cameraPos.xyz, normalize(in.worldPos - S.cameraPos.xyz));
    col = mix(bg * 0.12, col, bottomVignette);
  }

  return vec4f(col, coc);
}
