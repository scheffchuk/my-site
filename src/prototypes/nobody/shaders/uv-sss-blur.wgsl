struct BlurUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> B: BlurUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var uvPosTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var dstTex: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }

  let fDim = vec2f(dim);
  let uv = (vec2f(id.xy) + 0.5) / fDim;
  let posData = textureSampleLevel(uvPosTex, linSamp, uv, 0.0);
  let posDim = f32(textureDimensions(uvPosTex).x);
  let mmPerTexel = select(0.75, posData.w, posData.w > 0.001) * (posDim / fDim.x);

  let stepTexels = clamp(B.params.z / max(mmPerTexel, 0.16), 0.35, 7.5);
  let stepUv = vec2f(B.params.x, B.params.y) * (stepTexels / fDim);

  let center = textureSampleLevel(srcTex, linSamp, uv, 0.0);
  let off1 = stepUv * 1.38461538;
  let off2 = stepUv * 3.23076923;
  let s1 = textureSampleLevel(srcTex, linSamp, clamp(uv + off1, vec2f(0.001), vec2f(0.999)), 0.0)
    + textureSampleLevel(srcTex, linSamp, clamp(uv - off1, vec2f(0.001), vec2f(0.999)), 0.0);
  let s2 = textureSampleLevel(srcTex, linSamp, clamp(uv + off2, vec2f(0.001), vec2f(0.999)), 0.0)
    + textureSampleLevel(srcTex, linSamp, clamp(uv - off2, vec2f(0.001), vec2f(0.999)), 0.0);
  let accum = center * 0.22702703 + s1 * 0.31621622 + s2 * 0.07027027;

  let outRgb = select(vec3f(0.0), accum.rgb / max(accum.a, 1e-4), accum.a > 0.02);
  let outAlpha = select(0.0, 1.0, accum.a > 0.02);
  textureStore(dstTex, id.xy, vec4f(outRgb, outAlpha));
}
