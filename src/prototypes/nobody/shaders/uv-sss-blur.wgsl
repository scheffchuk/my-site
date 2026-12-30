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
  let posData = textureLoad(uvPosTex, id.xy, 0);
  let mmPerTexel = select(0.75, posData.w, posData.w > 0.001);

  let stepTexels = clamp(B.params.z / max(mmPerTexel, 0.16), 0.35, 7.5);
  let stepUv = vec2f(B.params.x, B.params.y) * (stepTexels / fDim);

  let weights = array<f32, 5>(0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  let center = textureSampleLevel(srcTex, linSamp, uv, 0.0);
  var accum = center * weights[0];

  for (var i = 1; i < 5; i++) {
    let off = stepUv * f32(i);
    let sPos = textureSampleLevel(srcTex, linSamp, clamp(uv + off, vec2f(0.001), vec2f(0.999)), 0.0);
    let sNeg = textureSampleLevel(srcTex, linSamp, clamp(uv - off, vec2f(0.001), vec2f(0.999)), 0.0);
    accum += (sPos + sNeg) * weights[i];
  }

  let outRgb = select(vec3f(0.0), accum.rgb / max(accum.a, 1e-4), accum.a > 0.02);
  let outAlpha = select(0.0, 1.0, accum.a > 0.02);
  textureStore(dstTex, id.xy, vec4f(outRgb, outAlpha));
}
