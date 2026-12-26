struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  env: vec4<f32>,
};

struct ShadowUniforms {
  model: mat4x4<f32>,
  // x: yawCos, y: lift, z: isDark, w: unused
  params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> shadow: ShadowUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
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
  let lift = shadow.params.y;
  let isDark = shadow.params.z;

  // Soft elliptical studio contact shadow directly under the hardware base
  let rx = 0.54 + lift * 0.4;
  let ry = 0.24 + lift * 0.25;
  let d = length(vec2<f32>(p.x / rx, p.y / ry));

  let core = exp(-d * d * 2.6);
  let spread = exp(-d * d * 0.85) * 0.35;
  let strength = mix(0.24, 0.42, isDark) * (1.0 - lift * 0.8);
  let alpha = clamp((core * 0.72 + spread) * strength, 0.0, 0.55);

  // Subtle warm-charcoal shadow color, premultiplied
  let col = mix(vec3<f32>(0.09, 0.075, 0.05), vec3<f32>(0.01, 0.01, 0.015), isDark);
  return vec4<f32>(col * alpha, alpha);
}
