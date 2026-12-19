@group(0) @binding(0) var<storage, read> tileBounds: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read> globalBounds: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> blockMax: array<f32>;
@group(0) @binding(3) var<storage, read_write> blockMin: array<f32>;

@compute @workgroup_size(8, 8, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 32u || gid.y >= 32u) {
    return;
  }

  var maxH = -80.0;
  var minH = 80.0;

  for (var dz = -1; dz <= 1; dz++) {
    let nz = u32((i32(gid.y) + dz + 32) & 31);
    for (var dx = -1; dx <= 1; dx++) {
      let nx = u32((i32(gid.x) + dx + 32) & 31);
      let tile = tileBounds[(nz << 5u) | nx];
      maxH = max(maxH, tile.x);
      minH = min(minH, tile.y);
    }
  }

  let gb = globalBounds[0];
  let outIdx = (gid.y << 5u) | gid.x;
  blockMax[outIdx] = maxH + gb.z + 0.03;
  blockMin[outIdx] = minH + gb.w - 0.03;
}
