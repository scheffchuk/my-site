@group(0) @binding(0) var lowTex: texture_2d<f32>;
@group(0) @binding(1) var curTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;
@group(0) @binding(3) var dstTex: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dstDim = textureDimensions(dstTex);
  if (id.x >= dstDim.x || id.y >= dstDim.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dstDim);
  let e = 1.0 / vec2f(textureDimensions(lowTex));
  var up = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let w = (2.0 - f32(abs(x))) * (2.0 - f32(abs(y))) / 16.0;
      let sUv = clamp(uv + vec2f(f32(x), f32(y)) * e, vec2f(0.0), vec2f(1.0));
      up += w * textureSampleLevel(lowTex, linSamp, sUv, 0.0).rgb;
    }
  }
  let cur = textureLoad(curTex, id.xy, 0).rgb;
  textureStore(dstTex, id.xy, vec4f(0.75 * up + 0.25 * cur, 1.0));
}
