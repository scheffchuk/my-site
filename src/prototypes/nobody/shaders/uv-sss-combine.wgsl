import { SceneUniforms } from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var sss05Tex: texture_2d<f32>;
@group(0) @binding(2) var sss1Tex: texture_2d<f32>;
@group(0) @binding(3) var sss2Tex: texture_2d<f32>;
@group(0) @binding(4) var sss4Tex: texture_2d<f32>;
@group(0) @binding(5) var linSamp: sampler;
@group(0) @binding(6) var wideSssOut: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(wideSssOut);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  let s05 = textureLoad(sss05Tex, id.xy, 0).rgb;
  let s10 = textureLoad(sss1Tex, id.xy, 0).rgb;
  let s20 = textureSampleLevel(sss2Tex, linSamp, uv, 0.0).rgb;
  let s40 = textureSampleLevel(sss4Tex, linSamp, uv, 0.0).rgb;
  let wide = S.burleyW05.rgb * s05
    + S.burleyW10.rgb * s10
    + S.burleyW20.rgb * s20
    + S.burleyW40.rgb * s40;
  textureStore(wideSssOut, id.xy, vec4f(wide, 1.0));
}
