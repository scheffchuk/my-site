struct BakeUniforms {
  // x: chop0 (1.40 * chopScale), y: chop1 (1.35 * chopScale), z: invDomain0, w: invDomain1
  chop: vec4<f32>,
};

@group(0) @binding(0) var<uniform> bake: BakeUniforms;
@group(0) @binding(1) var<storage, read> spatialFields: array<vec2<f32>>;
@group(0) @binding(2) var hd0Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var sl0Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var hd1Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var sl1Out: texture_storage_2d<rgba16float, write>;

fn readField(fieldIdx: u32, x: u32, z: u32) -> f32 {
  return spatialFields[fieldIdx * 65536u + (z << 8u) + x].x;
}

struct SurfaceSample {
  hd: vec4<f32>,
  sl: vec2<f32>,
};

fn computeCascadeSurface(
  baseField: u32,
  x: u32,
  z: u32,
  chopFactor: f32,
  invDomain: f32,
) -> SurfaceSample {
  let xp = (x + 1u) & 255u;
  let xm = (x + 255u) & 255u;
  let zp = (z + 1u) & 255u;
  let zm = (z + 255u) & 255u;

  let gradScale = 128.0 * invDomain;
  let chopGradScale = gradScale * chopFactor;

  let hC = readField(baseField + 0u, x, z);
  let dxC = readField(baseField + 1u, x, z);
  let dzC = readField(baseField + 2u, x, z);

  let hx = (readField(baseField + 0u, xp, z) - readField(baseField + 0u, xm, z)) * gradScale;
  let hz = (readField(baseField + 0u, x, zp) - readField(baseField + 0u, x, zm)) * gradScale;

  let dxx = 1.0 + (readField(baseField + 1u, xp, z) - readField(baseField + 1u, xm, z)) * chopGradScale;
  let dxz = (readField(baseField + 1u, x, zp) - readField(baseField + 1u, x, zm)) * chopGradScale;
  let dzx = (readField(baseField + 2u, xp, z) - readField(baseField + 2u, xm, z)) * chopGradScale;
  let dzz = 1.0 + (readField(baseField + 2u, x, zp) - readField(baseField + 2u, x, zm)) * chopGradScale;

  let jacobian = dxx * dzz - dxz * dzx;
  let denom = max(jacobian, 0.25);
  let sx = (hz * dzx - hx * dzz) / denom;
  let sz = (hx * dxz - hz * dxx) / denom;

  var result: SurfaceSample;
  result.hd = vec4<f32>(hC, dxC * chopFactor, dzC * chopFactor, jacobian);
  result.sl = vec2<f32>(sx, sz);
  return result;
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u) {
    return;
  }

  let coord = vec2<i32>(gid.xy);
  let c0 = computeCascadeSurface(0u, gid.x, gid.y, bake.chop.x, bake.chop.z);
  let c1 = computeCascadeSurface(3u, gid.x, gid.y, bake.chop.y, bake.chop.w);

  textureStore(hd0Out, coord, c0.hd);
  textureStore(sl0Out, coord, vec4<f32>(c0.sl, 0.0, 0.0));
  textureStore(hd1Out, coord, c1.hd);
  textureStore(sl1Out, coord, vec4<f32>(c1.sl, 0.0, 0.0));
}
