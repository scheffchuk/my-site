// Persistent Jacobian foam trail on the 1000 m swell field.
// Stores foam in rg16float with split precision (r = multiple of 1/1024, g = foam - r)
// so a 5-second exponential decay never stalls on half-float quantization.

struct FoamUpdateUniforms {
  // x: patchSize0 (1000 m), y: threshold (0.96), z: softness (0.06), w: decayFactor = exp(-dt / lifetime)
  params: vec4<f32>,
  // x: reset (1 clears previous history), yzw: unused
  flags: vec4<f32>,
};

@group(0) @binding(0) var<uniform> cfg: FoamUpdateUniforms;
@group(0) @binding(1) var field0Tex: texture_2d<f32>;
@group(0) @binding(2) var prevFoamTex: texture_2d<f32>;
@group(0) @binding(3) var repeatSampler: sampler;

fn sampleHoriz(uv: vec2<f32>) -> vec2<f32> {
  return textureSampleLevel(field0Tex, repeatSampler, uv, 0.0).xz;
}

@fragment
fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let e = 1.0 / 256.0;
  let twoD = 2.0 * (cfg.params.x / 256.0);

  let xPlus = sampleHoriz(uv + vec2<f32>(e, 0.0));
  let xMinus = sampleHoriz(uv - vec2<f32>(e, 0.0));
  let zPlus = sampleHoriz(uv + vec2<f32>(0.0, e));
  let zMinus = sampleHoriz(uv - vec2<f32>(0.0, e));

  let dx = (xPlus - xMinus) / twoD;
  let dz = (zPlus - zMinus) / twoD;
  let jacobian = (1.0 + dx.x) * (1.0 + dz.y) - dz.x * dx.y;

  let coverage = clamp((cfg.params.y - jacobian) / max(cfg.params.z, 1e-4), 0.0, 1.0);
  let prevRg = textureSampleLevel(prevFoamTex, repeatSampler, uv, 0.0).rg;
  let prevFoam = select(prevRg.x + prevRg.y, 0.0, cfg.flags.x > 0.5);
  let foam = max(coverage, prevFoam * cfg.params.w);

  let r = floor(foam * 1024.0 + 0.5) / 1024.0;
  return vec4<f32>(r, foam - r, 0.0, 1.0);
}
