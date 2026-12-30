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
  let sum = 0.25 * (
    textureSampleLevel(srcTex, linSamp, uv + vec2f(-e.x, -e.y), 0.0).rgb
    + textureSampleLevel(srcTex, linSamp, uv + vec2f(e.x, -e.y), 0.0).rgb
    + textureSampleLevel(srcTex, linSamp, uv + vec2f(-e.x, e.y), 0.0).rgb
    + textureSampleLevel(srcTex, linSamp, uv + vec2f(e.x, e.y), 0.0).rgb
  );
  textureStore(dstTex, id.xy, vec4f(sum, 1.0));
}
