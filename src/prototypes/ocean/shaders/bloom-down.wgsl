struct BloomDownUniforms {
  // xy: 1 / srcSize, z: 1.0 for first Karis-averaged pass else 0.0, w: unused
  texel: vec4<f32>,
  // xy: 1 / dstSize, zw: unused
  invDst: vec4<f32>,
};

@group(0) @binding(0) var<uniform> cfg: BloomDownUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;

fn luma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
}

fn tap(uv: vec2<f32>) -> vec3<f32> {
  return textureSampleLevel(srcTex, linearSampler, uv, 0.0).rgb;
}

fn karisWeight(c: vec3<f32>) -> f32 {
  return 1.0 / (1.0 + luma(c) * 0.25);
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = fragPos.xy * cfg.invDst.xy;
  let t = cfg.texel.xy;
  let a = tap(uv + t * vec2<f32>(-2.0, -2.0));
  let b = tap(uv + t * vec2<f32>(0.0, -2.0));
  let c = tap(uv + t * vec2<f32>(2.0, -2.0));
  let d = tap(uv + t * vec2<f32>(-2.0, 0.0));
  let e = tap(uv);
  let f = tap(uv + t * vec2<f32>(2.0, 0.0));
  let g = tap(uv + t * vec2<f32>(-2.0, 2.0));
  let h = tap(uv + t * vec2<f32>(0.0, 2.0));
  let i = tap(uv + t * vec2<f32>(2.0, 2.0));
  let j = tap(uv + t * vec2<f32>(-1.0, -1.0));
  let k = tap(uv + t * vec2<f32>(1.0, -1.0));
  let l = tap(uv + t * vec2<f32>(-1.0, 1.0));
  let m = tap(uv + t * vec2<f32>(1.0, 1.0));

  var o: vec3<f32>;
  if (cfg.texel.z > 0.5) {
    let g0 = (a + b + d + e) * 0.25;
    let g1 = (b + c + e + f) * 0.25;
    let g2 = (d + e + g + h) * 0.25;
    let g3 = (e + f + h + i) * 0.25;
    let g4 = (j + k + l + m) * 0.25;
    let w0 = karisWeight(g0) * 0.125;
    let w1 = karisWeight(g1) * 0.125;
    let w2 = karisWeight(g2) * 0.125;
    let w3 = karisWeight(g3) * 0.125;
    let w4 = karisWeight(g4) * 0.5;
    o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  } else {
    o =
      e * 0.125 +
      (a + c + g + i) * 0.03125 +
      (b + d + f + h) * 0.0625 +
      (j + k + l + m) * 0.125;
  }

  return vec4<f32>(min(max(o, vec3<f32>(0.0)), vec3<f32>(6.0e4)), 1.0);
}
