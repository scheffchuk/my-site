import { hash21 } from "./common.wgsl";

struct DofUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> D: DofUniforms;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;
@group(0) @binding(3) var dstTex: texture_storage_2d<rgba16float, write>;

const GOLDEN_ANGLE: f32 = 2.3999632;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }
  let p = vec2i(id.xy);
  let center = textureLoad(srcTex, p, 0);
  if (D.params.x < 0.5) {
    textureStore(dstTex, id.xy, center);
    return;
  }

  let r0 = center.a * D.params.y;
  let absR0 = abs(r0);
  let isBg = abs(center.a) < 1e-4;
  if (isBg || absR0 < 0.45) {
    textureStore(dstTex, id.xy, center);
    return;
  }

  let fDim = vec2f(dim);
  let texel = 1.0 / fDim;
  let uv0 = (vec2f(p) + 0.5) / fDim;
  let R = min(absR0, 12.0);
  let rot = hash21(vec2f(id.xy) + vec2f(D.params.z * 0.37, 1.7)) * 6.2831853;

  var accum = center.rgb;
  var weightSum = 1.0;
  let tapCount = select(12, 20, R > 2.8);

  for (var i = 0; i < tapCount; i++) {
    let fi = f32(i);
    let ang = fi * GOLDEN_ANGLE + rot;
    let rad = R * sqrt((fi + 0.5) / f32(tapCount));
    let sampleUv = clamp(uv0 + vec2f(cos(ang), sin(ang)) * rad * texel, vec2f(0.001), vec2f(0.999));
    let s = textureSampleLevel(srcTex, linSamp, sampleUv, 0.0);
    let sBg = abs(s.a) < 1e-4;
    let sR = select(abs(s.a) * D.params.y, R, sBg);
    let inFront = s.a < r0 - 0.5;
    let reach = select(min(sR, R), sR, inFront);
    let w = smoothstep(rad - 0.5, rad + 0.85, reach + 0.65);
    accum += s.rgb * w;
    weightSum += w;
  }

  textureStore(dstTex, id.xy, vec4f(accum / max(weightSum, 1e-4), center.a));
}
