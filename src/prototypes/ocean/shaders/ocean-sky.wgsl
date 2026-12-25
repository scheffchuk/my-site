// Unified physical sky pass (fullscreen triangle, depth disabled):
// Renders maritime atmosphere LUT, night airglow & moonlight Rayleigh, 4K NASA J2000 starfield,
// limb-darkened Sun disc, Lommel-Seeliger Moon disc, and footprint-antialiased 7 km thin cirrus.

import {
  OceanSceneUniforms,
  evalMoonDisc,
  evalMoonIlluminance,
  evalNightSkyGlow,
  evalSkyAmbient,
  evalStellarRadiance,
  evalSunDisc,
  evalSunIlluminance,
  evalThinCloudDensity,
  evalThinClouds,
  sampleSkyAtmo,
} from "./ocean-common.wgsl";

@group(0) @binding(0) var<uniform> scene: OceanSceneUniforms;
@group(0) @binding(1) var clampSampler: sampler;
@group(0) @binding(2) var starSampler: sampler;
@group(0) @binding(3) var transTex: texture_2d<f32>;
@group(0) @binding(4) var skyViewTex: texture_2d<f32>;
@group(0) @binding(5) var starTex: texture_2d<f32>;

struct VertexOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) ndc: vec2<f32>,
  @location(1) @interpolate(flat) sunLight: vec3<f32>,
  @location(2) @interpolate(flat) moonLight: vec3<f32>,
  @location(3) @interpolate(flat) ambient: vec3<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let ndc = vec2<f32>(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: VertexOut;
  out.clip = vec4<f32>(ndc, 0.0, 1.0);
  out.ndc = ndc;
  out.sunLight = evalSunIlluminance(transTex, clampSampler, scene.sunDir);
  out.moonLight = evalMoonIlluminance(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night);
  out.ambient = evalSkyAmbient(transTex, skyViewTex, clampSampler, scene);
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let dir = normalize(scene.rayForwardExp.xyz + in.ndc.x * scene.rayRightHaze.xyz + in.ndc.y * scene.rayUpRough.xyz);
  let pixelAngle = max(length(dpdx(dir)), length(dpdy(dir)));

  let atmosphere =
    sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, dir) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, dir);

  var celestial = evalStellarRadiance(starTex, starSampler, scene, dir, pixelAngle, 0.0);
  let moon = evalMoonDisc(transTex, clampSampler, scene, dir, pixelAngle);
  // Moon disc occludes stars behind it
  celestial = celestial * (1.0 - moon.coverage) + moon.radiance * moon.coverage;

  let cloudDensity = evalThinCloudDensity(scene.cameraPosTime.w, scene.patchSizes.w, dir, pixelAngle);
  let discDim = 1.0 - 0.55 * cloudDensity;
  let sunDisc = evalSunDisc(transTex, clampSampler, scene, dir, pixelAngle) * discDim;

  var color = atmosphere + celestial + sunDisc;
  color = evalThinClouds(scene, dir, pixelAngle, in.sunLight, in.moonLight, in.ambient, color);

  // Pre-expose into rgba16float so dark night airglow stays well above f16 subnormals
  let exposed = color * scene.rayForwardExp.w;
  return vec4<f32>(min(max(exposed, vec3<f32>(0.0)), vec3<f32>(60000.0)), 1.0);
}
