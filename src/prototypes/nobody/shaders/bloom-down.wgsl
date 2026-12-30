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
  var sum = vec3f(0.0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      if (((x + y) & 1) != 0) {
        continue;
      }
      let w = select(
        select(0.03125, 0.0625, x == 0 || y == 0),
        0.125,
        abs(x) < 2 && abs(y) < 2,
      );
      let sUv = clamp(uv + vec2f(f32(x), f32(y)) * e, vec2f(0.0), vec2f(1.0));
      sum += w * textureSampleLevel(srcTex, linSamp, sUv, 0.0).rgb;
    }
  }
  textureStore(dstTex, id.xy, vec4f(sum, 1.0));
}
