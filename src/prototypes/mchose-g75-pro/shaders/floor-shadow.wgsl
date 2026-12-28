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
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let worldPos4 = shadow.model * vec4<f32>(input.position, 1.0);
  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.uv = input.uv;
  return out;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let p = (input.uv - vec2<f32>(0.5)) * 2.0;
  let explode = shadow.params.x;
  let isDark = shadow.params.y;

  let q = max(abs(p) - vec2<f32>(0.42, 0.34), vec2<f32>(0.0));
  let dist = length(q * vec2<f32>(1.15, 1.45));

  let core = exp(-dist * dist * (7.5 - explode * 3.8));
  let spread = exp(-dist * dist * 2.1) * 0.36;
  let shadowStrength = mix(0.24, 0.46, isDark) * (1.0 - explode * 0.42);
  let shadowAlpha = clamp((core * 0.78 + spread) * shadowStrength, 0.0, 0.56);

  let glowHalo = exp(-dist * dist * 3.2) * (1.0 - core * 0.45);
  let rgbMag = length(shadow.deskRgb.rgb);
  let glowAlpha = clamp(glowHalo * rgbMag * mix(0.06, 0.24, isDark) * (1.0 - explode * 0.3), 0.0, 0.32);

  let shadowCol = mix(vec3<f32>(0.09, 0.10, 0.12), vec3<f32>(0.01, 0.01, 0.02), isDark);
  let glowCol = shadow.deskRgb.rgb;

  let outRgb = shadowCol * shadowAlpha + glowCol * glowAlpha;
  let outAlpha = clamp(shadowAlpha + glowAlpha * 0.65, 0.0, 0.65);
  return vec4<f32>(outRgb, outAlpha);
}
