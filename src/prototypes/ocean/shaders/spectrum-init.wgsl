struct SpectrumConfig {
  // x: windSpeed (m/s), y: smallWaveCutoff (m), z: gravity, w: jonswapGamma
  controls: vec4<f32>,
  // x: windDirX, y: windDirZ, z: baseAmplitude, w: refPatchSize
  windAmp: vec4<f32>,
  // xyz: patch sizes for cascades 0, 1, 2 (metres)
  patchSizes: vec4<f32>,
  // x: edge0, y: edge1, z: edge2, w: edge3 (rad/m)
  bandEdges: vec4<f32>,
};

@group(0) @binding(0) var<uniform> cfg: SpectrumConfig;
@group(0) @binding(1) var<storage, read_write> initialSpectrum: array<vec4<f32>>;

const TWO_PI: f32 = 6.28318530718;

fn uhash(x: u32) -> u32 {
  var v = x;
  v ^= v >> 16u;
  v *= 0x7feb352du;
  v ^= v >> 15u;
  v *= 0x846ca68bu;
  v ^= v >> 16u;
  return v;
}

fn rand01(cell: vec2<u32>, salt: u32, seed: u32) -> f32 {
  let h = uhash(cell.x * 1973u + cell.y * 9277u + salt * 26699u + 1u + seed * 0x9e3779b9u);
  return f32(h) * (1.0 / 4294967296.0);
}

fn gauss(cell: vec2<u32>, seed: u32) -> vec2<f32> {
  let u1 = max(rand01(cell, 0u, seed), 1e-6);
  let u2 = rand01(cell, 1u, seed);
  let r = sqrt(-2.0 * log(u1));
  return vec2<f32>(r * cos(TWO_PI * u2), r * sin(TWO_PI * u2));
}

fn phillipsJonswap(
  k: vec2<f32>,
  amp: f32,
  kMin: f32,
  kMax: f32,
) -> f32 {
  let k2 = dot(k, k);
  if (k2 < 1e-8) {
    return 0.0;
  }
  let kmag = sqrt(k2);
  if (!(kmag >= kMin && kmag < kMax)) {
    return 0.0;
  }

  let windSpeed = max(cfg.controls.x, 0.5);
  let small = cfg.controls.y;
  let g = cfg.controls.z;
  let jonswapGamma = cfg.controls.w;
  let windDir = normalize(cfg.windAmp.xy);

  let bigL = (windSpeed * windSpeed) / g;
  let kdotw = dot(k / kmag, windDir);

  var ph = (amp * exp(-1.0 / (k2 * bigL * bigL) - k2 * small * small)) / (k2 * k2);
  ph *= kdotw * kdotw;
  if (kdotw < 0.0) {
    ph *= 0.07;
  }

  let omega = sqrt(g * kmag);
  let peakOmega = (0.855 * g) / windSpeed;
  let peakDelta = (omega - peakOmega) / (0.09 * peakOmega);
  ph *= 1.0 + jonswapGamma * exp(-0.5 * peakDelta * peakDelta);
  return ph;
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u || gid.z >= 3u) {
    return;
  }

  let cascade = gid.z;
  var patchSize = cfg.patchSizes.x;
  var kMin = cfg.bandEdges.x;
  var kMax = cfg.bandEdges.y;
  if (cascade == 1u) {
    patchSize = cfg.patchSizes.y;
    kMin = cfg.bandEdges.y;
    kMax = cfg.bandEdges.z;
  } else if (cascade == 2u) {
    patchSize = cfg.patchSizes.z;
    kMin = cfg.bandEdges.z;
    kMax = cfg.bandEdges.w;
  }

  let ratio = cfg.windAmp.w / patchSize;
  let amp = cfg.windAmp.z * ratio * ratio;

  let nx = select(i32(gid.x), i32(gid.x) - 256, gid.x >= 128u);
  let nz = select(i32(gid.y), i32(gid.y) - 256, gid.y >= 128u);
  let k = (TWO_PI / patchSize) * vec2<f32>(f32(nx), f32(nz));

  let phK = phillipsJonswap(k, amp, kMin, kMax);
  let phMK = phillipsJonswap(-k, amp, kMin, kMax);

  let h0k = sqrt(phK * 0.5) * gauss(gid.xy, cascade);
  let mx = (256u - gid.x) & 255u;
  let mz = (256u - gid.y) & 255u;
  let h0mk = sqrt(phMK * 0.5) * gauss(vec2<u32>(mx, mz), cascade);

  let outIdx = cascade * 65536u + ((gid.y << 8u) | gid.x);
  initialSpectrum[outIdx] = vec4<f32>(h0k, vec2<f32>(h0mk.x, -h0mk.y));
}
