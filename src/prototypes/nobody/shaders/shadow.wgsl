struct HeadLiveVert {
  posStrain: vec4f,
  normFlush: vec4f,
  uvMeta: vec4f,
  localPos: vec4f,
};

struct ShadowUniforms {
  lightViewProj: mat4x4f,
};

@group(0) @binding(0) var<uniform> u: ShadowUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> headIndices: array<u32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) depth: f32,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let vIdx = headIndices[vid];
  let p = liveVerts[vIdx].posStrain.xyz;
  let clip = u.lightViewProj * vec4f(p, 1.0);
  var out: VsOut;
  out.clipPos = clip;
  out.depth = clip.z / clip.w;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  return vec4f(in.depth, in.depth * in.depth, 0.0, 1.0);
}
