// Procedural reversed-Z radial ocean mesh (384 rings x 512 segments out to 50 km):
// - Displaces vertices with 1000 m swell + 120 m waves (cell-size faded to prevent moire)
// - Shades fragments with 3 FFT cascades + 51 deg rotated micro-octave, dual-normal filtering,
//   exact LEAN lost slope variance, 4-tap tilted-facet sky & cloud reflection, Heitz GGX solar/lunar
//   glitter, sharpness/angle-gated crest SSS, persistent Worley foam lace, bubble halos, and haze.

import {
  OceanSceneUniforms,
  cascadeFadeRange,
  evalBacklitCrestGlow,
  evalMoonIlluminance,
  evalNightSkyGlow,
  evalSkyAmbient,
  evalStellarRadiance,
  evalSunIlluminance,
  evalThinClouds,
  evalWorleyFoamLace,
  evaluateDualOceanSurface,
  ggxWaterSpecular,
  reflectAboveHorizon,
  sampleCascadesDisplacement,
  sampleSkyAtmo,
  schlickFresnel,
} from "./ocean-common.wgsl";

const RINGS: u32 = 384u;
const SEGMENTS: u32 = 512u;
const RING_GROWTH: f32 = 1.02;
const RING_SCALE: f32 = 25.0;
const TAU: f32 = 6.283185307179586;
const PI: f32 = 3.141592653589793;
const F0_WATER: f32 = 0.02;
// Characteristic whitecap length along view (metres) for grazing horizon coverage clamping
const WHITECAP_METRES: f32 = 6.0;

const WATER_BODY_COLOR: vec3<f32> = vec3<f32>(0.0032, 0.0155, 0.0205);
const BUBBLE_COLOR: vec3<f32> = vec3<f32>(0.02, 0.072, 0.068);
const FOAM_COLOR: vec3<f32> = vec3<f32>(0.90, 0.92, 0.94);

@group(0) @binding(0) var<uniform> scene: OceanSceneUniforms;
@group(0) @binding(1) var repeatSampler: sampler;
@group(0) @binding(2) var clampSampler: sampler;
@group(0) @binding(3) var starSampler: sampler;
@group(0) @binding(4) var field0Tex: texture_2d<f32>;
@group(0) @binding(5) var field1Tex: texture_2d<f32>;
@group(0) @binding(6) var field2Tex: texture_2d<f32>;
@group(0) @binding(7) var foamTex: texture_2d<f32>;
@group(0) @binding(8) var transTex: texture_2d<f32>;
@group(0) @binding(9) var skyViewTex: texture_2d<f32>;
@group(0) @binding(10) var starTex: texture_2d<f32>;

struct VertexOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) rest: vec2<f32>,
  @location(2) @interpolate(flat) sunLight: vec3<f32>,
  @location(3) @interpolate(flat) moonLight: vec3<f32>,
  @location(4) @interpolate(flat) ambient: vec3<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  var corners = array<vec2<u32>, 6>(
    vec2<u32>(0u, 0u), vec2<u32>(1u, 0u), vec2<u32>(0u, 1u),
    vec2<u32>(0u, 1u), vec2<u32>(1u, 0u), vec2<u32>(1u, 1u),
  );
  let cell = vi / 6u;
  let corner = corners[vi % 6u];
  let segment = cell % SEGMENTS + corner.x;
  let ring = cell / SEGMENTS + corner.y;

  let radius = RING_SCALE * (pow(RING_GROWTH, f32(ring)) - 1.0);
  let angle = TAU * f32(segment) / f32(SEGMENTS);
  let rest = scene.cameraPosTime.xz + radius * vec2<f32>(cos(angle), sin(angle));

  let cellMetres = (RING_GROWTH - 1.0) * (radius + RING_SCALE);
  let fade = cascadeFadeRange(scene.patchSizes.xyz, cellMetres, 2.0, 6.0);
  // Keep 15 m ripples fragment-only; displace mesh by swell + waves
  let dispWeights = vec3<f32>(fade.x, fade.y, 0.0);
  let displacement = sampleCascadesDisplacement(
    field0Tex,
    field1Tex,
    field2Tex,
    repeatSampler,
    scene.patchSizes.xyz,
    dispWeights,
    rest,
  );
  let world = vec3<f32>(rest.x, 0.0, rest.y) + displacement;

  var out: VertexOut;
  out.clip = scene.viewProjection * vec4<f32>(world, 1.0);
  out.world = world;
  out.rest = rest;
  out.sunLight = evalSunIlluminance(transTex, clampSampler, scene.sunDir);
  out.moonLight = evalMoonIlluminance(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night);
  out.ambient = evalSkyAmbient(transTex, skyViewTex, clampSampler, scene);
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let toEye = scene.cameraPosTime.xyz - in.world;
  let distance = max(length(toEye), 1e-4);
  let view = toEye / distance;

  // Hardware screen-space derivatives give exact anisotropic pixel footprint on the sea
  let ax = length(dpdx(in.rest));
  let ay = length(dpdy(in.rest));
  let footprint = sqrt(max(ax * ay, 1e-8));
  let longAxis = max(ax, ay);

  let surface = evaluateDualOceanSurface(
    field0Tex,
    field1Tex,
    field2Tex,
    repeatSampler,
    scene,
    in.rest,
    footprint,
    longAxis,
  );
  let n = surface.normal;
  let sunDir = scene.sunDir.xyz;
  let moonDir = normalize(scene.moonDir.xyz);

  // Persistent swell foam trail (split-precision rg16float) + instantaneous swell/wave crest breaking
  let foamScale = scene.slopeVariance.w;
  let foamRg = textureSampleLevel(foamTex, repeatSampler, in.rest / scene.patchSizes.x, 0.0).rg;
  let mapFoam = clamp((foamRg.x + foamRg.y) * foamScale, 0.0, 1.0);
  let instant = clamp(((0.82 - surface.jacobian) / 0.16) * foamScale, 0.0, 1.0);
  let density = clamp(max(mapFoam, instant), 0.0, 1.0);

  // Clamp far whitecap coverage by grazing pixel footprint so horizon crests don't become bright dashes
  let flatLong = ax * distance / max(scene.cameraPosTime.y, 1.0);
  let spread = min(1.0, WHITECAP_METRES / max(max(longAxis, flatLong), 1e-4));
  let foam =
    evalWorleyFoamLace(scene.windMicro.xy, density, in.rest, sqrt(footprint * longAxis)) *
    spread *
    (1.0 - smoothstep(800.0, 3000.0, distance));

  // Subsurface bubble halo under & around foam patches
  let halo = clamp(density * 1.6, 0.0, 1.0) * (1.0 - foam);
  let scatterColor = WATER_BODY_COLOR + BUBBLE_COLOR * halo;

  let nv = max(dot(n, view), 1e-4);
  let fresnel = schlickFresnel(nv, F0_WATER);

  // 4-tap tilted-facet sky reflection weighted by visible micro-facets + Fresnel
  let ns = surface.skyNormal;
  let rMain = reflectAboveHorizon(ns, view);
  let sigma = sqrt(max(surface.skyLost, 0.0));
  let reflStarLod = clamp(6.5 + sigma * 18.0, 6.5, 10.0);

  var skySum = vec3<f32>(0.0);
  var weightSum = 0.0;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * (0.5 * PI);
    let ni = normalize(ns - sigma * vec3<f32>(cos(a), 0.0, sin(a)));
    let nvi = dot(ni, view);
    let ri = reflectAboveHorizon(ni, view);
    let ri2 = normalize(vec3<f32>(ri.x, max(ri.y, 0.01), ri.z));
    let wi = max(nvi, 0.0) + 1e-3;
    let fi = schlickFresnel(max(nvi, 1e-4), F0_WATER);
    let skyTap =
      sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, ri2) +
      evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, ri2) +
      evalStellarRadiance(starTex, starSampler, scene, ri2, 0.02, reflStarLod);
    skySum += wi * fi * skyTap;
    weightSum += wi;
  }
  let skyRefl = skySum / max(weightSum * fresnel, 1e-4);

  // Reflect high thin clouds blurred by reflection derivative + lost slope deviation
  let reflBlur = 0.03 + 4.0 * max(length(dpdx(rMain)), length(dpdy(rMain))) + 2.0 * sigma;
  let reflectedSky = evalThinClouds(
    scene,
    rMain,
    reflBlur,
    in.sunLight,
    in.moonLight,
    in.ambient,
    skyRefl,
  );

  // Energy-conserving Heitz GGX solar & lunar glitter
  let sunSpec = ggxWaterSpecular(surface.roughness, F0_WATER, n, view, sunDir, in.sunLight);
  let moonSpec = ggxWaterSpecular(surface.roughness, F0_WATER, n, view, moonDir, in.moonLight);

  // Water body diffuse upwelling + sharpness/angle-gated backlit crest SSS
  let sunNl = max(dot(n, sunDir), 0.0);
  let moonNl = max(dot(n, moonDir), 0.0);
  let body = scatterColor * (in.ambient * 1.45 + (in.sunLight * sunNl + in.moonLight * moonNl) * (1.0 / PI));
  let crestGlow = evalBacklitCrestGlow(n, view, sunDir, in.sunLight, in.world.y, surface.jacobian, distance);

  var water = fresnel * reflectedSky + sunSpec + moonSpec + (1.0 - fresnel) * (body + crestGlow);

  // Wrapped diffuse lighting for foam so backlit wave-crest whitecaps glow naturally
  let sunWrap = clamp(0.5 + 0.5 * dot(n, sunDir), 0.0, 1.0);
  let moonWrap = clamp(0.5 + 0.5 * dot(n, moonDir), 0.0, 1.0);
  let foamLit = FOAM_COLOR * (in.ambient * 1.2 + (in.sunLight * sunWrap + in.moonLight * moonWrap) * (1.0 / PI));
  var color = mix(water, foamLit, foam);

  // Exponential horizon haze blending smoothly into the sky just above the horizon
  let hazeDist = max(scene.rayRightHaze.w, 100.0);
  let hazeAmount = 1.0 - exp(-distance * (0.69314718 / hazeDist));
  let horizDir = normalize(vec3<f32>(-view.x, 0.0025, -view.z));
  let horizSky =
    sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, horizDir) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, horizDir);
  color = mix(color, horizSky, hazeAmount);

  // Pre-expose into rgba16float and keep inside finite half-float range
  let exposed = color * scene.rayForwardExp.w;
  return vec4<f32>(min(max(exposed, vec3<f32>(0.0)), vec3<f32>(60000.0)), 1.0);
}
