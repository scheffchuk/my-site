import { HeadLiveVert } from "./common.wgsl";

@group(0) @binding(0) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(1) var<storage, read> headIndices: array<u32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) transInfo: vec2f,
};

struct FsOut {
  @location(0) posStretch: vec4f,
  @location(1) normTrans: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let triBase = (vid / 3u) * 3u;
  let uv0 = liveVerts[headIndices[triBase]].uvMeta.xy;
  let uv1 = liveVerts[headIndices[triBase + 1u]].uvMeta.xy;
  let uv2 = liveVerts[headIndices[triBase + 2u]].uvMeta.xy;
  let maxDu = max(abs(uv0.x - uv1.x), max(abs(uv1.x - uv2.x), abs(uv2.x - uv0.x)));
  let maxDv = max(abs(uv0.y - uv1.y), max(abs(uv1.y - uv2.y), abs(uv2.y - uv0.y)));

  let v = liveVerts[headIndices[vid]];
  let uv = v.uvMeta.xy;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  var out: VsOut;
  if (maxDu > 0.25 || maxDv > 0.25) {
    out.clipPos = vec4f(2.0, 2.0, 2.0, 1.0);
  } else {
    out.clipPos = vec4f(ndc, 0.5, 1.0);
  }
  out.worldPos = v.posStrain.xyz;
  out.worldNorm = v.normFlush.xyz;
  out.transInfo = vec2f(v.uvMeta.z, v.localPos.w);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> FsOut {
  let dpx = length(dpdx(in.worldPos));
  let dpy = length(dpdy(in.worldPos));
  let mmPerTexel = clamp(0.5 * (dpx + dpy) * 1000.0, 0.12, 4.5);
  var out: FsOut;
  out.posStretch = vec4f(in.worldPos, mmPerTexel);
  out.normTrans = vec4f(normalize(in.worldNorm), in.transInfo.x);
  return out;
}
