struct SpectrumConfig {
  // x: windScale, y: amplitudeScale, z: gravity, w: loopPeriod
  controls: vec4<f32>,
};

@group(0) @binding(0) var<uniform> cfg: SpectrumConfig;
@group(0) @binding(1) var<storage, read_write> initialSpectrum: array<vec4<f32>>;

const TWO_PI: f32 = 6.28318530718;

fn hashPair(a: u32, b: u32) -> f32 {
  var h = a * 0x165667b1u + b * 0x27d4eb2fu;
  h ^= h >> 13u;
  h *= 0x4bf375f1u;
  h ^= h >> 16u;
  return f32(h & 0x7fffffu) * (1.0 / 8388608.0);
}

@compute @workgroup_size(16, 16, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 256u || gid.z >= 2u) {
    return;
  }

  let cascade = gid.z;
  let isDetail = cascade == 1u;

  let domainLen = select(180.0, 23.0, isDetail);
  let baseWind = select(19.0, 13.0, isDetail) * cfg.controls.x;
  let baseAmp = select(9.5e-6, 4.8e-4, isDetail);
  let windDir = select(vec2<f32>(0.65, 0.76), vec2<f32>(0.74, 0.67), isDetail);
  let kMin = select(0.0, 0.28, isDetail);
  let seed = select(0x1337cafeu, 0x9e3779b9u, isDetail);

  let nx = select(i32(gid.x), i32(gid.x) - 256, gid.x >= 128u);
  let nz = select(i32(gid.y), i32(gid.y) - 256, gid.y >= 128u);
  let scaleK = TWO_PI / domainLen;
  let kx = f32(nx) * scaleK;
  let kz = f32(nz) * scaleK;
  let k2 = kx * kx + kz * kz;
  let k = sqrt(k2);

  let flatIdx = (gid.y << 8u) | gid.x;
  let outIdx = cascade * 65536u + flatIdx;

  if (k <= max(kMin, 1e-6)) {
    initialSpectrum[outIdx] = vec4<f32>(0.0);
    return;
  }

  let g = cfg.controls.z;
  let largestScale = (baseWind * baseWind) / g;
  let klp = k * largestScale;
  var spectralDensity = baseAmp * exp(-1.0 / (klp * klp) - 0.00035 * k2) / (k2 * k2);

  let dirCos = (kx * windDir.x + kz * windDir.y) / k;
  let dirSq = dirCos * dirCos;
  let spreading = select(
    dirSq * 0.12,
    dirSq * dirSq * 0.85 + 0.15,
    dirCos > 0.0,
  );
  spectralDensity *= spreading;

  let omega = sqrt(g * k);
  let peakOmega = (0.855 * g) / baseWind;
  let peakDelta = (omega - peakOmega) / (0.09 * peakOmega);
  let jonswapBoost = 1.0 + 2.3 * exp(-0.5 * peakDelta * peakDelta);
  spectralDensity *= jonswapBoost;

  let u1 = max(hashPair(flatIdx ^ seed, gid.y), 1e-6);
  let amplitude = sqrt(-log(u1) * spectralDensity) * cfg.controls.y;
  let phase0 = hashPair((flatIdx + 1013u) ^ seed, gid.y + 31337u) * TWO_PI;

  let loopCycles = max(1.0, round(omega * (cfg.controls.w / TWO_PI)));
  initialSpectrum[outIdx] = vec4<f32>(amplitude, phase0, loopCycles, 1.0);
}
