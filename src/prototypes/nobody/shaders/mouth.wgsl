import { SceneUniforms, computeSignedCoC } from "./common.wgsl";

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
  let w = S.ageWeights;
  let mouthPivot = vec3f(0.0, -0.055, 0.058);
  let ageScale = mix(1.0, 0.78, w.x) * mix(1.0, 0.94, w.y);
  let ageShift = vec3f(0.0, 0.006 * w.x, -0.012 * w.x - 0.003 * w.y);
  let localP = mouthPivot + (in.pos - mouthPivot) * ageScale + ageShift;
  let wp = (S.headMatrix * vec4f(localP, 1.0)).xyz;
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
  let H = normalize(L + V);
  let ndl = max(dot(N, L), 0.0);

  let k = u32(in.kind + 0.5);
  var albedo = vec3f(0.45, 0.41, 0.36);
  if (k == 1u) {
    albedo = vec3f(0.26, 0.09, 0.09);
  } else if (k >= 2u) {
    albedo = vec3f(0.22, 0.075, 0.075);
  }

  let cavity = 0.085 * smoothstep(0.055, 0.098, in.worldPos.z);
  let spec = pow(max(dot(N, H), 0.0), select(48.0, 96.0, k == 0u)) * 0.14 * cavity;
  let col = albedo * (0.045 + 0.28 * ndl) * cavity + vec3f(spec);
  return vec4f(col, computeSignedCoC(S, in.worldPos));
}
