struct EvolveUniforms {
  // x: timeSec, y: gravity, z: unused, w: unused
  timing: vec4<f32>,
  // xyz: patch sizes for cascades 0, 1, 2 (metres)
  patchSizes: vec4<f32>,
};

@group(0) @binding(0) var<uniform> evo: EvolveUniforms;
@group(0) @binding(1) var<storage, read> initialSpectrum: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> spectralFields: array<vec2<f32>>;

const TWO_PI: f32 = 6.28318530718;

fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u || gid.z >= 3u) {
    return;
  }

  let cascade = gid.z;
  let flatIdx = (gid.y << 8u) | gid.x;
  let pair = initialSpectrum[cascade * 65536u + flatIdx];
  let baseField = cascade * 3u;

  var patchSize = evo.patchSizes.x;
  if (cascade == 1u) {
    patchSize = evo.patchSizes.y;
  } else if (cascade == 2u) {
    patchSize = evo.patchSizes.z;
  }

  let nx = f32(select(i32(gid.x), i32(gid.x) - 256, gid.x >= 128u));
  let nz = f32(select(i32(gid.y), i32(gid.y) - 256, gid.y >= 128u));
  let k = (TWO_PI / patchSize) * vec2<f32>(nx, nz);
  let kmag = length(k);

  if (kmag < 1e-6) {
    let zero = vec2<f32>(0.0);
    spectralFields[(baseField + 0u) * 65536u + flatIdx] = zero;
    spectralFields[(baseField + 1u) * 65536u + flatIdx] = zero;
    spectralFields[(baseField + 2u) * 65536u + flatIdx] = zero;
    return;
  }

  let omega = sqrt(evo.timing.y * kmag);
  let theta = omega * evo.timing.x;
  let e = vec2<f32>(cos(theta), sin(theta));
  let ec = vec2<f32>(e.x, -e.y);
  let htilde = cmul(pair.xy, e) + cmul(pair.zw, ec);

  // (+i * kHat) * htilde pulls points toward wave crests (sharp crests, wide troughs, J < 1 at crests)
  let kHat = k / kmag;
  let ih = vec2<f32>(-htilde.y, htilde.x);

  spectralFields[(baseField + 0u) * 65536u + flatIdx] = htilde;
  spectralFields[(baseField + 1u) * 65536u + flatIdx] = ih * kHat.x;
  spectralFields[(baseField + 2u) * 65536u + flatIdx] = ih * kHat.y;
}
