struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  env: vec4<f32>,
};

struct ShadowUniforms {
  model: mat4x4<f32>,
  params: vec4<f32>,
  deskRgb: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> shadow: ShadowUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) partInfo: vec4<f32>,
  @location(4) surface: vec4<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) localXZ: vec2<f32>,
};

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let worldPos4 = shadow.model * vec4<f32>(input.position, 1.0);
  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.localXZ = input.position.xz;
  return out;
}

fn sdRoundedBox(p: vec2<f32>, halfSize: vec2<f32>, r: f32) -> f32 {
  let q = abs(p) - halfSize + vec2<f32>(r);
  return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let explode = shadow.params.x;
  let isDark = shadow.params.y;
  let halfSize = vec2<f32>(shadow.params.z, shadow.params.w);
  let pt = input.localXZ;

  let t = clamp(0.53 - 0.5 * pt.y / max(halfSize.y, 0.1), 0.0, 1.0);
  let spread = 1.0 + explode * 1.45;

  let a = 1.0 - smoothstep(-0.06 * spread, (0.045 + t * 0.055) * spread, sdRoundedBox(pt - vec2<f32>(0.015, 0.016), halfSize, 0.06));
  let b = 1.0 - smoothstep(-0.13 * spread, (0.14 + t * 0.08) * spread, sdRoundedBox(pt - vec2<f32>(0.036, 0.038), halfSize, 0.07));
  let c = 1.0 - smoothstep(-0.28 * spread, 0.34 * spread, sdRoundedBox(pt - vec2<f32>(0.085, 0.08), halfSize, 0.11));
  let d = 1.0 - smoothstep(-0.46 * spread, 0.65 * spread, sdRoundedBox(pt - vec2<f32>(0.12, 0.14), halfSize, 0.18));

  let shadowRaw = ((0.35 - 0.13 * t) * a + 0.18 * b + 0.12 * c + 0.065 * d) * (1.0 - explode * 0.38);
  let shadowAlpha = clamp(shadowRaw * mix(0.95, 1.35, isDark), 0.0, 0.68);

  let dEdge = max(0.0, sdRoundedBox(pt, halfSize, 0.06));
  let glowHalo = exp(-dEdge * 3.8) * (1.0 - smoothstep(0.45, 0.95, dEdge));
  let rgbMag = length(shadow.deskRgb.rgb);
  let glowAlpha = clamp(glowHalo * rgbMag * mix(0.06, 0.26, isDark) * (1.0 - explode * 0.25), 0.0, 0.34);

  let shadowCol = mix(vec3<f32>(0.09, 0.10, 0.125), vec3<f32>(0.01, 0.012, 0.02), isDark);
  let glowCol = shadow.deskRgb.rgb;

  let outRgb = shadowCol * shadowAlpha + glowCol * glowAlpha;
  let outAlpha = clamp(shadowAlpha + glowAlpha * 0.55, 0.0, 0.72);
  return vec4<f32>(outRgb, outAlpha);
}
