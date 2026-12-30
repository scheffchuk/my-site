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

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let p = vec2f(f32((vid << 1u) & 2u), f32(vid & 2u)) * 2.0 - 1.0;
  var out: VsOut;
  out.clipPos = vec4f(p, 0.9999, 1.0);
  out.ndc = p;
  return out;
}

fn studioBackdrop(origin: vec3f, rayDir: vec3f) -> vec3f {
  let focusPt = vec3f(0.0, -0.01, 0.05);
  let t = (dot(focusPt - origin, S.camFwd.xyz) + 1.5) / max(dot(rayDir, S.camFwd.xyz), 0.05);
  let q = origin + t * rayDir - focusPt;
  let r = (vec2f(dot(q, S.camRight.xyz), dot(q, S.camUp.xyz)) - vec2f(0.44, -0.144)) / vec2f(0.74, 0.50);
  let darkCol = vec3f(0.974, 1.0, 1.091) * (0.0164 + 0.0309 * exp(-dot(r, r)));
  let flashDim = 1.0 - 0.80 * S.flashPos.w;
  let lightBoost = mix(1.45, 1.0, S.camFwd.w);
  let baseCol = darkCol * lightBoost * flashDim;
  let coldTint = mix(vec3f(1.0), vec3f(0.92, 0.97, 1.12), S.envParams.z * 0.55);
  let heatTint = mix(vec3f(1.0), vec3f(1.08, 0.97, 0.90), S.envParams.w * 0.45);
  return baseCol * coldTint * heatTint;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let tanHalf = S.cameraPos.w;
  let aspect = S.camRight.w;
  let dir = normalize(
    S.camFwd.xyz + tanHalf * (in.ndc.x * aspect * S.camRight.xyz + in.ndc.y * S.camUp.xyz)
  );
  let col = studioBackdrop(S.cameraPos.xyz, dir);
  return vec4f(col, 0.0);
}
