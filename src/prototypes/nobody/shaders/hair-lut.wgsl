import { PI } from "./common.wgsl";

@group(0) @binding(0) var tableOut: texture_storage_3d<rgba16float, write>;

const ETA_HAIR: f32 = 1.55;
const CORE_SCATTER: f32 = 0.42;

fn sqr(x: f32) -> f32 {
  return x * x;
}

fn azimuthalSpread(isGray: f32) -> f32 {
  let b = mix(0.30, 0.55, isGray);
  return sqrt(sqr(0.6267 * (0.265 * b + 1.194 * b * b + 5.372 * pow(b, 22.0))) + 0.0091);
}

fn logisticTrimmed(x0: f32, s: f32) -> f32 {
  var x = x0 - 2.0 * PI * round(x0 / (2.0 * PI));
  x = abs(x);
  let e = exp(-x / s);
  let p = 1.0 / (1.0 + exp(-PI / s));
  return e / (s * sqr(1.0 + e)) / (2.0 * p - 1.0);
}

fn fresnelHair(c0: f32) -> f32 {
  let c = clamp(c0, 0.0, 1.0);
  let g = sqrt(max(0.0, 1.0 - (1.0 - c * c) / (ETA_HAIR * ETA_HAIR)));
  let a = (ETA_HAIR * c - g) / (ETA_HAIR * c + g);
  let b = (c - ETA_HAIR * g) / (c + ETA_HAIR * g);
  return 0.5 * (a * a + b * b);
}

fn evalAzimuthalH(h: f32, phi: f32, sinTo: f32, sigmaA: f32, spread: f32, isGray: f32) -> vec4f {
  let cosTo = sqrt(max(1e-4, 1.0 - sinTo * sinTo));
  let etaP = sqrt(ETA_HAIR * ETA_HAIR - sinTo * sinTo) / cosTo;
  let gammaO = asin(clamp(h, -1.0, 1.0));
  let sinGt = clamp(h / etaP, -0.999, 0.999);
  let gammaT = asin(sinGt);
  let cosGt = sqrt(max(1e-4, 1.0 - sinGt * sinGt));
  let cosThetaT = sqrt(max(1e-4, 1.0 - sqr(sinTo / ETA_HAIR)));
  let T = exp(-sigmaA * 2.0 * cosGt / cosThetaT);
  let f = fresnelHair(cosTo * sqrt(max(0.0, 1.0 - h * h)));
  let a1 = sqr(1.0 - f) * T;
  let a2 = a1 * T * f;
  let medulla = CORE_SCATTER * isGray * (1.0 - smoothstep(0.5, 0.9, abs(h)));
  let a3 = a2 * f * T / max(1.0 - f * T, 1e-4);
  return vec4f(
    f * logisticTrimmed(phi + 2.0 * gammaO, spread),
    (1.0 - medulla) * a1 * logisticTrimmed(phi - (2.0 * gammaT - 2.0 * gammaO + PI), spread),
    a2 * logisticTrimmed(phi - (4.0 * gammaT - 2.0 * gammaO + 2.0 * PI), spread),
    (a3 + medulla * a1) / (2.0 * PI),
  );
}

@compute @workgroup_size(4, 4, 4)
fn cs_main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= 64u || g.y >= 32u || g.z >= 32u) {
    return;
  }
  let phi = PI * f32(g.x) / 63.0;
  let sinTo = sin(0.5 * PI * f32(g.y) / 31.0 * 0.99);
  let sigmaA = 8.0 * sqr(f32(g.z % 16u) / 15.0);
  let isGray = f32(g.z / 16u);
  let spread = azimuthalSpread(isGray);
  var sum = vec4f(0.0);
  for (var i = 0; i < 64; i++) {
    let h = (f32(i) + 0.5) / 32.0 - 1.0;
    sum += evalAzimuthalH(h, phi, sinTo, sigmaA, spread, isGray);
  }
  textureStore(tableOut, g, sum / 64.0);
}
