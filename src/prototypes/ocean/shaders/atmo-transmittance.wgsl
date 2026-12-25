@group(0) @binding(0) var transOut: texture_storage_2d<rgba16float, write>;

const RG: f32 = 6360.0;
const RT: f32 = 6460.0;
const TRANS_W: f32 = 256.0;
const TRANS_H: f32 = 64.0;
const RAYLEIGH_SCAT: vec3<f32> = vec3<f32>(5.802e-3, 13.558e-3, 33.1e-3);
// Clear maritime air: half Earth-default Mie turbidity for deeper marine zenith above a warm horizon
const MIE_EXT: f32 = 2.20e-3;
const OZONE_ABS: vec3<f32> = vec3<f32>(0.650e-3, 1.881e-3, 0.085e-3);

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

fn extinctionAt(altKm: f32) -> vec3<f32> {
  let h = max(altKm, 0.0);
  let dR = exp(-h / 8.0);
  let dM = exp(-h / 1.2);
  let dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  return RAYLEIGH_SCAT * dR + vec3<f32>(MIE_EXT * dM) + OZONE_ABS * dO;
}

@compute @workgroup_size(8, 8, 1)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= 256u || gid.y >= 64u) {
    return;
  }

  let uv = (vec2<f32>(gid.xy) + 0.5) / vec2<f32>(TRANS_W, TRANS_H);
  let H = sqrt(RT * RT - RG * RG);
  let rho = H * uv.y;
  let r = sqrt(rho * rho + RG * RG);
  let dMin = RT - r;
  let dMax = rho + H;
  let d = dMin + uv.x * (dMax - dMin);
  var mu = 1.0;
  if (d > 0.0) {
    mu = clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  }

  let ro = vec3<f32>(0.0, r, 0.0);
  let rd = vec3<f32>(sqrt(max(0.0, 1.0 - mu * mu)), mu, 0.0);
  let tMax = raySphereDist(ro, rd, RT).y;

  var opticalDepth = vec3<f32>(0.0);
  let steps = 64u;
  let dt = tMax / f32(steps);
  for (var i = 0u; i < steps; i++) {
    let pos = ro + rd * ((f32(i) + 0.5) * dt);
    opticalDepth += extinctionAt(length(pos) - RG) * dt;
  }

  textureStore(transOut, vec2<i32>(gid.xy), vec4<f32>(exp(-opticalDepth), 1.0));
}
