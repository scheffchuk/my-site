struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  env: vec4<f32>,
};

struct BoardUniforms {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  deskRgb: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> board: BoardUniforms;
@group(0) @binding(2) var<storage, read> layerStates: array<vec4<f32>>;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) partInfo: vec4<f32>,
  @location(4) surface: vec4<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) partInfo: vec4<f32>,
};

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let layerIdx = clamp(i32(round(input.partInfo.y)), 0, 8);
  var localP = input.position;
  localP.y += layerStates[layerIdx].x;

  let worldPos4 = board.model * vec4<f32>(localP, 1.0);
  let worldN = normalize((board.normalMat * vec4<f32>(input.normal, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = worldN;
  out.uv = input.uv;
  out.partInfo = input.partInfo;
  return out;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let layerIdx = clamp(i32(round(input.partInfo.y)), 0, 8);
  let kind = i32(round(input.partInfo.w));
  let isDark = camera.env.x;
  let layerHighlight = layerStates[layerIdx].y;
  if (layerHighlight < 0.05) {
    discard;
  }
  let explode = layerStates[layerIdx].z;

  let N = normalize(input.worldNormal);
  let V = normalize(camera.cameraPos.xyz - input.worldPos);
  let NdotV = max(abs(dot(N, V)), 0.001);
  let fresnel = 0.08 + 0.52 * pow(max(0.00001, 1.0 - NdotV), 3.2);

  let keyDir = normalize(vec3<f32>(-0.35, 0.78, 0.52));
  let H = normalize(V + keyDir);
  let spec = pow(max(dot(N, H), 0.00001), 64.0) * 0.38;

  var tint = vec3<f32>(0.84, 0.90, 0.94);
  var baseAlpha = 0.34;
  if (kind == 1) {
    tint = vec3<f32>(0.86, 0.93, 0.85);
    baseAlpha = 0.44;
  } else if (kind == 2) {
    tint = vec3<f32>(0.82, 0.89, 0.95);
    baseAlpha = 0.38;
  } else if (kind == 3) {
    let irid = 0.5 + 0.5 * sin(input.worldPos.x * 4.5 + input.worldPos.z * 5.0 + NdotV * 4.0);
    tint = mix(vec3<f32>(0.74, 0.88, 0.98), vec3<f32>(0.92, 0.82, 0.98), irid);
    baseAlpha = 0.24;
  }

  let cavityReveal = smoothstep(0.02, 0.28, explode);
  let cavityDim = mix(0.1, 1.0, cavityReveal);

  let rgbScatter = board.deskRgb.rgb * mix(0.06, 0.55, isDark);
  var col = (tint * mix(0.92, 0.58, isDark) + vec3<f32>(spec)) * cavityDim + rgbScatter;
  var alpha = clamp((baseAlpha + fresnel * 0.42 + spec * 0.32) * mix(0.18, 1.0, cavityReveal), 0.04, 0.78);

  if (layerHighlight > 1.05) {
    col = col * 1.24 + vec3<f32>(0.12, 0.22, 0.28);
    alpha = min(0.84, alpha + 0.14);
  } else if (layerHighlight < 0.95) {
    alpha *= max(0.28, layerHighlight);
  }

  return vec4<f32>(col * alpha, alpha);
}
