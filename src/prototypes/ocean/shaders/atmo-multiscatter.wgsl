@group(0) @binding(0) var transTex: texture_2d<f32>;
@group(0) @binding(1) var clampSampler: sampler;
@group(0) @binding(2) var msOut: texture_storage_2d<rgba16float, write>;

const PI: f32 = 3.14159265359;
const RG: f32 = 6360.0;
const RT: f32 = 6460.0;
const MS_SIZE: f32 = 32.0;
const RAYLEIGH_SCAT: vec3<f32> = vec3<f32>(5.802e-3, 13.558e-3, 33.1e-3);
// Clear maritime air matching transmittance & skyview LUTs
const MIE_SCAT: f32 = 1.998e-3;
const MIE_EXT: f32 = 2.20e-3;
const OZONE_ABS: vec3<f32> = vec3<f32>(0.650e-3, 1.881e-3, 0.085e-3);

struct MediumSample {
  ext: vec3<f32>,
  rayS: vec3<f32>,
  mieS: f32,
};

fn evalMedium(altKm: f32) -> MediumSample {
  let h = max(altKm, 0.0);
  let dR = exp(-h / 8.0);
  let dM = exp(-h / 1.2);
  let dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  var m: MediumSample;
  m.rayS = RAYLEIGH_SCAT * dR;
  m.mieS = MIE_SCAT * dM;
  m.ext = m.rayS + vec3<f32>(MIE_EXT * dM) + OZONE_ABS * dO;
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

@compute @workgroup_size(8, 8, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 32u || gid.y >= 32u) {
    return;
  }

  let rawUv = (vec2<f32>(gid.xy) + 0.5) / MS_SIZE;
  let uv = (rawUv - 0.5 / MS_SIZE) * (MS_SIZE / (MS_SIZE - 1.0));
  let cosSun = uv.x * 2.0 - 1.0;
  let alt = max(uv.y * (RT - RG), 0.01);
  let r = RG + alt;
  let ro = vec3<f32>(0.0, r, 0.0);
  let sun = vec3<f32>(sqrt(max(0.0, 1.0 - cosSun * cosSun)), cosSun, 0.0);

  var lSum = vec3<f32>(0.0);
  var fSum = vec3<f32>(0.0);
  let sq = 8u;
  let steps = 20u;

  for (var a = 0u; a < sq; a++) {
    for (var b = 0u; b < sq; b++) {
      let theta = acos(1.0 - 2.0 * (f32(b) + 0.5) / f32(sq));
      let phi = 2.0 * PI * (f32(a) + 0.5) / f32(sq);
      let rd = vec3<f32>(sin(theta) * cos(phi), cos(theta), sin(theta) * sin(phi));

      let tTop = raySphereDist(ro, rd, RT);
      let tGround = raySphereDist(ro, rd, RG);
      let hitGround = tGround.x > 0.0;
      let tMax = select(tTop.y, tGround.x, hitGround);
      let dt = tMax / f32(steps);

      var trans = vec3<f32>(1.0);
      var lum = vec3<f32>(0.0);
      var fms = vec3<f32>(0.0);

      for (var s = 0u; s < steps; s++) {
        let p = ro + rd * ((f32(s) + 0.5) * dt);
        let pr = length(p);
        let m = evalMedium(pr - RG);
        let scat = m.rayS + vec3<f32>(m.mieS);
        let stepT = exp(-m.ext * dt);
        let smu = dot(p, sun) / pr;
        var sunT = sampleTrans(pr, smu);
        if (belowHorizon(pr, smu)) {
          sunT = vec3<f32>(0.0);
        }
        let extSafe = max(m.ext, vec3<f32>(1e-9));
        let src = scat * sunT / (4.0 * PI);
        lum += trans * (src - src * stepT) / extSafe;
        fms += trans * (scat - scat * stepT) / extSafe;
        trans *= stepT;
      }

      if (hitGround) {
        let pg = ro + rd * tMax;
        let ng = normalize(pg);
        let smu = dot(ng, sun);
        lum += trans * sampleTrans(RG, smu) * max(smu, 0.0) * (0.06 / PI);
      }

      lSum += lum;
      fSum += fms;
    }
  }

  let invN = 1.0 / f32(sq * sq);
  let l2 = lSum * invN;
  let fmsAvg = fSum * invN;
  textureStore(msOut, vec2<i32>(gid.xy), vec4<f32>(l2 / (1.0 - fmsAvg), 1.0));
}
