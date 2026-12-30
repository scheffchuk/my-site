import { SceneUniforms, computeSignedCoC } from "./common.wgsl";

struct HairPrepared {
  p0Width0: vec4f,
  p2Width2: vec4f,
  colRootAlpha: vec4f,
  colTipCap: vec4f,
};

struct HairPassUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> HP: HairPassUniforms;
@group(0) @binding(2) var<storage, read> prepared: array<HairPrepared>;
@group(0) @binding(3) var<storage, read> strandIndices: array<u32>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) color: vec3f,
  @location(1) strandUv: vec2f,
  @location(2) props: vec4f,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) inst: u32,
) -> VsOut {
  let slot = strandIndices[inst];
  let st = prepared[slot];
  let isFringe = HP.params.x > 0.5;

  let isTip = (vid >> 1u) == 1u;
  let side = select(-1.0, 1.0, (vid & 1u) == 1u);

  let p0 = (S.headMatrix * vec4f(st.p0Width0.xyz, 1.0)).xyz;
  let p2Full = (S.headMatrix * vec4f(st.p2Width2.xyz, 1.0)).xyz;
  let tEnd = select(0.64, 1.0, isFringe);
  let pEnd = select(mix(p0, p2Full, 0.64), p2Full, isFringe);
  let wEnd = select(mix(st.p0Width0.w, st.p2Width2.w, 0.64), st.p2Width2.w, isFringe);

  let pCenter = select(p0, pEnd, isTip);
  let halfW = select(st.p0Width0.w, wEnd, isTip) * select(0.44, 1.0, isFringe);
  let tParam = select(0.0, tEnd, isTip);

  let tang = normalize(p2Full - p0 + vec3f(1e-7, 0.0, 0.0));
  let viewDir = normalize(S.cameraPos.xyz - pCenter);
  let sideVec = normalize(cross(tang, viewDir) + vec3f(1e-7, 0.0, 0.0));
  let wp = pCenter + sideVec * (side * halfW);

  let col = mix(st.colRootAlpha.rgb, st.colTipCap.rgb, tParam);
  let cocOrAlphaBase = select(
    computeSignedCoC(S, wp),
    st.colRootAlpha.w,
    isFringe,
  );

  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.color = col;
  out.strandUv = vec2f(side, tParam);
  out.props = vec4f(st.colTipCap.w, cocOrAlphaBase, 0.0, 0.0);
  return out;
}

@fragment
fn fs_core(in: VsOut) -> @location(0) vec4f {
  let t = in.strandUv.y;
  let rootShadow = mix(vec3f(0.38, 0.32, 0.28), vec3f(1.0), smoothstep(0.0, 0.72, t));
  var col = in.color * rootShadow;
  let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let cap = in.props.x;
  if (luma > cap) {
    let compressed = cap + (luma - cap) / (1.0 + (luma - cap) * (1.0 / 0.22));
    col *= compressed / max(luma, 1e-5);
  }
  return vec4f(max(col, vec3f(0.0)), in.props.y);
}

@fragment
fn fs_fringe(in: VsOut) -> @location(0) vec4f {
  let crossCoord = abs(in.strandUv.x);
  let t = in.strandUv.y;
  let edgeAlpha = 1.0 - smoothstep(0.18, 1.0, crossCoord);
  let tipAlpha = mix(0.95, 0.48, t * t);
  let alpha = edgeAlpha * tipAlpha * in.props.y;
  if (alpha < 0.03) {
    discard;
  }

  let rootShadow = mix(vec3f(0.38, 0.32, 0.28), vec3f(1.0), smoothstep(0.0, 0.72, t));
  var col = in.color * rootShadow;
  let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let cap = in.props.x;
  if (luma > cap) {
    let compressed = cap + (luma - cap) / (1.0 + (luma - cap) * (1.0 / 0.22));
    col *= compressed / max(luma, 1e-5);
  }
  return vec4f(max(col, vec3f(0.0)), clamp(alpha * 0.94, 0.0, 0.97));
}
