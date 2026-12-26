struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  env: vec4<f32>,
};

struct ObjectUniforms {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> object: ObjectUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv: vec2<f32>,
};

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let worldPos4 = object.model * vec4<f32>(input.position, 1.0);
  let worldN = normalize((object.normalMat * vec4<f32>(input.normal, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = worldN;
  out.uv = input.uv;
  return out;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let N = normalize(input.worldNormal);
  let V = normalize(camera.cameraPos.xyz - input.worldPos);
  let NdotV = max(dot(N, V), 0.001);

  // Schlick Fresnel for clear acrylic glass (IOR ~1.49 -> F0 = 0.04)
  let fresnel = 0.035 + 0.34 * pow(1.0 - NdotV, 4.2);

  // View-shifted diagonal studio reflection stripes matching the 118deg acrylic glint
  let R = reflect(-V, N);
  let diag = input.uv.x * 0.88 + input.uv.y * 0.47 + R.x * 0.14 - R.y * 0.08;
  let band1 = smoothstep(0.495, 0.505, diag) * (1.0 - smoothstep(0.615, 0.625, diag));
  let band2 = smoothstep(0.655, 0.665, diag) * (1.0 - smoothstep(0.692, 0.702, diag));

  // Soft upper studio softbox specular sheen
  let keyDir = normalize(vec3<f32>(-0.42, 0.62, 0.66));
  let H = normalize(V + keyDir);
  let spec = pow(max(dot(N, H), 0.0), 96.0) * 0.24;

  let glintScale = max(camera.env.z, 0.0);
  let glint = (band1 * 0.135 + band2 * 0.08 + spec) * glintScale;
  let alpha = clamp(fresnel * 0.52 * min(glintScale, 1.2) + glint, 0.0, 0.42);

  let tint = vec3<f32>(0.98, 0.99, 1.0);
  // Premultiplied alpha output for canvas alphaMode: "premultiplied"
  return vec4<f32>(tint * alpha, alpha);
}
