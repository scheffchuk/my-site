struct SceneUniforms {
  viewProj: mat4x4f,
  lightViewProj: mat4x4f,
  headMatrix: mat4x4f,
  cameraPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  ageWeights: vec4f,
  keyCenter: vec4f,
  keyHalfU: vec4f,
  keyHalfV: vec4f,
  keyRad: vec4f,
  fillCenter: vec4f,
  fillHalfU: vec4f,
  fillHalfV: vec4f,
  fillRad: vec4f,
  rimCenter: vec4f,
  rimHalfU: vec4f,
  rimHalfV: vec4f,
  rimRad: vec4f,
  flashPos: vec4f,
  flashDir: vec4f,
  dryerPos: vec4f,
  dryerDir: vec4f,
  skinParams: vec4f,
  envParams: vec4f,
  renderParams: vec4f,
  shirtScale: vec4f,
  shirtOffset: vec4f,
};

struct Particle {
  posSize: vec4f,
  info: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) uv: vec2f,
  @location(1) kind: f32,
  @location(2) fade: f32,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32, @builtin(instance_index) inst: u32) -> VsOut {
  let quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0)
  )[vid];
  let p = particles[inst];
  let size = p.posSize.w;
  let wp = p.posSize.xyz + (S.camRight.xyz * quad.x + S.camUp.xyz * quad.y) * size;
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.uv = quad;
  out.kind = p.info.x;
  out.fade = p.info.y;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let r = length(in.uv);
  if (r > 1.0 || in.fade < 0.005) {
    discard;
  }

  let flashDim = 1.0 - 0.55 * S.flashPos.w;
  if (in.kind < 0.5) {
    let sphereMask = smoothstep(0.92, 0.25, r);
    let spec = pow(clamp(1.0 - length(in.uv - vec2f(-0.28, 0.32)), 0.0, 1.0), 6.0);
    let rim = smoothstep(0.35, 0.85, r) * sphereMask;
    let col = (vec3f(0.38, 0.43, 0.48) * rim * 0.55 + vec3f(1.5, 1.52, 1.58) * spec) * flashDim;
    return vec4f(col, (0.28 * sphereMask + 0.65 * spec) * in.fade);
  }
  if (in.kind < 1.5) {
    let flake = smoothstep(1.0, 0.15, r);
    return vec4f(vec3f(0.88, 0.92, 0.98) * flashDim, flake * in.fade * 0.85);
  }
  let edge0 = max(1.0 - r * r, 0.0);
  let puff = edge0 * edge0 * exp(-r * r * 2.2);
  return vec4f(vec3f(0.36, 0.40, 0.45) * flashDim, puff * in.fade * 0.14);
}
