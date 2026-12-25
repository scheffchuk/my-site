struct SkyUniforms {
  // xyz: local sun direction, w: haze multiplier (1.0)
  sunHaze: vec4<f32>,
};

@group(0) @binding(0) var<uniform> skyCfg: SkyUniforms;
@group(0) @binding(1) var transTex: texture_2d<f32>;
@group(0) @binding(2) var msTex: texture_2d<f32>;
@group(0) @binding(3) var clampSampler: sampler;
@group(0) @binding(4) var skyViewOut: texture_storage_2d<rgba16float, write>;

const PI: f32 = 3.14159265359;
const RG: f32 = 6360.0;
const RT: f32 = 6460.0;
const SKY_W: f32 = 256.0;
const SKY_H: f32 = 144.0;
const MS_SIZE: f32 = 32.0;
const RAYLEIGH_SCAT: vec3<f32> = vec3<f32>(5.802e-3, 13.558e-3, 33.1e-3);
// Clear maritime air: half Earth-default Mie haze for deep marine blue zenith over golden horizon
const MIE_SCAT: f32 = 1.998e-3;
const MIE_EXT: f32 = 2.20e-3;
const OZONE_ABS: vec3<f32> = vec3<f32>(0.650e-3, 1.881e-3, 0.085e-3);

struct MediumSample {
  ext: vec3<f32>,
  rayS: vec3<f32>,
  mieS: f32,
};

fn evalMedium(altKm: f32, haze: f32) -> MediumSample {
  let h = max(altKm, 0.0);
  let dR = exp(-h / 8.0);
  let dM = exp(-h / 1.2);
  let dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  var m: MediumSample;
  m.rayS = RAYLEIGH_SCAT * dR;
  m.mieS = MIE_SCAT * dM * haze;
  m.ext = m.rayS + vec3<f32>(MIE_EXT * dM * haze) + OZONE_ABS * dO;
  return m;
}

fn raySphereDist(ro: vec3<f32>, rd: vec3<f32>, radius: f32) -> vec2<f32> {
  let l = length(ro);
  let b = dot(ro, rd);
  let c = (l - radius) * (l + radius);
  let disc = b * b - c;
  if (disc < 0.0) {
    return vec2<f32>(-1.0, -1.0);
  }
  let s = sqrt(disc);
  return vec2<f32>(-b - s, -b + s);
}

fn sampleTrans(r: f32, mu: f32) -> vec3<f32> {
  let H = sqrt(RT * RT - RG * RG);
  let rho = sqrt(max(0.0, (r - RG) * (r + RG)));
  let disc = r * r * (mu * mu - 1.0) + RT * RT;
  let d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
  let dMin = RT - r;
  let dMax = rho + H;
  let uv = vec2<f32>((d - dMin) / (dMax - dMin), rho / H);
  return textureSampleLevel(transTex, clampSampler, uv, 0.0).rgb;
}

fn belowHorizon(r: f32, mu: f32) -> bool {
  let rho = sqrt(max(0.0, (r - RG) * (r + RG)));
  return mu < -rho / r;
}

fn phaseRayleigh(c: f32) -> f32 {
  return (3.0 / (16.0 * PI)) * (1.0 + c * c);
}

fn phaseMie(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (3.0 / (8.0 * PI)) *
    ((1.0 - g2) * (1.0 + c * c)) /
    ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}

@compute @workgroup_size(8, 8, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 144u) {
    return;
  }

  let rawUv = (vec2<f32>(gid.xy) + 0.5) / vec2<f32>(SKY_W, SKY_H);
  let uv = vec2<f32>(
    (rawUv.x - 0.5 / SKY_W) * (SKY_W / (SKY_W - 1.0)),
    (rawUv.y - 0.5 / SKY_H) * (SKY_H / (SKY_H - 1.0)),
  );

  let haze = skyCfg.sunHaze.w;
  let r = RG + 0.01;
  let vHorizon = sqrt(max(0.0, (r - RG) * (r + RG)));
  let cosBeta = vHorizon / r;
  let beta = acos(clamp(cosBeta, -1.0, 1.0));
  let zha = PI - beta;

  var vza: f32;
  if (uv.y < 0.5) {
    var coord = 2.0 * uv.y;
    coord = 1.0 - coord;
    coord *= coord;
    coord = 1.0 - coord;
    vza = zha * coord;
  } else {
    var coord = uv.y * 2.0 - 1.0;
    coord *= coord;
    vza = zha + beta * coord;
  }

  let vzc = cos(vza);
  let vzs = sin(vza);
  let cx = uv.x * uv.x;
  let lvc = -(cx * 2.0 - 1.0);
  let lvs = sqrt(max(0.0, 1.0 - lvc * lvc));
  let rd = vec3<f32>(vzs * lvc, vzc, vzs * lvs);

  let smu = clamp(skyCfg.sunHaze.y, -1.0, 1.0);
  let sun = vec3<f32>(sqrt(max(0.0, 1.0 - smu * smu)), smu, 0.0);
  let ro = vec3<f32>(0.0, r, 0.0);

  let tTop = raySphereDist(ro, rd, RT);
  let tGround = raySphereDist(ro, rd, RG);
  let tMax = select(tTop.y, tGround.x, tGround.x > 0.0);

  let cosT = dot(rd, sun);
  let pR = phaseRayleigh(cosT);
  let pM = phaseMie(cosT, 0.84);

  var lum = vec3<f32>(0.0);
  var trans = vec3<f32>(1.0);
  let steps = 48u;
  var tPrev = 0.0;

  for (var i = 0u; i < steps; i++) {
    let fa = (f32(i) + 1.0) / f32(steps);
    let tn = tMax * fa * fa;
    let dt = tn - tPrev;
    let t = tPrev + dt * 0.3;
    tPrev = tn;

    let p = ro + rd * t;
    let pr = length(p);
    let alt = pr - RG;
    let m = evalMedium(alt, haze);
    let pmu = dot(p, sun) / pr;
    var sunT = sampleTrans(pr, pmu);
    if (belowHorizon(pr, pmu)) {
      sunT = vec3<f32>(0.0);
    }

    let msU = (pmu * 0.5 + 0.5 + 0.5 / MS_SIZE) * (MS_SIZE / (MS_SIZE + 1.0));
    let msV = (clamp(alt / (RT - RG), 0.0, 1.0) + 0.5 / MS_SIZE) * (MS_SIZE / (MS_SIZE + 1.0));
    let ms = textureSampleLevel(msTex, clampSampler, vec2<f32>(msU, msV), 0.0).rgb;

    let src = sunT * (m.rayS * pR + vec3<f32>(m.mieS * pM)) + ms * (m.rayS + vec3<f32>(m.mieS));
    let stepT = exp(-m.ext * dt);
    let extSafe = max(m.ext, vec3<f32>(1e-9));
    lum += trans * (src - src * stepT) / extSafe;
    trans *= stepT;
  }

  textureStore(skyViewOut, vec2<i32>(gid.xy), vec4<f32>(lum, 1.0));
}
