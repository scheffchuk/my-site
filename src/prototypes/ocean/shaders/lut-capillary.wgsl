@group(0) @binding(0) var capOut: texture_storage_2d<rgba16float, write>;

fn hashLattice(ix: u32, iy: u32) -> f32 {
  var h = ix * 0x165667b1u + iy * 0x27d4eb2fu;
  h ^= h >> 13u;
  h *= 0x4bf375f1u;
  h ^= h >> 16u;
  return f32(h & 0x7fffffu) * (1.0 / 8388608.0);
}

fn periodicNoise16(pos: vec2<f32>) -> f32 {
  let shifted = pos + vec2<f32>(65536.0);
  let cell = floor(shifted);
  let frac = shifted - cell;
  let blend = frac * frac * (3.0 - 2.0 * frac);

  let ix = u32(i32(cell.x));
  let iy = u32(i32(cell.y));
  let x0 = ix & 15u;
  let x1 = (ix + 1u) & 15u;
  let y0 = iy & 15u;
  let y1 = (iy + 1u) & 15u;

  let n00 = hashLattice(x0, y0);
  let n10 = hashLattice(x1, y0);
  let n01 = hashLattice(x0, y1);
  let n11 = hashLattice(x1, y1);

  return mix(mix(n00, n10, blend.x), mix(n01, n11, blend.x), blend.y);
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 128u || gid.y >= 128u) {
    return;
  }
  let base = vec2<f32>(f32(gid.x), f32(gid.y)) * (16.0 / 128.0);
  let center = periodicNoise16(base);
  let grad1 = vec2<f32>(
    center - periodicNoise16(base + vec2<f32>(0.08, 0.0)),
    center - periodicNoise16(base + vec2<f32>(0.0, 0.08)),
  );
  let grad2 = vec2<f32>(
    center - periodicNoise16(base + vec2<f32>(0.06, 0.0)),
    center - periodicNoise16(base + vec2<f32>(0.0, 0.06)),
  );
  textureStore(capOut, vec2<i32>(gid.xy), vec4<f32>(grad1, grad2));
}
