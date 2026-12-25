struct BakeUniforms {
  // x: heightScale (metres), y: choppyScale (metres), zw: unused
  scales: vec4<f32>,
};

@group(0) @binding(0) var<uniform> bake: BakeUniforms;
@group(0) @binding(1) var<storage, read> spatialFields: array<vec2<f32>>;
@group(0) @binding(2) var field0Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var field1Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var field2Out: texture_storage_2d<rgba16float, write>;

fn readField(fieldIdx: u32, flatIdx: u32) -> f32 {
  return spatialFields[fieldIdx * 65536u + flatIdx].x;
}

fn packDisplacement(baseField: u32, flatIdx: u32) -> vec4<f32> {
  let h = readField(baseField + 0u, flatIdx) * bake.scales.x;
  let dx = readField(baseField + 1u, flatIdx) * bake.scales.y;
  let dz = readField(baseField + 2u, flatIdx) * bake.scales.y;
  return vec4<f32>(dx, h, dz, 0.0);
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u) {
    return;
  }

  let flatIdx = (gid.y << 8u) | gid.x;
  let coord = vec2<i32>(gid.xy);
  textureStore(field0Out, coord, packDisplacement(0u, flatIdx));
  textureStore(field1Out, coord, packDisplacement(3u, flatIdx));
  textureStore(field2Out, coord, packDisplacement(6u, flatIdx));
}
