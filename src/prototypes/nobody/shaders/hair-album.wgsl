import { PI } from "./common.wgsl";

@group(0) @binding(0) var tableIn: texture_3d<f32>;
@group(0) @binding(1) var albumOut: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= 32u || g.y >= 32u) {
    return;
  }
  var total = 0.0;
  var fwd = 0.0;
  for (var i = 0u; i < 64u; i++) {
    let w = select(1.0, 0.5, i == 0u || i == 63u) * PI / 63.0 * 2.0;
    let n = dot(textureLoad(tableIn, vec3u(i, g.x, g.y), 0), vec4f(1.0));
    total += w * n;
    if (i > 31u) {
      fwd += w * n;
    }
  }
  textureStore(albumOut, g.xy, vec4f(total, fwd, 0.0, 1.0));
}
