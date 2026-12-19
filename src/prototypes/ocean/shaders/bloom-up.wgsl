struct BloomUpUniforms {
  // xy: 1 / loSrcSize, z: filter radius, w: accumulation weight
  texel: vec4<f32>,
  // xy: 1 / dstSize, zw: unused
  invDst: vec4<f32>,
};

@group(0) @binding(0) var<uniform> cfg: BloomUpUniforms;
@group(0) @binding(1) var loTex: texture_2d<f32>;
@group(0) @binding(2) var hiTex: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

fn tapLo(uv: vec2<f32>) -> vec3<f32> {
  return textureSampleLevel(loTex, linearSampler, uv, 0.0).rgb;
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = fragPos.xy * cfg.invDst.xy;
  let t = cfg.texel.xy * cfg.texel.z;
  var blur = tapLo(uv) * 4.0;
  blur +=
    (tapLo(uv + vec2<f32>(-t.x, 0.0)) +
      tapLo(uv + vec2<f32>(t.x, 0.0)) +
      tapLo(uv + vec2<f32>(0.0, -t.y)) +
      tapLo(uv + vec2<f32>(0.0, t.y))) *
    2.0;
  blur +=
    tapLo(uv + vec2<f32>(-t.x, -t.y)) +
    tapLo(uv + vec2<f32>(t.x, -t.y)) +
    tapLo(uv + vec2<f32>(-t.x, t.y)) +
    tapLo(uv + vec2<f32>(t.x, t.y));

  let base = textureSampleLevel(hiTex, linearSampler, uv, 0.0).rgb;
  return vec4<f32>(base + blur * (cfg.texel.w / 16.0), 1.0);
}
