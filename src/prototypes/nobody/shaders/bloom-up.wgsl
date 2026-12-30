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
  let h = 0.5 / vec2f(textureDimensions(lowTex));
  let up = 0.25 * (
    textureSampleLevel(lowTex, linSamp, uv + vec2f(-h.x, -h.y), 0.0).rgb
    + textureSampleLevel(lowTex, linSamp, uv + vec2f(h.x, -h.y), 0.0).rgb
    + textureSampleLevel(lowTex, linSamp, uv + vec2f(-h.x, h.y), 0.0).rgb
    + textureSampleLevel(lowTex, linSamp, uv + vec2f(h.x, h.y), 0.0).rgb
  );
  let cur = textureLoad(curTex, id.xy, 0).rgb;
  textureStore(dstTex, id.xy, vec4f(0.75 * up + 0.25 * cur, 1.0));
}
