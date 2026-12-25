// Shared pure WGSL module for Open Ocean:
// - Physical cloudless atmosphere + NASA J2000 starfield + Sun & Lommel-Seeliger Moon
// - Footprint-antialiased 7 km high thin clouds (direct sky & blurred water reflection)
// - 3-cascade band-limited FFT sampling + 51 deg rotated micro-octave
// - Dual-normal filtering (glitter vs. sky reflection) + LEAN / Tokuyoshi-Kaplanyan lost variance
// - Heitz height-correlated GGX specular + sharpness/angle-gated backlit crest glow
// - Wind-stretched multi-LOD Worley cellular foam lace

const PI: f32 = 3.14159265359;
const TWO_PI: f32 = 6.28318530718;
const INV_PI: f32 = 0.31830988618;
const FFT_N: f32 = 256.0;

const RG: f32 = 6360.0;
const RT: f32 = 6460.0;
const SKY_W: f32 = 256.0;
const SKY_H: f32 = 144.0;
const SUN_ANG_R: f32 = 0.004675;
const CLOUD_HEIGHT: f32 = 7000.0;

const SMALL_FADE_START: f32 = 4.0;
const SMALL_FADE_END: f32 = 32.0;

export struct OceanSceneUniforms {
  viewProjection: mat4x4<f32>,
  // xyz: camera world position (metres), w: timeSec
  cameraPosTime: vec4<f32>,
  // xyz: rayRight (right * tanY * aspect), w: hazeDistance (metres)
  rayRightHaze: vec4<f32>,
  // xyz: rayUp (up * tanY), w: baseRoughness (perceptual)
  rayUpRough: vec4<f32>,
  // xyz: rayForward (unit), w: exposure
  rayForwardExp: vec4<f32>,
  // xyz: unit sun direction, w: sunIlluminanceScale
  sunDir: vec4<f32>,
  // xyz: unit moon direction, w: moon apparent angular radius (rad)
  moonDir: vec4<f32>,
  // xyz: unit vector from Moon toward Sun, w: lunar illuminated fraction
  moonLight: vec4<f32>,
  // J2000 equatorial transform rows
  eqRowX: vec4<f32>,
  eqRowY: vec4<f32>,
  eqRowZ: vec4<f32>,
  // x: starVisibility, y: moonSurfaceRadiance, z: starRadianceScale, w: earthshineScale
  night: vec4<f32>,
  // xyz: analytical per-axis slope variance of cascades 0, 1, 2; w: foamScale
  slopeVariance: vec4<f32>,
  // xyz: patch sizes (1000, 120, 15 m), w: cloudCoverage (0..1)
  patchSizes: vec4<f32>,
  // xy: unit wind direction, z: microScale (0.19), w: microGain (1.0)
  windMicro: vec4<f32>,
  // x: cos(51 deg), y: sin(51 deg), z: rippleGain (1.5), w: nightAdaptation (0..1)
  microRotGain: vec4<f32>,
};

// --- Integer PCG hash & value noise (GPU-identical) ---

fn pcg2(v: vec2<u32>) -> vec2<u32> {
  var q = v * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2<u32>(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2<u32>(16u));
  return q;
}

fn hash2(c: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(pcg2(bitcast<vec2<u32>>(vec2<i32>(c)))) * (1.0 / 4294967296.0);
}

fn valueNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash2(i).x;
  let b = hash2(i + vec2<f32>(1.0, 0.0)).x;
  let c = hash2(i + vec2<f32>(0.0, 1.0)).x;
  let d = hash2(i + vec2<f32>(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// --- Physical atmosphere, Sun, Moon, & NASA J2000 starfield ---

export fn sampleTransAtSeaLevel(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  mu: f32,
) -> vec3<f32> {
  let r = RG + 0.01;
  let H = sqrt(RT * RT - RG * RG);
  let rho = sqrt(max(0.0, (r - RG) * (r + RG)));
  let disc = r * r * (mu * mu - 1.0) + RT * RT;
  let d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
  let dMin = RT - r;
  let dMax = rho + H;
  let uv = vec2<f32>((d - dMin) / (dMax - dMin), rho / H);
  return textureSampleLevel(transTex, clampSampler, uv, 0.0).rgb;
}

export fn sunBelowSeaHorizon(mu: f32) -> bool {
  let r = RG + 0.01;
  let rho = sqrt(max(0.0, (r - RG) * (r + RG)));
  return mu < -rho / r;
}

export fn sampleSkyAtmo(
  skyViewTex: texture_2d<f32>,
  clampSampler: sampler,
  sunDir: vec4<f32>,
  dirIn: vec3<f32>,
) -> vec3<f32> {
  let dir = normalize(vec3<f32>(dirIn.x, max(dirIn.y, 0.0005), dirIn.z));
  let r = RG + 0.01;
  let vHorizon = sqrt(max(0.0, (r - RG) * (r + RG)));
  let cosBeta = vHorizon / r;
  let beta = acos(clamp(cosBeta, -1.0, 1.0));
  let zha = PI - beta;
  let vzc = clamp(dir.y, -1.0, 1.0);

  var uv: vec2<f32>;
  if (vzc >= -cosBeta) {
    var coord = acos(vzc) / zha;
    coord = 1.0 - coord;
    coord = sqrt(max(coord, 0.0));
    coord = 1.0 - coord;
    uv.y = coord * 0.5;
  } else {
    var coord = (acos(vzc) - zha) / beta;
    coord = sqrt(max(coord, 0.0));
    uv.y = coord * 0.5 + 0.5;
  }

  let dl = length(dir.xz);
  let sl = length(sunDir.xz);
  var lvc = 1.0;
  if (dl > 1e-6 && sl > 1e-6) {
    lvc = clamp(dot(dir.xz, sunDir.xz) / (dl * sl), -1.0, 1.0);
  }
  uv.x = sqrt(max(-lvc * 0.5 + 0.5, 0.0));

  let subUv = vec2<f32>(
    (uv.x + 0.5 / SKY_W) * (SKY_W / (SKY_W + 1.0)),
    (uv.y + 0.5 / SKY_H) * (SKY_H / (SKY_H + 1.0)),
  );
  return textureSampleLevel(skyViewTex, clampSampler, subUv, 0.0).rgb * sunDir.w;
}

export fn evalSunIlluminance(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  sunDir: vec4<f32>,
) -> vec3<f32> {
  if (sunBelowSeaHorizon(sunDir.y)) {
    return vec3<f32>(0.0);
  }
  return sampleTransAtSeaLevel(transTex, clampSampler, sunDir.y) * sunDir.w;
}

export fn evalMoonIlluminance(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  moonDir: vec4<f32>,
  moonLight: vec4<f32>,
  night: vec4<f32>,
) -> vec3<f32> {
  if (moonDir.y <= 0.0 || night.y <= 0.0) {
    return vec3<f32>(0.0);
  }
  let radius = moonDir.w;
  let omega = PI * radius * radius;
  let illumFrac = moonLight.w;
  return sampleTransAtSeaLevel(transTex, clampSampler, moonDir.y) *
    (night.y * omega * illumFrac);
}

export fn evalNightSkyGlow(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  moonDir: vec4<f32>,
  moonLight: vec4<f32>,
  night: vec4<f32>,
  dir: vec3<f32>,
) -> vec3<f32> {
  let y = max(dir.y, 0.002);
  let horiz = 0.35 + 0.65 * exp(-y * 3.8);
  let airglow = vec3<f32>(0.0000032, 0.0000052, 0.0000090) * (night.x * horiz);
  let moonE = evalMoonIlluminance(transTex, clampSampler, moonDir, moonLight, night);
  let moonDirUnit = normalize(moonDir.xyz);
  let cosM = max(dot(dir, moonDirUnit), 0.0);
  let rayPhase = 0.65 + 0.35 * cosM * cosM;
  let moonRayleigh = moonE * (vec3<f32>(0.032, 0.056, 0.105) * rayPhase * horiz);
  return airglow + moonRayleigh;
}

export fn evalSkyAmbient(
  transTex: texture_2d<f32>,
  skyViewTex: texture_2d<f32>,
  clampSampler: sampler,
  scene: OceanSceneUniforms,
) -> vec3<f32> {
  let upDir = vec3<f32>(0.0, 1.0, 0.0);
  let d0 = normalize(vec3<f32>(0.94, 0.34, 0.0));
  let d1 = normalize(vec3<f32>(-0.94, 0.34, 0.0));
  let d2 = normalize(vec3<f32>(0.0, 0.34, 0.94));
  let d3 = normalize(vec3<f32>(0.0, 0.34, -0.94));

  let up = sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, upDir) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, upDir);
  let s0 = sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, d0) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, d0);
  let s1 = sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, d1) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, d1);
  let s2 = sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, d2) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, d2);
  let s3 = sampleSkyAtmo(skyViewTex, clampSampler, scene.sunDir, d3) +
    evalNightSkyGlow(transTex, clampSampler, scene.moonDir, scene.moonLight, scene.night, d3);

  return up * 0.44 + (s0 + s1 + s2 + s3) * 0.14;
}

export fn evalStellarRadiance(
  starTex: texture_2d<f32>,
  starSampler: sampler,
  scene: OceanSceneUniforms,
  dir: vec3<f32>,
  pixelAngle: f32,
  minLod: f32,
) -> vec3<f32> {
  if (dir.y <= 0.0 || scene.night.x <= 0.0) {
    return vec3<f32>(0.0);
  }
  let eq = normalize(vec3<f32>(
    dot(scene.eqRowX.xyz, dir),
    dot(scene.eqRowY.xyz, dir),
    dot(scene.eqRowZ.xyz, dir),
  ));
  let ra = atan2(eq.z, eq.x);
  let dec = asin(clamp(eq.y, -1.0, 1.0));
  let uv = vec2<f32>(
    fract(0.5 - ra / TWO_PI),
    clamp(0.5 - dec / PI, 0.0, 1.0),
  );
  let texW = f32(textureDimensions(starTex).x);
  let lod = max(minLod, log2(max(pixelAngle * texW / TWO_PI, 1.0)));
  let atlas = textureSampleLevel(starTex, starSampler, uv, lod).rgb;
  let horizonFade = smoothstep(0.0, 0.055, dir.y);
  let extinction = exp(-0.08 / max(dir.y, 0.04));
  return atlas * (scene.night.x * scene.night.z * horizonFade * extinction);
}

export struct MoonDiscSample {
  radiance: vec3<f32>,
  coverage: f32,
};

export fn evalMoonDisc(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  scene: OceanSceneUniforms,
  dir: vec3<f32>,
  pixelAngle: f32,
) -> MoonDiscSample {
  var result: MoonDiscSample;
  result.radiance = vec3<f32>(0.0);
  result.coverage = 0.0;
  if (dir.y <= 0.0 || scene.night.y <= 0.0 || scene.moonDir.y < -scene.moonDir.w) {
    return result;
  }

  let center = normalize(scene.moonDir.xyz);
  let cosine = clamp(dot(dir, center), -1.0, 1.0);
  let angle = sqrt(max(2.0 * (1.0 - cosine), 0.0));
  let radius = max(scene.moonDir.w, 0.00001);
  let aa = max(pixelAngle * 0.65, 0.000001);
  result.coverage = 1.0 - smoothstep(radius - aa, radius + aa, angle);
  if (result.coverage <= 0.0) {
    return result;
  }

  let tangent = (dir - center * cosine) / sin(radius);
  let discN = normalize(tangent - center * sqrt(max(1.0 - dot(tangent, tangent), 0.0)));
  let incidence = max(dot(discN, normalize(scene.moonLight.xyz)), 0.0);
  let emergence = max(dot(discN, -center), 0.001);
  // Lommel-Seeliger lunar surface law keeps Full Moon evenly bright and crescents crisp
  let lit = clamp((2.0 * incidence) / max(incidence + emergence, 0.001), 0.0, 1.0);
  let earthshine = scene.night.w * (1.0 - scene.moonLight.w);
  let extinction = sampleTransAtSeaLevel(transTex, clampSampler, max(dir.y, 0.001));
  result.radiance =
    extinction *
    (vec3<f32>(0.92, 0.94, 1.0) * scene.night.y * lit +
      vec3<f32>(0.55, 0.65, 0.9) * earthshine);
  return result;
}

export fn evalSunDisc(
  transTex: texture_2d<f32>,
  clampSampler: sampler,
  scene: OceanSceneUniforms,
  dir: vec3<f32>,
  pixelAngle: f32,
) -> vec3<f32> {
  if (sunBelowSeaHorizon(dir.y)) {
    return vec3<f32>(0.0);
  }
  let c = dot(dir, scene.sunDir.xyz);
  let ang = sqrt(max(2.0 * (1.0 - c), 0.0));
  let pix = max(pixelAngle * 0.75, 0.00001);
  let edge = 1.0 - smoothstep(SUN_ANG_R - pix, SUN_ANG_R + pix, ang);
  if (edge <= 0.0) {
    return vec3<f32>(0.0);
  }
  let x = min(ang / SUN_ANG_R, 1.0);
  let mu = sqrt(max(1.0 - x * x, 0.0));
  let limb = vec3<f32>(1.0) - vec3<f32>(0.397, 0.503, 0.652) * (1.0 - mu);
  let rad = scene.sunDir.w / (PI * SUN_ANG_R * SUN_ANG_R);
  return rad * limb * edge * sampleTransAtSeaLevel(transTex, clampSampler, max(dir.y, -0.01));
}

// --- Footprint-antialiased 7 km high thin clouds (sky + blurred water reflection) ---

export fn evalThinCloudDensity(
  timeSec: f32,
  coverage: f32,
  dir: vec3<f32>,
  blur: f32,
) -> f32 {
  if (coverage <= 0.001 || dir.y <= 0.004) {
    return 0.0;
  }
  let at = dir.xz * (CLOUD_HEIGHT / dir.y) + vec2<f32>(timeSec * 6.0, timeSec * 2.0);
  let footprint = blur * CLOUD_HEIGHT / (dir.y * dir.y);
  let c = vec2<f32>(0.8, 0.6);
  let r = vec2<f32>(c.x * at.x - c.y * at.y, c.y * at.x + c.x * at.y);
  var q = r * vec2<f32>(1.0 / 9000.0, 1.0 / 2200.0);
  q += 0.9 * vec2<f32>(valueNoise(q * 0.7 + 3.0), valueNoise(q * 0.7 + 11.0));

  var sum = 0.0;
  var amp = 0.5;
  var f = q;
  var scale = footprint / 2200.0;
  for (var i = 0; i < 5; i++) {
    let keep = 1.0 - smoothstep(0.25, 0.8, scale);
    sum += amp * mix(0.5, valueNoise(f), keep);
    f = f * vec2<f32>(2.03, 2.31) + vec2<f32>(1.7, 9.2);
    scale *= 2.31;
    amp *= 0.5;
  }

  let d = smoothstep(1.0 - coverage, 1.0 - coverage + 0.35, sum);
  return d * smoothstep(0.004, 0.09, dir.y);
}

fn hgPhase(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-4), 1.5));
}

export fn evalThinClouds(
  scene: OceanSceneUniforms,
  dir: vec3<f32>,
  blur: f32,
  sunLight: vec3<f32>,
  moonLight: vec3<f32>,
  ambient: vec3<f32>,
  behind: vec3<f32>,
) -> vec3<f32> {
  let d = evalThinCloudDensity(scene.cameraPosTime.w, scene.patchSizes.w, dir, blur);
  if (d <= 0.0) {
    return behind;
  }
  let cosSun = dot(dir, scene.sunDir.xyz);
  let phaseSun = 0.7 * hgPhase(cosSun, 0.75) + 0.3 / (4.0 * PI);
  let cosMoon = dot(dir, normalize(scene.moonDir.xyz));
  let phaseMoon = 0.6 * hgPhase(cosMoon, 0.65) + 0.4 / (4.0 * PI);

  let opacity = 0.58 * d;
  let light = sunLight * (phaseSun * 2.1) + moonLight * (phaseMoon * 1.8) + ambient * 1.45;
  return behind * (1.0 - opacity) + light * opacity;
}

// --- 3-cascade FFT sampling + 51 deg micro-octave + dual-normal filtering ---

export fn cascadeFadeRange(
  patchSizes: vec3<f32>,
  footprint: f32,
  startTexels: f32,
  endTexels: f32,
) -> vec3<f32> {
  return vec3<f32>(1.0) -
    smoothstep(vec3<f32>(startTexels), vec3<f32>(endTexels), vec3<f32>(footprint) / (patchSizes / FFT_N));
}

export fn cascadeLostVariance(variance: vec3<f32>, fade: vec3<f32>) -> f32 {
  let w = clamp(fade, vec3<f32>(0.0), vec3<f32>(1.0));
  return dot(variance, vec3<f32>(1.0) - w * w);
}

// Tokuyoshi & Kaplanyan (2019) filtered GGX roughness: a^2 = r^4 + 2 * lostVariance
export fn filteredRoughness(baseRoughness: f32, lostVariance: f32) -> f32 {
  if (lostVariance <= 0.0) {
    return baseRoughness;
  }
  let r2 = baseRoughness * baseRoughness;
  let a2 = r2 * r2 + 2.0 * lostVariance;
  return min(sqrt(sqrt(a2)), max(baseRoughness, 1.0));
}

export fn sampleCascadesDisplacement(
  field0: texture_2d<f32>,
  field1: texture_2d<f32>,
  field2: texture_2d<f32>,
  samp: sampler,
  patchSizes: vec3<f32>,
  weights: vec3<f32>,
  rest: vec2<f32>,
) -> vec3<f32> {
  var disp = vec3<f32>(0.0);
  if (weights.x > 0.0) {
    disp += weights.x * textureSampleLevel(field0, samp, rest / patchSizes.x, 0.0).xyz;
  }
  if (weights.y > 0.0) {
    disp += weights.y * textureSampleLevel(field1, samp, rest / patchSizes.y, 0.0).xyz;
  }
  if (weights.z > 0.0) {
    disp += weights.z * textureSampleLevel(field2, samp, rest / patchSizes.z, 0.0).xyz;
  }
  return disp;
}

struct CascadeTerm {
  ddx: vec3<f32>,
  ddz: vec3<f32>,
};

fn sampleCascadeDerivatives(
  field: texture_2d<f32>,
  samp: sampler,
  patchSize: f32,
  weight: f32,
  scaleDisp: f32,
  rest: vec2<f32>,
) -> CascadeTerm {
  var term: CascadeTerm;
  if (weight <= 0.0) {
    term.ddx = vec3<f32>(0.0);
    term.ddz = vec3<f32>(0.0);
    return term;
  }
  let uv = rest / patchSize;
  let e = 1.0 / FFT_N;
  let d = patchSize / FFT_N;
  let dC = textureSampleLevel(field, samp, uv, 0.0).xyz * scaleDisp;
  let dX = textureSampleLevel(field, samp, uv + vec2<f32>(e, 0.0), 0.0).xyz * scaleDisp;
  let dZ = textureSampleLevel(field, samp, uv + vec2<f32>(0.0, e), 0.0).xyz * scaleDisp;
  let invD = weight / d;
  term.ddx = (dX - dC) * invD;
  term.ddz = (dZ - dC) * invD;
  return term;
}

export struct CascadeNormalFoam {
  normal: vec3<f32>,
  jacobian: f32,
};

export fn sampleCascadesNormalFoam(
  field0: texture_2d<f32>,
  field1: texture_2d<f32>,
  field2: texture_2d<f32>,
  samp: sampler,
  patchSizes: vec3<f32>,
  weights: vec3<f32>,
  rest: vec2<f32>,
) -> CascadeNormalFoam {
  let t0 = sampleCascadeDerivatives(field0, samp, patchSizes.x, weights.x, 1.0, rest);
  let t1 = sampleCascadeDerivatives(field1, samp, patchSizes.y, weights.y, 1.0, rest);
  let t2 = sampleCascadeDerivatives(field2, samp, patchSizes.z, weights.z, 1.0, rest);

  let tX = vec3<f32>(1.0, 0.0, 0.0) + t0.ddx + t1.ddx + t2.ddx;
  let tZ = vec3<f32>(0.0, 0.0, 1.0) + t0.ddz + t1.ddz + t2.ddz;
  var n = normalize(cross(tZ, tX));
  if (n.y < 0.0) {
    n = -n;
  }
  var out: CascadeNormalFoam;
  out.normal = n;
  out.jacobian = tX.x * tZ.z - tX.z * tZ.x;
  return out;
}

export struct DualOceanSurface {
  normal: vec3<f32>,
  roughness: f32,
  jacobian: f32,
  weights: vec3<f32>,
  skyNormal: vec3<f32>,
  skyLost: f32,
};

export fn evaluateDualOceanSurface(
  field0: texture_2d<f32>,
  field1: texture_2d<f32>,
  field2: texture_2d<f32>,
  samp: sampler,
  scene: OceanSceneUniforms,
  rest: vec2<f32>,
  area: f32,
  longAxis: f32,
) -> DualOceanSurface {
  let patchSizes = scene.patchSizes.xyz;
  let mean = sqrt(area * longAxis);

  // Glitter fades slowly (4 -> 32 texels) to keep distant sun/moon sparkle crisp;
  // swell fades early (2 -> 6) so grazing far pixels don't alias into horizon bands.
  let fade = vec3<f32>(
    cascadeFadeRange(patchSizes, mean, 2.0, 6.0).x,
    cascadeFadeRange(patchSizes, area, SMALL_FADE_START, SMALL_FADE_END).y,
    cascadeFadeRange(patchSizes, mean, SMALL_FADE_START, SMALL_FADE_END).z,
  );
  let gain = vec3<f32>(1.0, 1.0, scene.microRotGain.z);
  let w = gain * fade;

  // Evaluate swell + waves first so we have an un-amplified Jacobian for crest foam & SSS
  let t0 = sampleCascadeDerivatives(field0, samp, patchSizes.x, w.x, 1.0, rest);
  let t1 = sampleCascadeDerivatives(field1, samp, patchSizes.y, w.y, 1.0, rest);
  let t2 = sampleCascadeDerivatives(field2, samp, patchSizes.z, w.z, 1.0, rest);

  let tXCrest = vec3<f32>(1.0, 0.0, 0.0) + t0.ddx + t1.ddx;
  let tZCrest = vec3<f32>(0.0, 0.0, 1.0) + t0.ddz + t1.ddz;
  let crestJacobian = tXCrest.x * tZCrest.z - tXCrest.z * tZCrest.x;

  let tXAll = tXCrest + t2.ddx;
  let tZAll = tZCrest + t2.ddz;
  var nAll = normalize(cross(tZAll, tXAll));
  if (nAll.y < 0.0) {
    nAll = -nAll;
  }

  // Rotated micro-octave: resample 15 m field at 0.19x scale (2.85 m) turned by 51 deg
  let microScale = scene.windMicro.z;
  let microGain = scene.windMicro.w;
  let microPatch = patchSizes.z * microScale;
  let fadeMicro = 1.0 - smoothstep(SMALL_FADE_START, SMALL_FADE_END, mean / (microPatch / FFT_N));
  let wMicro = microGain * fadeMicro;
  let c = scene.microRotGain.xy;
  let q = vec2<f32>(c.x * rest.x - c.y * rest.y, c.y * rest.x + c.x * rest.y);

  var slopeM = vec2<f32>(0.0);
  if (wMicro > 0.001) {
    let tm = sampleCascadeDerivatives(field2, samp, microPatch, wMicro, microScale, q);
    let tXm = vec3<f32>(1.0, 0.0, 0.0) + tm.ddx;
    let tZm = vec3<f32>(0.0, 0.0, 1.0) + tm.ddz;
    var nm = normalize(cross(tZm, tXm));
    if (nm.y < 0.0) {
      nm = -nm;
    }
    let rawSlopeM = -nm.xz / max(nm.y, 0.05);
    slopeM = vec2<f32>(
      c.x * rawSlopeM.x + c.y * rawSlopeM.y,
      -c.y * rawSlopeM.x + c.x * rawSlopeM.y,
    );
  }

  let slopeA = -nAll.xz / max(nAll.y, 0.05);
  let slope = slopeA + slopeM;

  let sv = scene.slopeVariance.xyz;
  let gain2 = gain * gain;
  let lost = cascadeLostVariance(gain2 * sv, fade) +
    microGain * microGain * (1.0 - fadeMicro * fadeMicro) * sv.z;

  // Separate sky reflection normal: fade small cascades early (1 -> 3 texels) so reflections stay clean
  let fadeSky = vec3<f32>(
    fade.x,
    cascadeFadeRange(patchSizes, area, 1.0, 3.0).y,
    cascadeFadeRange(patchSizes, mean, 1.0, 3.0).z,
  );
  let ratio1 = select(0.0, fadeSky.y / fade.y, fade.y > 1e-4);
  let ratio2 = select(0.0, fadeSky.z / fade.z, fade.z > 1e-4);
  let tXSky = vec3<f32>(1.0, 0.0, 0.0) + t0.ddx + t1.ddx * ratio1 + t2.ddx * ratio2;
  let tZSky = vec3<f32>(0.0, 0.0, 1.0) + t0.ddz + t1.ddz * ratio1 + t2.ddz * ratio2;
  var nSkyBase = normalize(cross(tZSky, tXSky));
  if (nSkyBase.y < 0.0) {
    nSkyBase = -nSkyBase;
  }
  let fadeMicroSky = 1.0 - smoothstep(1.0, 3.0, mean / (microPatch / FFT_N));
  let microRatio = select(0.0, fadeMicroSky / fadeMicro, fadeMicro > 1e-4);
  let slopeSky = -nSkyBase.xz / max(nSkyBase.y, 0.05) + microRatio * slopeM;

  var out: DualOceanSurface;
  out.normal = normalize(vec3<f32>(-slope.x, 1.0, -slope.y));
  out.roughness = filteredRoughness(scene.rayUpRough.w, lost);
  out.jacobian = crestJacobian;
  out.weights = w;
  out.skyNormal = normalize(vec3<f32>(-slopeSky.x, 1.0, -slopeSky.y));
  out.skyLost = cascadeLostVariance(gain2 * sv, fadeSky) +
    microGain * microGain * (1.0 - fadeMicroSky * fadeMicroSky) * sv.z;
  return out;
}

// --- Microfacet water optics (GGX + Heitz Vis + Schlick Fresnel + backlit crest SSS) ---

export fn schlickFresnel(cosTheta: f32, f0: f32) -> f32 {
  let m = 1.0 - clamp(cosTheta, 0.0, 1.0);
  let m2 = m * m;
  return f0 + (1.0 - f0) * (m2 * m2 * m);
}

export fn reflectAboveHorizon(normal: vec3<f32>, view: vec3<f32>) -> vec3<f32> {
  let r = reflect(-view, normal);
  return select(r, normalize(vec3<f32>(r.x, 0.02, r.z)), r.y < 0.02);
}

export fn ggxWaterSpecular(
  roughness: f32,
  f0: f32,
  normal: vec3<f32>,
  view: vec3<f32>,
  lightDir: vec3<f32>,
  lightColor: vec3<f32>,
) -> vec3<f32> {
  let ndl = dot(normal, lightDir);
  if (ndl <= 0.0) {
    return vec3<f32>(0.0);
  }
  let sum = view + lightDir;
  let sum2 = dot(sum, sum);
  if (sum2 < 1e-8) {
    return vec3<f32>(0.0);
  }
  let h = sum * inverseSqrt(sum2);
  let a = max(roughness * roughness, 1e-4);
  let a2 = a * a;
  let nv = max(dot(normal, view), 1e-4);
  let nl = clamp(ndl, 0.0, 1.0);
  let vh = clamp(dot(view, h), 0.0, 1.0);

  // Use |N x H|^2 for 1 - (N.H)^2 to avoid float32 cancellation at sharp glints
  let nh = dot(normal, h);
  let nxh = cross(normal, h);
  let sin2 = dot(nxh, nxh);
  let denom = nh * nh * a2 + sin2;
  let dist = select(a2 * INV_PI, a2 / max(PI * denom * denom, 1e-12), nh > 0.0);

  // Heitz (2014) height-correlated Smith visibility G2 / (4 * nl * nv)
  let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  let vis = 0.5 / max(gv + gl, 1e-6);

  let fresnel = schlickFresnel(vh, f0);
  return lightColor * (dist * vis * fresnel * nl);
}

// Sharpness- and viewing-angle-gated backlit wave crest glow
export fn evalBacklitCrestGlow(
  normal: vec3<f32>,
  view: vec3<f32>,
  sunDir: vec3<f32>,
  sunLight: vec3<f32>,
  height: f32,
  jacobian: f32,
  distance: f32,
) -> vec3<f32> {
  let v = normalize(vec3<f32>(view.x, 0.0, view.z) + vec3<f32>(0.0, 1e-4, 0.0));
  let l = normalize(vec3<f32>(sunDir.x, 0.0, sunDir.z) + vec3<f32>(0.0, 1e-4, 0.0));
  let back = clamp(dot(v, -l), 0.0, 1.0);
  let back2 = back * back;
  let up = clamp(height / 0.9, 0.0, 1.0);
  let sharp = clamp((1.02 - jacobian) * 5.0, 0.0, 1.0);
  let level = 1.0 - smoothstep(0.06, 0.25, view.y);
  let thin = up * up * (3.0 - 2.0 * up) * sharp * level;
  let face = clamp(dot(normal, view) * 1.5, 0.0, 1.0);
  let lowSun = 1.0 - smoothstep(0.15, 0.6, sunDir.y);
  let nearFade = 1.0 - smoothstep(150.0, 600.0, distance);
  let glowColor = vec3<f32>(0.06, 0.42, 0.36);
  return glowColor * sunLight * (0.55 * back2 * back2 * thin * face * lowSun * nearFade);
}

// --- Wind-stretched multi-LOD Worley cellular foam lace ---

fn worleyCells(p: vec2<f32>) -> vec2<f32> {
  let i = floor(p);
  let f = p - i;
  var f1 = 8.0;
  var f2 = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2<f32>(f32(x), f32(y));
      let r = o + hash2(i + o) - f;
      let d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return sqrt(vec2<f32>(f1, f2));
}

export fn evalWorleyFoamLace(
  windDir: vec2<f32>,
  density: f32,
  p: vec2<f32>,
  footprint: f32,
) -> f32 {
  if (density <= 0.16) {
    return 0.0;
  }
  let size = 0.8;
  let stretch = 1.8;
  let soft = 0.09;

  let warp = vec2<f32>(valueNoise(p / (3.1 * size)), valueNoise(p / (3.1 * size) + 17.3)) - 0.5;
  let along = vec2<f32>(dot(p, windDir), dot(p, vec2<f32>(-windDir.y, windDir.x)));
  let q = along / (size * vec2<f32>(stretch, 1.0)) + 1.4 * warp;

  let resolved = 1.0 - smoothstep(0.1, 0.4, footprint / size);
  var laceOpacity = 0.0;
  if (resolved > 0.0) {
    let big = worleyCells(q);
    let small = worleyCells(q * 2.1 + 5.1);
    let open = smoothstep(0.08, 0.62, big.x);
    let openSmall = smoothstep(0.1, 0.6, small.x);
    let blotch = valueNoise(p / (2.2 * size));
    let structure = clamp(0.55 * open + 0.2 * openSmall + 0.45 * blotch - 0.1, 0.0, 1.0);
    let need = mix(1.15, 0.3, structure);
    let laceShown = smoothstep(need - soft, need + soft, density) * smoothstep(0.18, 0.4, density);
    laceOpacity = laceShown * (0.55 + 0.45 * smoothstep(need, need + 0.35, density));
    if (resolved >= 1.0) {
      return laceOpacity;
    }
  }

  let coarse = 4.0 * size;
  let coarseResolved = 1.0 - smoothstep(0.1, 0.4, footprint / coarse);
  let mean = smoothstep(0.45, 1.0, density) * 0.4;
  var coarseLace = mean;
  if (coarseResolved > 0.0) {
    let cq = along / (coarse * vec2<f32>(stretch, 1.0)) + 0.8 * warp;
    let coarseOpen = smoothstep(0.1, 0.7, worleyCells(cq).x);
    let coarseStructure = clamp(0.6 * coarseOpen + 0.5 * valueNoise(p / (2.5 * coarse)) - 0.1, 0.0, 1.0);
    let coarseNeed = mix(1.5, 0.5, coarseStructure);
    coarseLace =
      smoothstep(coarseNeed - 0.15, coarseNeed + 0.15, density) *
      smoothstep(0.18, 0.4, density) *
      (0.35 + 0.25 * coarseStructure);
  }
  return mix(mix(mean, coarseLace, coarseResolved), laceOpacity, resolved);
}
