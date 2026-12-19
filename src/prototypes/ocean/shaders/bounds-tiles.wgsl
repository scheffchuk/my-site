@group(0) @binding(0) var<storage, read> spatialFields: array<vec2<f32>>;
@group(0) @binding(1) var<storage, read_write> tileBounds: array<vec4<f32>>;

var<workgroup> sharedBounds: array<vec4<f32>, 64>;

@compute @workgroup_size(8, 8, 1)
fn cs_main(
  @builtin(workgroup_id) wgid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32,
) {
  let x = (wgid.x << 3u) | lid.x;
  let z = (wgid.y << 3u) | lid.y;
  let flatIdx = (z << 8u) | x;

  let h0 = spatialFields[flatIdx].x;
  let h1 = spatialFields[3u * 65536u + flatIdx].x;
  sharedBounds[lidx] = vec4<f32>(h0, h0, h1, h1);
  workgroupBarrier();

  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (lidx < stride) {
      let a = sharedBounds[lidx];
      let b = sharedBounds[lidx + stride];
      sharedBounds[lidx] = vec4<f32>(
        max(a.x, b.x),
        min(a.y, b.y),
        max(a.z, b.z),
        min(a.w, b.w),
      );
    }
    workgroupBarrier();
  }

  if (lidx == 0u) {
    let blockIndex = (wgid.y << 5u) | wgid.x;
    tileBounds[blockIndex] = sharedBounds[0];
  }
}
