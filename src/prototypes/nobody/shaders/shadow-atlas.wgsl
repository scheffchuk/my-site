import { HeadLiveVert, ShadowAtlasUniforms } from "./common.wgsl";

@group(0) @binding(0) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) inst: u32,
) -> VsOut {
  let v = liveVerts[vid];
  let lightClip = SA.viewProj[inst] * vec4f(v.posStrain.xyz, 1.0);
  let ndc = lightClip.xyz / lightClip.w;

  let tx = f32(inst & 3u);
  let ty = f32(inst >> 2u);
  let tileUv = clamp(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5), vec2f(0.001), vec2f(0.999));
  let atlasUv = (vec2f(tx, ty) + tileUv) * vec2f(0.25, 0.5);
  let atlasNdc = vec2f(atlasUv.x * 2.0 - 1.0, 1.0 - atlasUv.y * 2.0);

  var out: VsOut;
  out.clipPos = vec4f(atlasNdc, clamp(ndc.z, 0.0, 1.0), 1.0);
  return out;
}

@fragment
fn fs_main() -> @location(0) vec4f {
  return vec4f(0.0);
}
