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

@group(0) @binding(0) var<uniform> S: SceneUniforms;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) norm: vec3f,
  @location(2) kind: f32,
};

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) worldNorm: vec3f,
  @location(2) kind: f32,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
  let childScale = mix(1.0, 0.90, S.ageWeights.x);
  let pLocal = in.pos * childScale + vec3f(0.0, 0.004 * S.ageWeights.x, -0.003 * S.ageWeights.x);
  let wp = (S.headMatrix * vec4f(pLocal, 1.0)).xyz;
  let wn = normalize((S.headMatrix * vec4f(in.norm, 0.0)).xyz);
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.worldNorm = wn;
  out.kind = in.kind;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let N = normalize(in.worldNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let L = normalize(S.keyCenter.xyz - in.worldPos);
  let ndl = max(dot(N, L), 0.0);
  let isTooth = select(0.0, 1.0, in.kind > 0.5 && in.kind < 1.5);
  let baseAlbedo = mix(vec3f(0.055, 0.016, 0.015), vec3f(0.46, 0.42, 0.36), isTooth);
  let cavityShadow = 0.22;
  let col = baseAlbedo * (0.04 + ndl * cavityShadow * 0.65);
  let H = normalize(L + V);
  let wetSpec = pow(max(dot(N, H), 0.0), 48.0) * 0.08 * isTooth;
  return vec4f(col + vec3f(wetSpec), 1.0);
}
