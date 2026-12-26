struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  // x: isDark (0..1), y: exposure, z: glassGlint, w: unused
  env: vec4<f32>,
};

struct ObjectUniforms {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  // x: roughness, y: metallic, z: grainStrength, w: clearcoat
  material: vec4<f32>,
  // x: envIntensity, y: hoverLift, z: isLcd (0/1), w: bumpScale
  extra: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> object: ObjectUniforms;
@group(0) @binding(2) var albedoTex: texture_2d<f32>;
@group(0) @binding(3) var bumpTex: texture_2d<f32>;
@group(0) @binding(4) var texSampler: sampler;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) localPos: vec3<f32>,
  @location(2) worldNormal: vec3<f32>,
  @location(3) worldTangent: vec4<f32>,
  @location(4) uv: vec2<f32>,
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
  out.localPos = input.position;
  out.worldNormal = worldN;
  out.worldTangent = vec4<f32>(worldT, input.tangent.w);
  out.uv = input.uv;
  return out;
}

fn hash3(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn valueNoise3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  // Quintic Hermite interpolation avoids C1 grid creases under specular highlights
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  let n000 = hash3(i + vec3<f32>(0.0, 0.0, 0.0));
  let n100 = hash3(i + vec3<f32>(1.0, 0.0, 0.0));
  let n010 = hash3(i + vec3<f32>(0.0, 1.0, 0.0));
  let n110 = hash3(i + vec3<f32>(1.0, 1.0, 0.0));
  let n001 = hash3(i + vec3<f32>(0.0, 0.0, 1.0));
  let n101 = hash3(i + vec3<f32>(1.0, 0.0, 1.0));
  let n011 = hash3(i + vec3<f32>(0.0, 1.0, 1.0));
  let n111 = hash3(i + vec3<f32>(1.0, 1.0, 1.0));

  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  let nxy0 = mix(nx00, nx10, u.y);
  let nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

// Rotated two-octave fine VDI-27 molded ABS bead-blast texture (eliminates axis-aligned grid artifacts)
fn absBeadNoise(p: vec3<f32>) -> f32 {
  let r1 = vec3<f32>(
    p.x * 0.80 - p.y * 0.60,
    p.x * 0.48 + p.y * 0.64 - p.z * 0.60,
    p.x * 0.36 + p.y * 0.48 + p.z * 0.80
  );
  let r2 = vec3<f32>(
    r1.x * 0.64 + r1.z * 0.77,
    r1.y * 0.92 - r1.z * 0.38,
    -r1.x * 0.77 + r1.y * 0.38 + r1.z * 0.51
  );
  return valueNoise3(r1 * 215.0) * 0.62 + valueNoise3(r2 * 430.0) * 0.38;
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
  clearcoat: f32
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

  var coat = vec3<f32>(0.0);
  if (clearcoat > 0.001) {
    let Dc = distributionGGX(NdotH, 0.16);
    let Fc = fresnelSchlick(HdotV, vec3<f32>(0.04));
    coat = vec3<f32>(Dc * 0.22) * Fc * clearcoat;
  }

  return (diffuse + specular + coat) * radiance * NdotL;
}

fn evalStudioEnv(R: vec3<f32>, roughness: f32, isDark: f32) -> vec3<f32> {
  let sharp = mix(42.0, 3.5, roughness * roughness);
  let keyDir = normalize(vec3<f32>(-0.48, 0.58, 0.65));
  let fillDir = normalize(vec3<f32>(0.76, 0.25, 0.59));
  let rimDir = normalize(vec3<f32>(0.32, 0.52, -0.79));

  let keyBox = pow(max(dot(R, keyDir), 0.0), sharp) * vec3<f32>(1.35, 1.31, 1.24);
  let fillBox = pow(max(dot(R, fillDir), 0.0), sharp * 0.75) * vec3<f32>(0.72, 0.79, 0.90);
  let rimBox = pow(max(dot(R, rimDir), 0.0), sharp * 0.85) * vec3<f32>(1.02, 0.98, 0.92);

  let darkHemi = mix(vec3<f32>(0.11, 0.11, 0.12), vec3<f32>(0.28, 0.28, 0.30), R.y * 0.5 + 0.5);
  let lightHemi = mix(vec3<f32>(0.24, 0.23, 0.22), vec3<f32>(0.52, 0.51, 0.49), R.y * 0.5 + 0.5);
  let hemi = mix(lightHemi, darkHemi, isDark);

  return hemi + (keyBox + fillBox + rimBox) * mix(1.0, 0.26, roughness);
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
  var albedo = textureSample(albedoTex, texSampler, input.uv).rgb;
  let hoverLift = object.extra.y;
  if (hoverLift > 0.001) {
    albedo = mix(albedo, albedo * 1.28 + vec3<f32>(0.015), hoverLift);
  }

  var roughness = clamp(object.material.x, 0.08, 0.96);
  let metallic = object.material.y;
  let grainStrength = object.material.z;
  let clearcoat = object.material.w;
  let envIntensity = object.extra.x;
  let isLcd = object.extra.z;
  let bumpScale = object.extra.w;
  let isDark = camera.env.x;

  var N = normalize(input.worldNormal);

  // Tangent-space normal relief from per-surface height/bump texture (debossed text, brushed plate, screw slots)
  if (bumpScale > 0.0001) {
    let dims = vec2<f32>(textureDimensions(bumpTex));
    let texel = vec2<f32>(1.0) / max(dims, vec2<f32>(1.0));
    let hC = textureSample(bumpTex, texSampler, input.uv).r;
    let hU = textureSample(bumpTex, texSampler, input.uv + vec2<f32>(texel.x, 0.0)).r;
    let hV = textureSample(bumpTex, texSampler, input.uv + vec2<f32>(0.0, texel.y)).r;

    let T = normalize(input.worldTangent.xyz - N * dot(input.worldTangent.xyz, N));
    let B = cross(N, T) * input.worldTangent.w;

    N = normalize(N - T * ((hU - hC) * bumpScale) - B * ((hV - hC) * bumpScale));
  }

  // Fine organic VDI-27 molded ABS bead-blast micro-texture (soft normal perturbation + micro-roughness)
  if (grainStrength > 0.001) {
    let eps = 0.0018;
    let n0 = absBeadNoise(input.localPos);
    let nx = absBeadNoise(input.localPos + vec3<f32>(eps, 0.0, 0.0)) - n0;
    let ny = absBeadNoise(input.localPos + vec3<f32>(0.0, eps, 0.0)) - n0;
    let nz = absBeadNoise(input.localPos + vec3<f32>(0.0, 0.0, eps)) - n0;
    let grad = (object.normalMat * vec4<f32>(nx, ny, nz, 0.0)).xyz;
    // Project onto tangent plane so surface curvature stays intact and scale softly
    let tGrad = grad - N * dot(grad, N);
    N = normalize(N - tGrad * (grainStrength * 0.42));
    roughness = clamp(roughness + (n0 - 0.5) * 0.055, 0.16, 0.95);
  }

  let V = normalize(camera.cameraPos.xyz - input.worldPos);
  let NdotV = max(dot(N, V), 0.001);
  let f0 = mix(vec3<f32>(0.04), albedo, metallic);

  // Calibrated 4-point industrial studio lighting rig
  var color = vec3<f32>(0.0);
  let keyScale = mix(1.06, 1.0, isDark);
  color += evalLight(N, V, normalize(vec3<f32>(-2.4, 3.6, 4.8)), vec3<f32>(1.72, 1.69, 1.62) * keyScale, albedo, roughness, metallic, f0, clearcoat);
  color += evalLight(N, V, normalize(vec3<f32>(4.2, 1.4, 3.2)), vec3<f32>(0.78, 0.84, 0.94), albedo, roughness, metallic, f0, clearcoat);
  color += evalLight(N, V, normalize(vec3<f32>(2.4, 3.4, -4.0)), vec3<f32>(1.32, 1.28, 1.24), albedo, roughness, metallic, f0, clearcoat);
  color += evalLight(N, V, normalize(vec3<f32>(-3.6, 1.0, -3.4)), vec3<f32>(0.72, 0.76, 0.84), albedo, roughness, metallic, f0, clearcoat);

  let hemiBot = mix(vec3<f32>(0.34, 0.32, 0.29), vec3<f32>(0.22, 0.21, 0.20), isDark);
  let hemiTop = mix(vec3<f32>(0.58, 0.57, 0.55), vec3<f32>(0.42, 0.42, 0.44), isDark);
  let hemiColor = mix(hemiBot, hemiTop, N.y * 0.5 + 0.5);

  let Fenv = fresnelSchlick(NdotV, f0);
  let kDenv = (vec3<f32>(1.0) - Fenv) * (1.0 - metallic);
  let R = reflect(-V, N);
  let envSpec = evalStudioEnv(R, roughness, isDark) * Fenv * (1.0 - roughness * 0.5) * envIntensity;

  color += kDenv * albedo * hemiColor + envSpec;

  if (isLcd > 0.5) {
    let angleShift = pow(1.0 - NdotV, 2.4) * 0.08;
    color = color * 1.12 + vec3<f32>(0.025, 0.03, 0.02) * (1.0 - angleShift);
  }

  let darkRim = isDark * (1.0 - isLcd) * pow(1.0 - NdotV, 3.8) * 0.075 * vec3<f32>(0.95, 0.92, 0.88);
  color += darkRim;

  let exposure = max(camera.env.y, 0.25);
  let mapped = acesFilmic(color * exposure);
  let srgb = linearToSrgb(mapped);
  return vec4<f32>(srgb, 1.0);
}
