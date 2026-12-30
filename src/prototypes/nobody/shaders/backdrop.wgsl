import { SceneUniforms, studioBackdrop } from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let p = vec2f(f32((vid << 1u) & 2u), f32(vid & 2u)) * 2.0 - 1.0;
  var out: VsOut;
  out.clipPos = vec4f(p, 0.9999, 1.0);
  out.ndc = p;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let tanHalf = S.cameraPos.w;
  let aspect = S.camRight.w;
  let dir = normalize(
    S.camFwd.xyz + tanHalf * (in.ndc.x * aspect * S.camRight.xyz + in.ndc.y * S.camUp.xyz),
  );
  let col = studioBackdrop(S, S.cameraPos.xyz, dir);
  return vec4f(col, 0.0);
}
