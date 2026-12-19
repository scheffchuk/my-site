@group(0) @binding(0) var lutOut: texture_storage_2d<rgba16float, write>;

fn hashLattice(ix: u32, iy: u32) -> f32 {
  var h = ix * 0x165667b1u + iy * 0x27d4eb2fu;
  h ^= h >> 13u;
  h *= 0x4bf375f1u;
  h ^= h >> 16u;
  return f32(h & 0x7fffffu) * (1.0 / 8388608.0);
}

fn valueNoise(pos: vec2<f32>, wrap16: bool) -> f32 {
  let shifted = pos + vec2<f32>(65536.0);
  let cell = floor(shifted);
  let frac = shifted - cell;
  let blend = frac * frac * (3.0 - 2.0 * frac);

  let ix0 = u32(i32(cell.x));
  let iy0 = u32(i32(cell.y));
  let x0 = select(ix0, ix0 & 15u, wrap16);
  let x1 = select(ix0 + 1u, (ix0 + 1u) & 15u, wrap16);
  let y0 = select(iy0, iy0 & 15u, wrap16);
  let y1 = select(iy0 + 1u, (iy0 + 1u) & 15u, wrap16);

  let n00 = hashLattice(x0, y0);
  let n10 = hashLattice(x1, y0);
  let n01 = hashLattice(x0, y1);
  let n11 = hashLattice(x1, y1);

  let nx0 = mix(n00, n10, blend.x);
  let nx1 = mix(n01, n11, blend.x);
  return mix(nx0, nx1, blend.y);
}

fn cloudFbm(coord: vec2<f32>) -> f32 {
  var sum = 0.0;
  var weight = 0.5;
  var p = coord;
  for (var octave = 0u; octave < 4u; octave++) {
    sum += valueNoise(p, false) * weight;
    weight *= 0.5;
    p = vec2<f32>(p.x * 1.6 + p.y * 1.2, p.y * 1.6 - p.x * 1.2);
  }
  return sum;
}

fn foamTileFbm(coord: vec2<f32>) -> f32 {
  var sum = 0.0;
  var weight = 0.5;
  var p = coord;
  for (var octave = 0u; octave < 4u; octave++) {
    sum += valueNoise(p, true) * weight;
    weight *= 0.5;
    p *= 2.0;
  }
  return sum;
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u) {
    return;
  }
  let cloudCoord = vec2<f32>(
    (f32(gid.x) / 255.0) * 6.4 - 3.2,
    (f32(gid.y) / 255.0) * 14.4 - 7.2,
  );
  let foamCoord = vec2<f32>(
    ((f32(gid.x) + 0.5) / 256.0) * 16.0,
    ((f32(gid.y) + 0.5) / 256.0) * 16.0,
  );
  let cloudVal = cloudFbm(cloudCoord);
  let foamVal = foamTileFbm(foamCoord);
  textureStore(lutOut, vec2<i32>(gid.xy), vec4<f32>(cloudVal, foamVal, 0.0, 1.0));
}
