import { HeadLiveVert } from "./common.wgsl";

struct HeadBaseVert {
  pos58U: vec4f,
  norm58V: vec4f,
  d8Reg: vec4f,
  d24Trans: vec4f,
  d90Jaw: vec4f,
  dBlinkSoft: vec4f,
  nd8: vec4f,
  nd24: vec4f,
  nd90: vec4f,
  tanU: vec4f,
};

struct DeformUniforms {
  headMatrix: mat4x4f,
  ageWeights: vec4f,
  pullAnchor: vec4f,
  pullDelta: vec4f,
  animParams: vec4f,
  counts: vec4f,
};

@group(0) @binding(0) var<uniform> u: DeformUniforms;
@group(0) @binding(1) var<storage, read> baseVerts: array<HeadBaseVert>;
@group(0) @binding(2) var<storage, read_write> liveVerts: array<HeadLiveVert>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  let count = u32(u.counts.x);
  if (idx >= count) {
    return;
  }

  let v = baseVerts[idx];
  let w8 = u.ageWeights.x;
  let w24 = u.ageWeights.y;
  let w90 = u.ageWeights.w;
  let blink = clamp(u.animParams.x + u.counts.y * 0.24, 0.0, 1.0);
  let breathe = u.animParams.y;
  let shiverPhase = u.animParams.z;
  let coldFactor = u.animParams.w;

  var p = v.pos58U.xyz + w8 * v.d8Reg.xyz + w24 * v.d24Trans.xyz + w90 * v.d90Jaw.xyz;
  p += blink * v.dBlinkSoft.xyz;

  var n = normalize(
    v.norm58V.xyz + w8 * v.nd8.xyz + w24 * v.nd24.xyz + w90 * v.nd90.xyz,
  );

  let shoulderFactor = smoothstep(-0.10, -0.20, p.y);
  p.y += breathe * 0.0022 * shoulderFactor;
  p.z += breathe * 0.0018 * shoulderFactor;
  let underShirt = smoothstep(-0.155, -0.195, p.y);
  p -= n * (0.0032 * underShirt);

  if (coldFactor > 0.05) {
    let jawShiver = v.d90Jaw.w * coldFactor;
    p.y += sin(shiverPhase) * 0.00055 * jawShiver;
  }

  let softness = v.dBlinkSoft.w;
  var pullStrain = 0.0;
  var pullFlush = 0.0;

  let localP = p;
  let worldBeforePull = (u.headMatrix * vec4f(p, 1.0)).xyz;
  var worldPos = worldBeforePull;
  var worldNorm = normalize((u.headMatrix * vec4f(n, 0.0)).xyz);
  var worldTan = normalize((u.headMatrix * vec4f(v.tanU.xyz, 0.0)).xyz);

  if (u.pullAnchor.w > 0.5 || u.pullDelta.w > 0.001) {
    let diff = worldPos - u.pullAnchor.xyz;
    let dist2 = dot(diff, diff);
    let sigma = 0.038;
    let falloff = exp(-dist2 / (2.0 * sigma * sigma)) * (0.2 + 0.8 * softness);

    if (u.pullAnchor.w > 0.5) {
      let disp = u.pullDelta.xyz * falloff;
      worldPos += disp;
      let dispMag = length(u.pullDelta.xyz);
      pullStrain = clamp(dispMag * 46.0 * falloff, 0.0, 1.0);
      let gradWeight = -falloff / (sigma * sigma);
      let tangentTilt = diff * (dot(disp, worldNorm) * gradWeight * 0.14);
      worldNorm = normalize(worldNorm - tangentTilt);
      worldTan = normalize(worldTan - worldNorm * dot(worldNorm, worldTan));
    }
    pullFlush = clamp(u.pullDelta.w * falloff * 1.4, 0.0, 1.0);
  }

  liveVerts[idx] = HeadLiveVert(
    vec4f(worldPos, pullStrain),
    vec4f(worldNorm, pullFlush),
    vec4f(v.pos58U.w, v.norm58V.w, v.d24Trans.w, softness),
    vec4f(localP, v.d8Reg.w),
    vec4f(worldTan, v.tanU.w),
  );
}
