@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var linSamp: sampler;
@group(0) @binding(2) var dstTex: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dstDim = textureDimensions(dstTex);
  if (id.x >= dstDim.x || id.y >= dstDim.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dstDim);
  let e = 1.0 / vec2f(textureDimensions(srcTex));
  let e2 = e * 2.0;

  let a = textureSampleLevel(srcTex, linSamp, uv + vec2f(-e2.x, -e2.y), 0.0).rgb;
  let b = textureSampleLevel(srcTex, linSamp, uv + vec2f(0.0, -e2.y), 0.0).rgb;
  let c = textureSampleLevel(srcTex, linSamp, uv + vec2f(e2.x, -e2.y), 0.0).rgb;
  let d = textureSampleLevel(srcTex, linSamp, uv + vec2f(-e.x, -e.y), 0.0).rgb;
  let f = textureSampleLevel(srcTex, linSamp, uv + vec2f(e.x, -e.y), 0.0).rgb;
  let g = textureSampleLevel(srcTex, linSamp, uv + vec2f(-e2.x, 0.0), 0.0).rgb;
  let h = textureSampleLevel(srcTex, linSamp, uv, 0.0).rgb;
  let j = textureSampleLevel(srcTex, linSamp, uv + vec2f(e2.x, 0.0), 0.0).rgb;
  let k = textureSampleLevel(srcTex, linSamp, uv + vec2f(-e.x, e.y), 0.0).rgb;
  let l = textureSampleLevel(srcTex, linSamp, uv + vec2f(e.x, e.y), 0.0).rgb;
  let m = textureSampleLevel(srcTex, linSamp, uv + vec2f(-e2.x, e2.y), 0.0).rgb;
  let n = textureSampleLevel(srcTex, linSamp, uv + vec2f(0.0, e2.y), 0.0).rgb;
  let o = textureSampleLevel(srcTex, linSamp, uv + vec2f(e2.x, e2.y), 0.0).rgb;

  let sum = (d + f + k + l + h) * 0.125
    + (b + g + j + n) * 0.0625
    + (a + c + m + o) * 0.03125;

  textureStore(dstTex, id.xy, vec4f(sum, 1.0));
}
