struct EvolveUniforms {
  // x: timeSec (wrapped [0, 10)), y: invLoopPeriod (0.1), z: unused, w: unused
  timing: vec4<f32>,
};

@group(0) @binding(0) var<uniform> evo: EvolveUniforms;
@group(0) @binding(1) var<storage, read> initialSpectrum: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> spectralFields: array<vec2<f32>>;

const TWO_PI: f32 = 6.28318530718;

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u || gid.z >= 2u) {
    return;
  }

  let cascade = gid.z;
  let flatIdx = (gid.y << 8u) | gid.x;
  let spec = initialSpectrum[cascade * 65536u + flatIdx];
  let baseField = cascade * 3u;

  if (spec.w <= 0.0) {
    let zero = vec2<f32>(0.0);
    spectralFields[(baseField + 0u) * 65536u + flatIdx] = zero;
    spectralFields[(baseField + 1u) * 65536u + flatIdx] = zero;
    spectralFields[(baseField + 2u) * 65536u + flatIdx] = zero;
    return;
  }

  let nx = f32(select(i32(gid.x), i32(gid.x) - 256, gid.x >= 128u));
  let nz = f32(select(i32(gid.y), i32(gid.y) - 256, gid.y >= 128u));
  let invLen = inverseSqrt(nx * nx + nz * nz);
  let kHatX = nx * invLen;
  let kHatZ = nz * invLen;

  let omegaT = TWO_PI * fract(spec.z * (evo.timing.x * evo.timing.y));
  let phase = spec.y - omegaT;
  let h = vec2<f32>(cos(phase), sin(phase)) * spec.x;

  let dx = vec2<f32>(-h.y * kHatX, h.x * kHatX);
  let dz = vec2<f32>(-h.y * kHatZ, h.x * kHatZ);

  spectralFields[(baseField + 0u) * 65536u + flatIdx] = h;
  spectralFields[(baseField + 1u) * 65536u + flatIdx] = dx;
  spectralFields[(baseField + 2u) * 65536u + flatIdx] = dz;
}
