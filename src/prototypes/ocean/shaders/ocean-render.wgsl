struct RenderUniforms {
  // x: width, y: height, z: timeSec, w: capillaryShift
  viewport: vec4<f32>,
  // x: camY, y: pitchSin, z: pitchCos, w: focal
  camera: vec4<f32>,
  // xyz: unit sun direction (local ENU/EUS in astronomical mode, camera-local in classic), w: sunIlluminanceScale
  sunDir: vec4<f32>,
  // xyz: horizon base haze RGB (classic), w: foamScale
  hazeFoam: vec4<f32>,
  // x: exposure, y: celestialMode (0 classic, 1 astronomical), z: headingSin, w: headingCos
  grading: vec4<f32>,
  // xyz: local unit vector toward Moon, w: apparent angular radius (radians)
  moonDir: vec4<f32>,
  // xyz: local unit vector from Moon toward Sun, w: lunar illuminated fraction
  moonLight: vec4<f32>,
  // J2000 equatorial transform rows: X = RA0, Y = North Celestial Pole, Z = RA6h
  eqRowX: vec4<f32>,
  eqRowY: vec4<f32>,
  eqRowZ: vec4<f32>,
  // x: starVisibility, y: moonSurfaceRadiance, z: starRadianceScale, w: earthshineScale
  night: vec4<f32>,
};

@group(0) @binding(0) var<uniform> params: RenderUniforms;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var hd0Tex: texture_2d<f32>;
@group(0) @binding(3) var sl0Tex: texture_2d<f32>;
@group(0) @binding(4) var hd1Tex: texture_2d<f32>;
@group(0) @binding(5) var sl1Tex: texture_2d<f32>;
@group(0) @binding(6) var lutTex: texture_2d<f32>;
@group(0) @binding(7) var capTex: texture_2d<f32>;
@group(0) @binding(8) var<storage, read> blockMax: array<f32>;
@group(0) @binding(9) var<storage, read> blockMin: array<f32>;
@group(0) @binding(10) var<storage, read> globalBounds: array<vec4<f32>>;
@group(0) @binding(11) var clampSampler: sampler;
@group(0) @binding(12) var starSampler: sampler;
@group(0) @binding(13) var transTex: texture_2d<f32>;
@group(0) @binding(14) var skyViewTex: texture_2d<f32>;
@group(0) @binding(15) var starTex: texture_2d<f32>;

const PI: f32 = 3.14159265359;
const TWO_PI: f32 = 6.28318530718;
const INV_PI: f32 = 0.3183099;
const INV_L0: f32 = 1.0 / 180.0;
const INV_L1: f32 = 1.0 / 23.0;

// Classic ocean-wasm daylight palette constants
const SKY_ZENITH: vec3<f32> = vec3<f32>(0.012, 0.1101953, 0.42);
const SKY_HORIZON: vec3<f32> = vec3<f32>(0.20, 0.3595313, 0.5404688);
const MIE_TINT: vec3<f32> = vec3<f32>(0.50, 0.34375, 0.140625);
const SUN_RADIANCE: vec3<f32> = vec3<f32>(34.0, 28.0, 20.0);
const FOAM_BRIGHT: vec3<f32> = vec3<f32>(0.92, 0.95, 0.97);
const FOAM_SUBMERGED: vec3<f32> = vec3<f32>(0.5625, 0.78125, 0.8125);
const WATER_DEEP: vec3<f32> = vec3<f32>(0.0018, 0.016, 0.038);
const WATER_SSS: vec3<f32> = vec3<f32>(0.006, 0.155, 0.165);

// Physical cloudless atmosphere constants
const RG: f32 = 6360.0;
const RT: f32 = 6460.0;
const SKY_W: f32 = 256.0;
const SKY_H: f32 = 144.0;
const SUN_ANG_R: f32 = 0.004675;

fn sampleField(tex: texture_2d<f32>, pos: vec2<f32>, invDomain: f32) -> vec4<f32> {
  return textureSampleLevel(tex, linearSampler, pos * invDomain + (0.5 / 256.0), 0.0);
}

fn evaluateOceanHeight(worldXZ: vec2<f32>) -> vec4<f32> {
  let disp = sampleField(hd0Tex, worldXZ, INV_L0) + sampleField(hd1Tex, worldXZ, INV_L1);
  let inverted = worldXZ - disp.yz;
  let c0 = sampleField(hd0Tex, inverted, INV_L0);
  let c1 = sampleField(hd1Tex, inverted, INV_L1);
  let combinedJ = c0.w * 0.65 + c1.w * 0.85125 - 0.20;
  return vec4<f32>(inverted, c0.x + c1.x, combinedJ);
}

fn evaluateClassicSky(dir: vec3<f32>, sun: vec3<f32>) -> vec3<f32> {
  var radiance = mix(SKY_ZENITH, SKY_HORIZON, exp(max(dir.y, 0.0) * -3.4));
  let cosSun = max(dot(dir, sun), 0.0);
  let c2 = cosSun * cosSun;
  let c4 = c2 * c2;
  let c8 = c4 * c4;
  let c16 = c8 * c8;
  let c32 = c16 * c16;
  radiance += MIE_TINT * (c8 + 2.0 * c32 * c32);

  let oneMinusCos = 1.0 - cosSun;
  if (oneMinusCos <= 0.02) {
    let halo = 0.30 * exp(-850.0 * oneMinusCos) + 0.85 * exp(-7500.0 * oneMinusCos);
    radiance += SUN_RADIANCE * halo;
  }

  if (dir.y > 0.03) {
    let denom = dir.y + 0.14;
    let rawUv = vec2<f32>(
      (dir.x / denom * 0.5 + 3.2) / 6.4,
      (dir.z / denom * 1.2 + 7.2) / 14.4,
    );
    let cloudUv = clamp(rawUv, vec2<f32>(0.5 / 256.0), vec2<f32>(255.5 / 256.0));
    let cloudNoise = textureSampleLevel(lutTex, linearSampler, cloudUv, 0.0).r;
    let cloudMask =
      clamp((cloudNoise - 0.4592187) * 3.0, 0.0, 1.0) *
      clamp(dir.y * 3.0, 0.0, 1.0) *
      0.5;
    radiance = mix(radiance, FOAM_BRIGHT, cloudMask);
  }

  return radiance;
}

// --- Cloudless physical atmosphere + NASA starfield + astronomical Sun & Moon ---

fn sampleTransAtSeaLevel(mu: f32) -> vec3<f32> {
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

fn sunBelowSeaHorizon(mu: f32) -> bool {
  let r = RG + 0.01;
  let rho = sqrt(max(0.0, (r - RG) * (r + RG)));
  return mu < -rho / r;
}

fn sampleSkyAtmo(dir: vec3<f32>) -> vec3<f32> {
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
  let sl = length(params.sunDir.xz);
  var lvc = 1.0;
  if (dl > 1e-6 && sl > 1e-6) {
    lvc = clamp(dot(dir.xz, params.sunDir.xz) / (dl * sl), -1.0, 1.0);
  }
  uv.x = sqrt(max(-lvc * 0.5 + 0.5, 0.0));

  let subUv = vec2<f32>(
    (uv.x + 0.5 / SKY_W) * (SKY_W / (SKY_W + 1.0)),
    (uv.y + 0.5 / SKY_H) * (SKY_H / (SKY_H + 1.0)),
  );
  return textureSampleLevel(skyViewTex, clampSampler, subUv, 0.0).rgb * params.sunDir.w;
}

fn evalSunIlluminance() -> vec3<f32> {
  if (sunBelowSeaHorizon(params.sunDir.y)) {
    return vec3<f32>(0.0);
  }
  return sampleTransAtSeaLevel(params.sunDir.y) * params.sunDir.w;
}

fn evalMoonIlluminance() -> vec3<f32> {
  if (params.moonDir.y <= 0.0) {
    return vec3<f32>(0.0);
  }
  let radius = params.moonDir.w;
  let omega = PI * radius * radius;
  let illumFrac = params.moonLight.w;
  return sampleTransAtSeaLevel(params.moonDir.y) *
    (params.night.y * omega * illumFrac);
}

fn evalStellarRadiance(dir: vec3<f32>, pixelAngle: f32, minLod: f32) -> vec3<f32> {
  if (dir.y <= 0.0 || params.night.x <= 0.0) {
    return vec3<f32>(0.0);
  }
  let eq = normalize(vec3<f32>(
    dot(params.eqRowX.xyz, dir),
    dot(params.eqRowY.xyz, dir),
    dot(params.eqRowZ.xyz, dir),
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
  return atlas * (params.night.x * params.night.z * horizonFade * extinction);
}

struct MoonDiscSample {
  radiance: vec3<f32>,
  coverage: f32,
};

fn evalMoonDisc(dir: vec3<f32>, pixelAngle: f32) -> MoonDiscSample {
  var result: MoonDiscSample;
  result.radiance = vec3<f32>(0.0);
  result.coverage = 0.0;
  if (dir.y <= 0.0 || params.moonDir.y < -params.moonDir.w) {
    return result;
  }

  let center = normalize(params.moonDir.xyz);
  let cosine = clamp(dot(dir, center), -1.0, 1.0);
  let angle = sqrt(max(2.0 * (1.0 - cosine), 0.0));
  let radius = max(params.moonDir.w, 0.00001);
  let aa = max(pixelAngle * 0.65, 0.000001);
  result.coverage = 1.0 - smoothstep(radius - aa, radius + aa, angle);
  if (result.coverage <= 0.0) {
    return result;
  }

  let tangent = (dir - center * cosine) / sin(radius);
  let discN = normalize(tangent - center * sqrt(max(1.0 - dot(tangent, tangent), 0.0)));
  let incidence = max(dot(discN, normalize(params.moonLight.xyz)), 0.0);
  let emergence = max(dot(discN, -center), 0.001);
  // Lommel-Seeliger lunar surface law keeps Full Moon evenly bright and crescents crisp
  let lit = clamp((2.0 * incidence) / max(incidence + emergence, 0.001), 0.0, 1.0);
  let earthshine = params.night.w * (1.0 - params.moonLight.w);
  let extinction = sampleTransAtSeaLevel(max(dir.y, 0.001));
  result.radiance =
    extinction *
    (vec3<f32>(0.92, 0.94, 1.0) * params.night.y * lit +
      vec3<f32>(0.55, 0.65, 0.9) * earthshine);
  return result;
}

fn evalSunDisc(dir: vec3<f32>, pixelAngle: f32) -> vec3<f32> {
  if (sunBelowSeaHorizon(dir.y)) {
    return vec3<f32>(0.0);
  }
  let c = dot(dir, params.sunDir.xyz);
  let ang = sqrt(max(2.0 * (1.0 - c), 0.0));
  let pix = max(pixelAngle * 0.75, 0.00001);
  let edge = 1.0 - smoothstep(SUN_ANG_R - pix, SUN_ANG_R + pix, ang);
  if (edge <= 0.0) {
    return vec3<f32>(0.0);
  }
  let x = min(ang / SUN_ANG_R, 1.0);
  let mu = sqrt(max(1.0 - x * x, 0.0));
  let limb = vec3<f32>(1.0) - vec3<f32>(0.397, 0.503, 0.652) * (1.0 - mu);
  let rad = params.sunDir.w / (PI * SUN_ANG_R * SUN_ANG_R);
  return rad * limb * edge * sampleTransAtSeaLevel(max(dir.y, -0.01));
}

fn evalNightSkyGlow(dir: vec3<f32>) -> vec3<f32> {
  let y = max(dir.y, 0.002);
  let horiz = 0.35 + 0.65 * exp(-y * 3.8);
  // Subtle natural night airglow + physical Rayleigh scattering of moonlight across the sky dome
  let airglow = vec3<f32>(0.0000032, 0.0000052, 0.0000090) * (params.night.x * horiz);
  let moonE = evalMoonIlluminance();
  let moonDirUnit = normalize(params.moonDir.xyz);
  let cosM = max(dot(dir, moonDirUnit), 0.0);
  let rayPhase = 0.65 + 0.35 * cosM * cosM;
  let moonRayleigh = moonE * (vec3<f32>(0.032, 0.056, 0.105) * rayPhase * horiz);
  return airglow + moonRayleigh;
}

fn evaluateAstronomicalSky(
  dirIn: vec3<f32>,
  withDiscs: bool,
  pixelAngle: f32,
  starMinLod: f32,
) -> vec3<f32> {
  var atmoDir = dirIn;
  atmoDir.y = max(atmoDir.y, 0.0005);
  atmoDir = normalize(atmoDir);
  let atmosphere = sampleSkyAtmo(atmoDir) + evalNightSkyGlow(atmoDir);
  var celestial = evalStellarRadiance(dirIn, pixelAngle, starMinLod);
  if (withDiscs) {
    celestial += evalSunDisc(dirIn, pixelAngle);
    let moon = evalMoonDisc(dirIn, pixelAngle);
    // Unlit lunar disc occludes stars behind it while atmosphere scatters in front
    celestial = celestial * (1.0 - moon.coverage) + moon.radiance * moon.coverage;
  }
  return atmosphere + celestial;
}

fn lambdaSmithIso(w: vec3<f32>, sig2: f32) -> f32 {
  let xz2 = max(dot(w.xz, w.xz), 1e-8);
  let cotT = w.y * inverseSqrt(xz2);
  let a = max(cotT, 1e-3) / sqrt(2.0 * max(sig2, 1e-7));
  if (a >= 1.6) {
    return 0.0;
  }
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}

fn gaussianGlitter(
  viewDir: vec3<f32>,
  lightDir: vec3<f32>,
  slope: vec2<f32>,
  sig2: f32,
) -> f32 {
  if (lightDir.y <= 0.0) {
    return 0.0;
  }
  let hvRaw = viewDir + lightDir;
  let hv = hvRaw * inverseSqrt(max(dot(hvRaw, hvRaw), 1e-12));
  let hs = -hv.xz / max(hv.y, 1e-3);
  let dsl = hs - slope;
  let s2 = max(sig2, 1e-5);
  let pdf = exp(-0.5 * dot(dsl, dsl) / s2) / (TWO_PI * s2);
  let hy2 = hv.y * hv.y;
  let dm = pdf / max(hy2 * hy2, 1e-6);
  let g = 1.0 / (1.0 + lambdaSmithIso(viewDir, s2) + lambdaSmithIso(lightDir, s2));
  let omt = 1.0 - clamp(dot(viewDir, hv), 0.0, 1.0);
  let omt2 = omt * omt;
  let fh = 0.02 + 0.98 * omt2 * omt2 * omt;
  return (fh * dm * g) / (4.0 * max(viewDir.y, 0.02));
}

fn ggxSpecularTerm(
  normal: vec3<f32>,
  viewDir: vec3<f32>,
  lightDir: vec3<f32>,
  alpha2: f32,
  nDotV: f32,
  fresnel: f32,
) -> f32 {
  let nDotL = max(dot(normal, lightDir), 0.0);
  if (nDotL <= 0.0) {
    return 0.0;
  }
  let halfVec = normalize(lightDir + viewDir);
  let nDotH = max(dot(normal, halfVec), 0.0);
  let ggxDenom = (alpha2 - 1.0) * nDotH * nDotH + 1.0;
  let ndf = (alpha2 * INV_PI) / (ggxDenom * ggxDenom);
  let gLight = sqrt(nDotL * nDotL * (1.0 - alpha2) + alpha2) + nDotL;
  let gView = sqrt(nDotV * nDotV * (1.0 - alpha2) + alpha2) + nDotV;
  return (ndf / (gLight * gView)) * nDotL * fresnel;
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let width = params.viewport.x;
  let height = params.viewport.y;
  let aspect = width / height;
  let refDim = select(height, width * pow(height / width, 0.42), width < height);

  let px = (floor(fragPos.x) - 0.5 * width) / refDim;
  let py = (0.5 * height - floor(fragPos.y)) / refDim;

  let camY = params.camera.x;
  let pitchSin = params.camera.y;
  let pitchCos = params.camera.z;
  let focal = params.camera.w;
  let isAstro = params.grading.y >= 0.5;
  let pixelAngle = 1.0 / max(refDim * focal, 1.0);

  var rayRaw: vec3<f32>;
  if (isAstro) {
    let camLocalY = py * pitchCos + focal * pitchSin;
    let camLocalZ = focal * pitchCos - py * pitchSin;
    let sinH = params.grading.z;
    let cosH = params.grading.w;
    // Heading clockwise from True North (-Z): right = (cosH, 0, sinH), fwd = (sinH, 0, -cosH)
    rayRaw = vec3<f32>(
      px * cosH + camLocalZ * sinH,
      camLocalY,
      px * sinH - camLocalZ * cosH,
    );
  } else {
    rayRaw = vec3<f32>(
      px,
      py * pitchCos + focal * pitchSin,
      focal * pitchCos - py * pitchSin,
    );
    if (aspect < 1.0) {
      let yaw = (1.0 - max(aspect, 0.42)) * 0.16;
      let cy = cos(yaw);
      let sy = sin(yaw);
      rayRaw = vec3<f32>(
        rayRaw.x * cy + rayRaw.z * sy,
        rayRaw.y,
        -rayRaw.x * sy + rayRaw.z * cy,
      );
    }
  }

  let rayDir = normalize(rayRaw);
  let viewDir = -rayDir;
  let sun = params.sunDir.xyz;
  let bounds = globalBounds[0];
  let globalMaxH = bounds.x;
  let globalMinH = bounds.y;

  var color: vec3<f32>;

  if (rayDir.y > 0.03 || (rayDir.y >= 0.0 && camY > globalMaxH)) {
    if (isAstro) {
      color = evaluateAstronomicalSky(rayDir, true, pixelAngle, 0.0);
    } else {
      color = evaluateClassicSky(rayDir, sun);
    }
  } else {
    var tLow = 0.0;
    var tHigh = 0.25;
    var hit = false;

    if (-rayDir.y > 0.03) {
      let ceilH = max(5.5, globalMaxH);
      tHigh = max(0.25, (camY - ceilH) / -rayDir.y);
      tLow = tHigh;
    }

    for (var step = 0; step < 400; step++) {
      if (tHigh >= 3600.0) {
        break;
      }
      let rayY = tHigh * rayDir.y + camY;
      if (rayY <= globalMaxH) {
        if (rayY < globalMinH) {
          hit = true;
          break;
        }
        let worldXZ = tHigh * rayDir.xz;
        let cellX = u32(i32(worldXZ.x * (256.0 * INV_L0) + 65536.0));
        let cellZ = u32(i32(worldXZ.y * (256.0 * INV_L0) + 65536.0));
        let bi = (((cellZ >> 3u) & 31u) << 5u) | ((cellX >> 3u) & 31u);
        if (rayY <= blockMax[bi]) {
          if (rayY < blockMin[bi] || rayY <= evaluateOceanHeight(worldXZ).z) {
            hit = true;
            break;
          }
        }
      }
      tLow = tHigh;
      tHigh += tHigh * 0.016 + 0.14;
    }

    if (!hit && rayDir.y >= 0.0) {
      if (isAstro) {
        color = evaluateAstronomicalSky(rayDir, true, pixelAngle, 0.0);
      } else {
        color = evaluateClassicSky(rayDir, sun);
      }
    } else {
      var surf: vec4<f32>;
      if (!hit) {
        tHigh = min(camY / -rayDir.y, 3600.0);
        surf = evaluateOceanHeight(tHigh * rayDir.xz);
      } else {
        for (var iter = 0; iter < 7; iter++) {
          let tMid = (tLow + tHigh) * 0.5;
          surf = evaluateOceanHeight(tMid * rayDir.xz);
          if (tMid * rayDir.y + camY > surf.z) {
            tLow = tMid;
          } else {
            tHigh = tMid;
          }
        }
      }

      let q = surf.xy;
      let slope0 = sampleField(sl0Tex, q, INV_L0).xy;
      let slope1 = sampleField(sl1Tex, q, INV_L1).xy;
      let detailAtten = exp(-tHigh * 0.0025);
      var normal = vec3<f32>(
        slope0.x + slope1.x * detailAtten,
        1.0,
        slope0.y + slope1.y * detailAtten,
      );

      if (tHigh < 80.0) {
        let capFade = exp(-tHigh * 0.028);
        let shift = params.viewport.w;
        let uv1 = (q * 4.6 + vec2<f32>(shift, shift)) * (1.0 / 16.0) + (0.5 / 128.0);
        let uv2 = (q * 13.0 + vec2<f32>(-shift, shift)) * (1.0 / 16.0) + (0.5 / 128.0);
        let cap1 = textureSampleLevel(capTex, linearSampler, uv1, 0.0).xy;
        let cap2 = textureSampleLevel(capTex, linearSampler, uv2, 0.0).zw;
        normal.x += cap1.x * (capFade * 0.45) + cap2.x * (capFade * capFade * 0.42);
        normal.z += cap1.y * (capFade * 0.45) + cap2.y * (capFade * capFade * 0.42);
      }

      normal = normalize(normal);

      let nDotV = max(dot(normal, viewDir), 0.0018);
      let omt = 1.0 - nDotV;
      let omt2 = omt * omt;
      let fresnel = 0.0204 + 0.9796 * omt2 * omt2 * omt;
      let nDotL = max(dot(normal, sun), 0.0);

      var reflectDir = 2.0 * nDotV * normal - viewDir;
      let troughOcc = max(clamp(reflectDir.y * 3.0 + 0.35, 0.0, 1.0), 0.35);
      reflectDir.y = max(reflectDir.y, 0.0018);
      let reflUnit = normalize(reflectDir);

      let hazeAmount = 1.0 - exp(-tHigh * 0.0018);
      let rough = 0.010 + hazeAmount * 0.036;
      let alpha2 = rough * rough;

      if (isAstro) {
        // Distance- and footprint-adaptive unresolved Cox-Munk slope variance
        let pixelWorld = (tHigh * pixelAngle) / max(viewDir.y, 0.045);
        let aaVar = clamp(pixelWorld * pixelWorld * 0.00018, 0.0, 0.022);
        let sig2 = 0.0028 + 0.0042 * smoothstep(25.0, 480.0, tHigh) + aaVar;
        let sig = sqrt(sig2);

        // Grazing-angle visible-facet tilt + smoothed Fresnel (matching ocean.js)
        let vh = normalize(vec3<f32>(viewDir.x, 0.0, viewDir.z) + vec3<f32>(1e-5, 0.0, 0.0));
        let aV = max(viewDir.y, 1e-3) / max(sqrt(max(1.0 - viewDir.y * viewDir.y, 1e-6)), 1e-3) / (1.4142 * max(sig, 1e-3));
        let tilt = 0.32 * sig * (1.0 - smoothstep(0.0, 2.5, aV));
        let nV = normalize(normal + vh * tilt);
        var reflAstro = reflect(-viewDir, nV);
        reflAstro.y = abs(reflAstro.y) * 0.4 + max(reflAstro.y, 0.0) * 0.6;
        reflAstro = normalize(reflAstro);

        let nF = normalize(mix(normal, vec3<f32>(0.0, 1.0, 0.0), 0.42));
        let omtF = 1.0 - max(dot(nF, viewDir), 0.0);
        let omtF2 = omtF * omtF;
        let frAstro = 0.02 + 0.98 * omtF2 * omtF2 * omtF;

        // Roughness-prefiltered night sky reflection (high mip LOD eliminates aliased star static)
        let reflStarLod = clamp(6.5 + sig * 18.0, 6.5, 10.0);
        let reflSky = evaluateAstronomicalSky(reflAstro, false, pixelAngle * 4.0, reflStarLod);

        let sunE = evalSunIlluminance();
        let moonE = evalMoonIlluminance();
        let skyUp = evaluateAstronomicalSky(vec3<f32>(0.0, 1.0, 0.0), false, 0.25, 9.0);
        let skyHemi =
          skyUp * 0.55 +
          sampleSkyAtmo(normalize(vec3<f32>(0.94, 0.34, 0.0))) * 0.225 +
          sampleSkyAtmo(normalize(vec3<f32>(-0.94, 0.34, 0.0))) * 0.225;

        let moonDirUnit = normalize(params.moonDir.xyz);
        let waterBodyCol = vec3<f32>(0.016, 0.080, 0.096);
        let sssCol = vec3<f32>(0.035, 0.120, 0.085);

        // Diffuse upwelling body scatter + backlit solar crest SSS
        var body =
          waterBodyCol *
          (skyHemi * 1.6 + (sunE * max(sun.y, 0.0) + moonE * max(moonDirUnit.y, 0.0)) * 0.8);
        let crest = clamp((surf.z - 0.05) / 0.9, 0.0, 1.0);
        let toSun = max(dot(sun, -viewDir), 0.0);
        let thin = pow(clamp(0.5 - 0.5 * dot(sun, normal), 0.0, 1.0), 3.0);
        let k1 = 2.6 * crest * crest * pow(toSun, 4.0) * thin * exp(-tHigh / 600.0);
        body += sssCol * sunE * k1;

        // Physical Gaussian slope-distribution solar & lunar glitter
        let waveSlope = vec2<f32>(
          -normal.x / max(normal.y, 0.05),
          -normal.z / max(normal.y, 0.05),
        );
        let sunSpec = sunE * gaussianGlitter(viewDir, sun, waveSlope, sig2);
        let moonSpec = moonE * gaussianGlitter(viewDir, moonDirUnit, waveSlope, sig2);

        color = body * (1.0 - frAstro) + reflSky * frAstro + sunSpec + moonSpec;

        // Lacy crest foam lit physically by Sun + Moon + hemisphere ambient
        let foamScale = params.hazeFoam.w;
        let foamBase = clamp((0.85125 - surf.w) * 1.9 * foamScale, 0.0, 1.0);
        if (foamBase > 0.03) {
          let foamLo = textureSampleLevel(lutTex, linearSampler, q * (2.15 / 16.0), 0.0).g;
          let foamHi = textureSampleLevel(
            lutTex,
            linearSampler,
            (q * 9.0 + vec2<f32>(3.0, 1.75)) * (1.0 / 16.0),
            0.0,
          ).g;
          let lace = 1.0 - abs(2.0 * foamHi - 1.0);
          let density =
            clamp(
              (0.45 * foamLo + 0.60 * foamHi * lace + 1.35 * foamBase - 0.625) * 2.25,
              0.0,
              1.0,
            ) *
            (0.25 + 0.75 * lace) *
            exp(-tHigh * 0.0012);
          let foamAmb = skyHemi * 1.0 + skyUp * 0.3;
          let foamAmbN = mix(foamAmb, vec3<f32>(dot(foamAmb, vec3<f32>(0.2126, 0.7152, 0.0722))), 0.85);
          let moonNdotL = max(dot(normal, moonDirUnit), 0.0);
          let foamAlb = vec3<f32>(0.82, 0.87, 0.92) * (0.78 + 0.30 * foamHi);
          let foamColor =
            foamAlb *
            (sunE * (nDotL * 0.159) + moonE * (moonNdotL * 0.318) + foamAmbN * 1.45);
          color = mix(color, foamColor, density * 0.92);
        }

        // Physical aerial perspective matching marine extinction floor
        let fogExt = max(vec3<f32>(1.02e-5, 1.80e-5, 3.75e-5), vec3<f32>(1.1e-4));
        let fogT = exp(-fogExt * tHigh);
        let horizDir = normalize(vec3<f32>(rayDir.x, 0.002, rayDir.z));
        let fogCol = sampleSkyAtmo(horizDir) + skyHemi * (0.15 * params.night.x);
        color = color * fogT + fogCol * (1.0 - fogT);
      } else {
        // Classic ocean-wasm daylight shading (pixel-exact to source)
        color = evaluateClassicSky(reflUnit, sun) * (troughOcc * fresnel);

        let crestFactor = clamp((surf.z + 0.5) * 0.30, 0.0, 1.0);
        let backScatter = max(-dot(normalize(normal * 0.45 + sun), viewDir), 0.0);
        let sssAmount =
          (backScatter * backScatter * backScatter * 1.8 + nDotL * 0.08) *
          (crestFactor * crestFactor * crestFactor);
        let bodyScatter =
          WATER_SSS * sssAmount + WATER_DEEP * (nDotL * 0.65 + 0.35);
        color += bodyScatter * (1.0 - fresnel);

        let sunSpec = ggxSpecularTerm(normal, viewDir, sun, alpha2, nDotV, fresnel);
        color += SUN_RADIANCE * sunSpec;

        let foamScale = params.hazeFoam.w;
        let foamBase = clamp((0.85125 - surf.w) * 1.9 * foamScale, 0.0, 1.0);
        if (foamBase > 0.03) {
          let foamLo = textureSampleLevel(lutTex, linearSampler, q * (2.15 / 16.0), 0.0).g;
          let foamHi = textureSampleLevel(
            lutTex,
            linearSampler,
            (q * 9.0 + vec2<f32>(3.0, 1.75)) * (1.0 / 16.0),
            0.0,
          ).g;
          let lace = 1.0 - abs(2.0 * foamHi - 1.0);
          let density =
            clamp(
              (0.45 * foamLo + 0.60 * foamHi * lace + 1.35 * foamBase - 0.625) * 2.25,
              0.0,
              1.0,
            ) *
            (0.25 + 0.75 * lace) *
            exp(-tHigh * 0.0012);
          let foamLight =
            (SUN_RADIANCE * (nDotL * 0.042) + SKY_HORIZON * 0.90 + vec3<f32>(0.18, 0.22, 0.26)) *
            (0.6875 + 0.3125 * foamHi);
          let foamColor = mix(FOAM_SUBMERGED, FOAM_BRIGHT, density) * foamLight;
          color = mix(color, foamColor, density);
        }

        let horizDir = normalize(vec3<f32>(rayDir.x, 0.0018, rayDir.z));
        let hCos = max(dot(horizDir, sun), 0.0);
        let hc2 = hCos * hCos;
        let hc4 = hc2 * hc2;
        let hc8 = hc4 * hc4;
        let hc16 = hc8 * hc8;
        let hc32 = hc16 * hc16;
        let hazeRadiance = params.hazeFoam.xyz + MIE_TINT * (hc8 + 2.0 * hc32 * hc32);
        color = mix(color, hazeRadiance, hazeAmount);
      }
    }
  }

  if (isAstro) {
    // Raw linear HDR radiance clamped within finite f16 range for bloom + AgX composite
    return vec4<f32>(min(max(color, vec3<f32>(0.0)), vec3<f32>(60000.0)), 1.0);
  }

  let exposed = color * params.grading.x;
  let mapped = clamp(
    (exposed * (2.51 * exposed + 0.03)) / (exposed * (2.43 * exposed + 0.59) + 0.14),
    vec3<f32>(0.0),
    vec3<f32>(1.0),
  );
  let srgb = 1.138 * sqrt(mapped) - 0.138 * mapped;
  return vec4<f32>(srgb, 1.0);
}
