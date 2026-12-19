@group(0) @binding(0) var<storage, read> tileBounds: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read_write> globalBounds: array<vec4<f32>>;

var<workgroup> sharedMinMax: array<vec4<f32>, 256>;

@compute @workgroup_size(256, 1, 1)
fn cs_main(@builtin(local_invocation_index) lidx: u32) {
  var acc = vec4<f32>(-80.0, 80.0, -80.0, 80.0);
  for (var k = 0u; k < 4u; k++) {
    let t = tileBounds[lidx + k * 256u];
    acc = vec4<f32>(
      max(acc.x, t.x),
      min(acc.y, t.y),
      max(acc.z, t.z),
      min(acc.w, t.w),
    );
  }
  sharedMinMax[lidx] = acc;
  workgroupBarrier();

  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    if (lidx < stride) {
      let a = sharedMinMax[lidx];
      let b = sharedMinMax[lidx + stride];
      sharedMinMax[lidx] = vec4<f32>(
        max(a.x, b.x),
        min(a.y, b.y),
        max(a.z, b.z),
        min(a.w, b.w),
      );
    }
    workgroupBarrier();
  }

  if (lidx == 0u) {
    let g = sharedMinMax[0];
    let c0Max = g.x + 0.03;
    let c0Min = g.y - 0.03;
    let c1Max = g.z + 0.03;
    let c1Min = g.w - 0.03;
    // x: globalMax, y: globalMin, z: c1MaxPad, w: c1MinPad
    globalBounds[0] = vec4<f32>(c0Max + c1Max, c0Min + c1Min, c1Max, c1Min);
  }
}
