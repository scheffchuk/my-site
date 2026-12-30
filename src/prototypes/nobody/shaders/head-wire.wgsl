import {
  HeadLiveVert,
  SceneUniforms,
  computeSignedCoC,
} from "./common.wgsl";

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> headIndices: array<u32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var skinAlbedoTex: texture_2d_array<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) uv: vec2f,
  @location(2) bary: vec3f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let v = liveVerts[headIndices[vid]];
  let corner = vid % 3u;
  let bary = select(
    select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), corner == 1u),
    vec3f(1.0, 0.0, 0.0),
    corner == 0u,
  );
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(v.posStrain.xyz, 1.0);
  out.worldPos = v.posStrain.xyz;
  out.uv = v.uvMeta.xy;
  out.bary = bary;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let w = S.ageWeights;
  var albedo = vec3f(0.0);
  if (w.x > 0.001) {
    albedo += w.x * textureSampleLevel(skinAlbedoTex, linSamp, in.uv, 0, 0.0).rgb;
  }
  if (w.y > 0.001) {
    albedo += w.y * textureSampleLevel(skinAlbedoTex, linSamp, in.uv, 1, 0.0).rgb;
  }
  if (w.z > 0.001) {
    albedo += w.z * textureSampleLevel(skinAlbedoTex, linSamp, in.uv, 2, 0.0).rgb;
  }
  if (w.w > 0.001) {
    albedo += w.w * textureSampleLevel(skinAlbedoTex, linSamp, in.uv, 3, 0.0).rgb;
  }
  albedo *= 0.86;
  let minB = min(in.bary.x, min(in.bary.y, in.bary.z));
  let fw = max(fwidth(minB), 1e-4);
  let edge = 1.0 - smoothstep(0.0, fw * 1.25, minB);
  let wireCol = mix(albedo * 0.16, vec3f(0.72, 0.78, 0.84), edge * 0.88);
  return vec4f(wireCol, computeSignedCoC(S, in.worldPos));
}
