struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
};

struct ObjectUniforms {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  // x: bumpScale, y: clothSheen, z: metallic, w: envIntensity
  params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> object: ObjectUniforms;
@group(0) @binding(2) var albedoTex: texture_2d<f32>;
@group(0) @binding(3) var bumpTex: texture_2d<f32>;
@group(0) @binding(4) var roughTex: texture_2d<f32>;
@group(0) @binding(5) var texSampler: sampler;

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
  @location(2) worldTangent: vec4<f32>,
  @location(3) uv: vec2<f32>,
};

const PI: f32 = 3.14159265359;

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let worldPos4 = object.model * vec4<f32>(input.position, 1.0);
  let worldN = normalize((object.normalMat * vec4<f32>(input.normal, 0.0)).xyz);
  let worldT = normalize((object.normalMat * vec4<f32>(input.tangent.xyz, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = worldN;
  out.worldTangent = vec4<f32>(worldT, input.tangent.w);
  out.uv = input.uv;
  return out;
}

fn distributionGGX(NdotH: f32, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

fn geometrySchlickGGX(NdotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

fn geometrySmith(NdotV: f32, NdotL: f32, roughness: f32) -> f32 {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

fn fresnelSchlick(cosTheta: f32, f0: vec3<f32>) -> vec3<f32> {
  return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn evalLight(
  N: vec3<f32>,
  V: vec3<f32>,
  L: vec3<f32>,
  radiance: vec3<f32>,
  albedo: vec3<f32>,
  roughness: f32,
  metallic: f32,
  f0: vec3<f32>,
  sheenStrength: f32
) -> vec3<f32> {
  let NdotL = max(dot(N, L), 0.0);
  if (NdotL <= 0.0) {
    return vec3<f32>(0.0);
  }
  let NdotV = max(dot(N, V), 0.001);
  let H = normalize(V + L);
  let NdotH = max(dot(N, H), 0.0);
  let HdotV = max(dot(H, V), 0.0);

  let D = distributionGGX(NdotH, roughness);
  let G = geometrySmith(NdotV, NdotL, roughness);
  let F = fresnelSchlick(HdotV, f0);

  let specular = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
  let kD = (vec3<f32>(1.0) - F) * (1.0 - metallic);
  let diffuse = kD * albedo / PI;

  // Subtle microfiber cloth sheen (grazing velvet lift on matte bookcloth)
  let sheenMask = sheenStrength * smoothstep(0.45, 0.85, roughness);
  let sheen = sheenMask * pow(1.0 - NdotH, 3.0) * 0.14 * mix(vec3<f32>(1.0), albedo + vec3<f32>(0.22), 0.55);

  return (diffuse + specular + sheen) * radiance * NdotL;
}

// Analytical studio softbox environment reflection so satin ink & curved spine gleam smoothly
fn evalStudioEnv(R: vec3<f32>, roughness: f32) -> vec3<f32> {
  let sharp = mix(28.0, 3.0, roughness * roughness);

  let keyDir = normalize(vec3<f32>(-0.55, 0.52, 0.65));
  let fillDir = normalize(vec3<f32>(0.76, 0.28, 0.58));
  let rimDir = normalize(vec3<f32>(0.34, 0.48, -0.81));

  let keyBox = pow(max(dot(R, keyDir), 0.0), sharp) * vec3<f32>(1.25, 1.2, 1.14);
  let fillBox = pow(max(dot(R, fillDir), 0.0), sharp * 0.8) * vec3<f32>(0.68, 0.76, 0.88);
  let rimBox = pow(max(dot(R, rimDir), 0.0), sharp * 0.9) * vec3<f32>(0.95, 0.9, 0.86);

  let hemi = mix(vec3<f32>(0.11, 0.095, 0.10), vec3<f32>(0.24, 0.22, 0.24), R.y * 0.5 + 0.5);
  return hemi + (keyBox + fillBox + rimBox) * mix(1.0, 0.28, roughness);
}

fn acesFilmic(x: vec3<f32>) -> vec3<f32> {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn linearToSrgb(c: vec3<f32>) -> vec3<f32> {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3<f32>(0.0031308));
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let albedo = textureSample(albedoTex, texSampler, input.uv).rgb;
  let roughSample = textureSample(roughTex, texSampler, input.uv).r;
  let roughness = clamp(roughSample, 0.18, 0.96);

  // Tangent-space normal perturbation from buckram cloth + French-joint groove + raised ink bump map
  var N = normalize(input.worldNormal);
  let bumpScale = object.params.x;
  if (bumpScale > 0.0001) {
    let dims = vec2<f32>(textureDimensions(bumpTex));
    let texel = vec2<f32>(1.0) / max(dims, vec2<f32>(1.0));
    let hC = textureSample(bumpTex, texSampler, input.uv).r;
    let hU = textureSample(bumpTex, texSampler, input.uv + vec2<f32>(texel.x, 0.0)).r;
    let hV = textureSample(bumpTex, texSampler, input.uv + vec2<f32>(0.0, texel.y)).r;

    let T = normalize(input.worldTangent.xyz - N * dot(input.worldTangent.xyz, N));
    let B = cross(N, T) * input.worldTangent.w;

    let dHdu = (hU - hC) * bumpScale;
    let dHdv = (hV - hC) * bumpScale;
    N = normalize(N - T * dHdu - B * dHdv);
  }

  let V = normalize(camera.cameraPos.xyz - input.worldPos);
  let NdotV = max(dot(N, V), 0.001);
  let metallic = object.params.z;
  let sheenStrength = object.params.y;
  let envIntensity = object.params.w;

  let f0 = mix(vec3<f32>(0.04), albedo, metallic);

  // 4-point gallery softbox rig (matches Three.js studio lighting + dark-mode rim separation)
  var color = vec3<f32>(0.0);
  color += evalLight(N, V, normalize(vec3<f32>(-2.8, 3.8, 4.6)), vec3<f32>(1.78, 1.74, 1.66), albedo, roughness, metallic, f0, sheenStrength);
  color += evalLight(N, V, normalize(vec3<f32>(4.2, 1.6, 3.0)), vec3<f32>(0.84, 0.90, 1.02), albedo, roughness, metallic, f0, sheenStrength);
  color += evalLight(N, V, normalize(vec3<f32>(2.4, 3.2, -4.2)), vec3<f32>(1.42, 1.34, 1.30), albedo, roughness, metallic, f0, sheenStrength);
  color += evalLight(N, V, normalize(vec3<f32>(-3.6, 1.4, -3.2)), vec3<f32>(0.76, 0.80, 0.88), albedo, roughness, metallic, f0, sheenStrength);

  // Soft hemisphere ambient + analytical studio reflection
  let hemiColor = mix(vec3<f32>(0.24, 0.21, 0.22), vec3<f32>(0.42, 0.40, 0.41), N.y * 0.5 + 0.5);
  let Fenv = fresnelSchlick(NdotV, f0);
  let kDenv = (vec3<f32>(1.0) - Fenv) * (1.0 - metallic);
  let R = reflect(-V, N);
  let envSpec = evalStudioEnv(R, roughness) * Fenv * (1.0 - roughness * 0.55) * envIntensity;

  // Grazing cloth rim so matte black edges stay cleanly readable on dark backgrounds
  let clothRim = sheenStrength * pow(1.0 - NdotV, 4.2) * 0.14 * vec3<f32>(0.92, 0.88, 0.90);

  color += kDenv * albedo * hemiColor + envSpec + clothRim;

  // Exposure + ACES Filmic tone mapping + sRGB encode
  let mapped = acesFilmic(color * 1.04);
  let srgb = linearToSrgb(mapped);
  return vec4<f32>(srgb, 1.0);
}
