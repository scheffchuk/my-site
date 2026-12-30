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

  let w8 = u.ageWeights.x;
  let w24 = u.ageWeights.y;
  let w90 = u.ageWeights.w;
  let blink = clamp(u.animParams.x + u.counts.y * 0.24, 0.0, 1.0);
  let breathe = u.animParams.y;
  let shiverPhase = u.animParams.z;
  let coldFactor = u.animParams.w;

  let pos58U = baseVerts[idx].pos58U;
  let norm58V = baseVerts[idx].norm58V;
  var p = pos58U.xyz;
  var n = norm58V.xyz;

  if (w8 > 0.0005) {
    p += w8 * baseVerts[idx].d8Reg.xyz;
    n += w8 * baseVerts[idx].nd8.xyz;
  }
  if (w24 > 0.0005) {
    p += w24 * baseVerts[idx].d24Trans.xyz;
    n += w24 * baseVerts[idx].nd24.xyz;
  }
  if (w90 > 0.0005) {
    p += w90 * baseVerts[idx].d90Jaw.xyz;
    n += w90 * baseVerts[idx].nd90.xyz;
  }
  if (blink > 0.0005) {
    p += blink * baseVerts[idx].dBlinkSoft.xyz;
  }
  n = normalize(n);

  let shoulderFactor = smoothstep(-0.10, -0.20, p.y);
  p.y += breathe * 0.0022 * shoulderFactor;
  p.z += breathe * 0.0018 * shoulderFactor;
  let underShirt = smoothstep(-0.155, -0.195, p.y);
  p -= n * (0.0032 * underShirt);

  if (coldFactor > 0.05) {
    let jawShiver = baseVerts[idx].d90Jaw.w * coldFactor;
    p.y += sin(shiverPhase) * 0.00055 * jawShiver;
  }

  let tanU = baseVerts[idx].tanU;
  let transMeta = baseVerts[idx].d24Trans.w;
  let regMeta = baseVerts[idx].d8Reg.w;
  var softness = 0.0;
  var pullStrain = 0.0;
  var pullFlush = 0.0;

  let localP = p;
  var worldPos = (u.headMatrix * vec4f(p, 1.0)).xyz;
  var worldNorm = normalize((u.headMatrix * vec4f(n, 0.0)).xyz);
  var worldTan = normalize((u.headMatrix * vec4f(tanU.xyz, 0.0)).xyz);

  if (u.pullAnchor.w > 0.5 || u.pullDelta.w > 0.001) {
    softness = baseVerts[idx].dBlinkSoft.w;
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
    vec4f(pos58U.w, norm58V.w, transMeta, softness),
    vec4f(localP, regMeta),
    vec4f(worldTan, tanU.w),
  );
}
