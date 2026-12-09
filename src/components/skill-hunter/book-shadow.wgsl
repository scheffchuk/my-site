struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
};

struct ShadowUniforms {
  model: mat4x4<f32>,
  // x: opacity, y: softness
  params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> shadow: ShadowUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) uv: vec2<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clipPos = camera.viewProj * shadow.model * vec4<f32>(input.position, 1.0);
  out.uv = input.uv;
  return out;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  // Centered radial distance in [0, 1] inside the quad so the shadow always fades to 0 before the edge
  let p = (input.uv - vec2<f32>(0.5)) * 2.0;
  let r = length(p);
  let core = exp(-r * r * 3.6);
  let edgeFade = 1.0 - smoothstep(0.62, 0.98, r);
  let alpha = clamp(core * edgeFade * shadow.params.x, 0.0, 1.0);
  let rgb = vec3<f32>(0.04, 0.025, 0.035);
  // Premultiplied alpha for WebGPU canvas alphaMode: "premultiplied"
  return vec4<f32>(rgb * alpha, alpha);
}
