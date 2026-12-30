struct EyeUniforms {
  viewProj: mat4x4<f32>,
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  cameraPos: vec4<f32>,
  eyeParams: vec4<f32>,
  keyDir: vec4<f32>,
  rimDir: vec4<f32>,
  flashPos: vec4<f32>,
  flashDir: vec4<f32>,
  lightIntensity: vec4<f32>,
};

@group(0) @binding(0) var<uniform> eye: EyeUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) localPos: vec3<f32>,
  @location(2) worldNormal: vec3<f32>,
};

const PI: f32 = 3.14159265359;

fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(vec3<f32>(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn valueNoise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn acesFilm(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let worldPos4 = eye.model * vec4<f32>(input.position, 1.0);
  let worldN = normalize((eye.normalMat * vec4<f32>(input.normal, 0.0)).xyz);
  var out: VertexOut;
  out.clipPos = eye.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.localPos = input.position;
  out.worldNormal = worldN;
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let displayMode = i32(round(eye.lightIntensity.w));
  let pupilRadius = eye.eyeParams.x;
  let exposure = eye.eyeParams.y;
  let blink = eye.eyeParams.z;

  let n = normalize(in.worldNormal);
  let v = normalize(eye.cameraPos.xyz - in.worldPos);

  if (displayMode == 1) {
    let keyL = normalize(eye.keyDir.xyz);
    let diff = max(0.0, dot(n, keyL));
    let clay = vec3<f32>(0.62, 0.61, 0.59) * (0.15 + diff * 0.9);
    return vec4<f32>(pow(acesFilm(clay * exposure), vec3<f32>(1.0 / 2.2)), 1.0);
  }
  if (displayMode == 3) {
    return vec4<f32>(0.18, 0.2, 0.24, 1.0);
  }

  let localDir = normalize(in.localPos);
  let radial = length(localDir.xy);
  let irisEdge = 0.44;
  let pupilEdge = clamp(pupilRadius / 0.0121, 0.10, 0.28);

  let irisMask = (1.0 - smoothstep(irisEdge - 0.025, irisEdge + 0.03, radial)) * step(0.0, localDir.z);

  let angle = atan2(localDir.y, localDir.x);
  let radialNorm = clamp((radial - pupilEdge) / max(0.05, irisEdge - pupilEdge), 0.0, 1.0);

  let fiberA = valueNoise2(vec2<f32>(angle * 16.0, radialNorm * 7.0));
  let fiberB = valueNoise2(vec2<f32>(angle * 34.0 + 3.1, radialNorm * 14.0));
  let fibers = fiberA * 0.6 + fiberB * 0.4;

  let outerIris = vec3<f32>(0.08, 0.13, 0.12);
  let midIris = vec3<f32>(0.15, 0.20, 0.13);
  let innerAmber = vec3<f32>(0.26, 0.18, 0.08);
  let colD = radialNorm - 0.32;
  let collarette = exp(-(colD * colD) / 0.035);

  var irisCol = mix(innerAmber, midIris, smoothstep(0.08, 0.52, radialNorm));
  irisCol = mix(irisCol, outerIris, smoothstep(0.58, 0.95, radialNorm));
  irisCol *= 0.62 + fibers * 0.68 + collarette * 0.24;

  let limbalDark = smoothstep(0.72, 0.97, radialNorm);
  irisCol = mix(irisCol, vec3<f32>(0.022, 0.030, 0.028), limbalDark * 0.88);

  let pupilMask = 1.0 - smoothstep(pupilEdge - 0.012, pupilEdge + 0.016, radial);
  irisCol = mix(irisCol, vec3<f32>(0.004, 0.004, 0.005), pupilMask);

  let scleraVeinNoise = valueNoise2(vec2<f32>(angle * 9.0, radial * 18.0));
  let veinMask = smoothstep(0.68, 0.82, scleraVeinNoise) * smoothstep(irisEdge + 0.04, 0.82, radial);
  let scleraTint = mix(vec3<f32>(0.76, 0.73, 0.69), vec3<f32>(0.70, 0.44, 0.41), veinMask * 0.42 + smoothstep(0.65, 0.95, radial) * 0.25);

  let baseAlbedo = mix(scleraTint, irisCol, irisMask);

  let keyL = normalize(eye.keyDir.xyz);
  let rimL = normalize(eye.rimDir.xyz);

  let lidShadow = 1.0 - smoothstep(-0.18, 0.32, localDir.y - blink * 0.35);
  let diffKey = max(0.0, dot(n, keyL));
  let irisBounce = smoothstep(-0.2, 0.9, dot(normalize(vec3<f32>(-localDir.x, -localDir.y, 0.65)), keyL));
  let diffuse = baseAlbedo * (0.12 + mix(diffKey, irisBounce * 0.92, irisMask) * eye.lightIntensity.x * 1.1) * (0.34 + 0.66 * lidShadow);

  let hKey = normalize(keyL + v);
  let specKey = pow(max(0.0, dot(n, hKey)), 420.0) * 2.6 * eye.lightIntensity.x;
  let specBroad = pow(max(0.0, dot(n, hKey)), 42.0) * 0.16 * eye.lightIntensity.x;

  let hRim = normalize(rimL + v);
  let specRim = pow(max(0.0, dot(n, hRim)), 180.0) * 0.45 * eye.lightIntensity.z;

  var color = diffuse + vec3<f32>(specKey + specBroad + specRim);

  let flashOn = eye.flashPos.w;
  if (flashOn > 0.01) {
    let toF = eye.flashPos.xyz - in.worldPos;
    let dF = max(0.05, length(toF));
    let lF = toF / dF;
    let spot = smoothstep(0.70, 0.95, dot(-lF, normalize(eye.flashDir.xyz)));
    let hF = normalize(lF + v);
    let flashCatch = pow(max(0.0, dot(n, hF)), 520.0) * 4.5 * spot * flashOn / (1.0 + dF * dF * 10.0);
    color += vec3<f32>(1.0, 0.88, 0.72) * flashCatch;
  }

  let mapped = acesFilm(color * exposure);
  return vec4<f32>(pow(mapped, vec3<f32>(1.0 / 2.2)), 1.0);
}
