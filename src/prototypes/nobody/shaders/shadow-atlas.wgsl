import { HeadLiveVert, ShadowAtlasUniforms } from "./common.wgsl";

@group(0) @binding(0) var<uniform> SA: ShadowAtlasUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> headIndices: array<u32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) tileLocal: vec2f,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) inst: u32,
) -> VsOut {
  let v = liveVerts[headIndices[vid]];
  let lightClip = SA.viewProj[inst] * vec4f(v.posStrain.xyz, 1.0);
  let ndc = lightClip.xyz / lightClip.w;

  let tx = f32(inst & 3u);
  let ty = f32(inst >> 2u);
  let tileUv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let atlasUv = (vec2f(tx, ty) + tileUv) * 0.25;
  let atlasNdc = vec2f(atlasUv.x * 2.0 - 1.0, 1.0 - atlasUv.y * 2.0);

  var out: VsOut;
  out.clipPos = vec4f(atlasNdc, clamp(ndc.z, 0.0, 1.0), 1.0);
  out.tileLocal = tileUv;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  if (
    in.tileLocal.x < 0.0 ||
    in.tileLocal.x > 1.0 ||
    in.tileLocal.y < 0.0 ||
    in.tileLocal.y > 1.0
  ) {
    discard;
  }
  return vec4f(0.0);
}
