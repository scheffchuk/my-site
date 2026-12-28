struct CameraUniforms {
  viewProj: mat4x4<f32>,
  cameraPos: vec4<f32>,
  env: vec4<f32>,
};

struct BoardUniforms {
  model: mat4x4<f32>,
  normalMat: mat4x4<f32>,
  material: vec4<f32>,
  extra: vec4<f32>,
  caseTopColor: vec4<f32>,
  caseBottomColor: vec4<f32>,
  caseAccentColor: vec4<f32>,
  stemColor: vec4<f32>,
  housingColor: vec4<f32>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> board: BoardUniforms;
@group(0) @binding(2) var albedoTex: texture_2d<f32>;
@group(0) @binding(3) var texSampler: sampler;
@group(0) @binding(4) var<storage, read> keyStates: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> layerStates: array<vec4<f32>>;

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
  @location(1) localPos: vec3<f32>,
  @location(2) worldNormal: vec3<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) partInfo: vec4<f32>,
  @location(5) surface: vec4<f32>,
};

const PI: f32 = 3.14159265359;

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let keyIdx = i32(round(input.partInfo.x));
  let layerIdx = clamp(i32(round(input.partInfo.y)), 0, 8);
  let flag = input.partInfo.z;

  var localP = input.position;
  let layerOffsetY = layerStates[layerIdx].x;
  localP.y += layerOffsetY;

  if (flag > 0.5 && flag < 1.5 && keyIdx >= 0 && keyIdx < 82) {
    let packedPress = keyStates[keyIdx].x;
    let cleanPress = select(packedPress, packedPress - 2.0, packedPress >= 1.5);
    let travel = board.extra.y;
    localP.y -= clamp(cleanPress, 0.0, 1.0) * travel;
  }

  let worldPos4 = board.model * vec4<f32>(localP, 1.0);
  let worldN = normalize((board.normalMat * vec4<f32>(input.normal, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = camera.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.localPos = localP;
  out.worldNormal = worldN;
  out.uv = input.uv;
  out.partInfo = input.partInfo;
  out.surface = input.surface;
  return out;
}

fn hash2(p: vec2<f32>) -> f32 {
  var q = fract(vec3<f32>(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn hash3(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn valueNoise3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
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
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

fn pbtGrain(p: vec3<f32>) -> f32 {
  let r1 = vec3<f32>(
    p.x * 0.80 - p.y * 0.60,
    p.x * 0.48 + p.y * 0.64 - p.z * 0.60,
    p.x * 0.36 + p.y * 0.48 + p.z * 0.80
  );
  return valueNoise3(r1 * 210.0) * 0.65 + valueNoise3(r1 * 420.0) * 0.35;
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
  return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.00001, 1.0), 5.0);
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
    let Dc = distributionGGX(NdotH, 0.22);
    let Fc = fresnelSchlick(HdotV, vec3<f32>(0.04));
    coat = vec3<f32>(Dc * 0.16) * Fc * clearcoat;
  }

  return (diffuse + specular + coat) * radiance * NdotL;
}

fn evalStudioEnv(R: vec3<f32>, roughness: f32, isDark: f32) -> vec3<f32> {
  let sharp = mix(34.0, 3.0, roughness * roughness);
  let keyDir = normalize(vec3<f32>(-0.48, 0.78, 0.38));
  let fillDir = normalize(vec3<f32>(0.72, 0.36, 0.58));
  let rimDir = normalize(vec3<f32>(0.24, 0.56, -0.79));

  let keyBox = pow(max(dot(R, keyDir), 0.00001), sharp) * vec3<f32>(1.25, 1.24, 1.22);
  let fillBox = pow(max(dot(R, fillDir), 0.00001), sharp * 0.75) * vec3<f32>(0.64, 0.70, 0.80);
  let rimBox = pow(max(dot(R, rimDir), 0.00001), sharp * 0.85) * vec3<f32>(0.92, 0.92, 0.90);

  let darkHemi = mix(vec3<f32>(0.06, 0.07, 0.09), vec3<f32>(0.20, 0.22, 0.26), R.y * 0.5 + 0.5);
  let lightHemi = mix(vec3<f32>(0.22, 0.23, 0.24), vec3<f32>(0.54, 0.55, 0.56), R.y * 0.5 + 0.5);
  return mix(lightHemi, darkHemi, isDark) + (keyBox + fillBox + rimBox) * mix(0.85, 0.24, roughness);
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
  let hi = 1.055 * pow(max(c, vec3<f32>(0.00001)), vec3<f32>(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3<f32>(0.0031308));
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
  let keyIdx = i32(round(input.partInfo.x));
  let layerIdx = clamp(i32(round(input.partInfo.y)), 0, 8);
  let flag = input.partInfo.z;
  let shadeId = i32(round(input.partInfo.w));

  let ao = clamp(input.surface.x, 0.28, 1.0);
  let topMask = clamp(input.surface.y, 0.0, 1.0);
  let localZ = input.surface.z;

  let useTex = board.extra.x > 0.5;
  let texSample = textureSample(albedoTex, texSampler, input.uv).rgb;

  var albedo = board.caseTopColor.rgb;
  var roughness = clamp(board.material.x, 0.16, 0.94);
  var metallic = board.material.y;
  var grainStrength = board.material.z;
  var clearcoat = board.material.w;

  if (useTex) {
    if (layerIdx == 8) {
      if (shadeId == 9) {
        albedo = texSample;
        metallic = 0.52;
        roughness = 0.28;
        grainStrength = 0.04;
      } else if (shadeId == 12) {
        albedo = texSample;
      } else if (shadeId == 8) {
        albedo = board.caseBottomColor.rgb;
      } else if (shadeId == 2) {
        albedo = board.caseAccentColor.rgb;
      } else if (shadeId == 3) {
        albedo = vec3<f32>(0.76, 0.78, 0.82);
        metallic = 0.88;
        roughness = 0.24;
      } else {
        albedo = vec3<f32>(0.07, 0.08, 0.10);
        roughness = 0.78;
      }
    } else if (layerIdx == 1) {
      if (shadeId == 12) {
        albedo = texSample;
      } else if (shadeId == 8) {
        albedo = board.caseBottomColor.rgb;
      } else if (shadeId == 2) {
        albedo = board.caseAccentColor.rgb;
        roughness = 0.24;
      } else if (shadeId == 5) {
        albedo = board.caseBottomColor.rgb * 0.22;
        roughness = 0.72;
      } else {
        albedo = board.caseTopColor.rgb;
      }
    } else if (layerIdx == 3 || layerIdx == 4 || layerIdx == 5 || layerIdx == 7) {
      if (shadeId == 11) {
        albedo = texSample;
        roughness = 0.72;
      } else if (shadeId == 6) {
        albedo = vec3<f32>(0.90, 0.91, 0.93);
        roughness = 0.68;
      } else if (shadeId == 5) {
        albedo = vec3<f32>(0.12, 0.13, 0.16);
        roughness = 0.86;
      } else {
        albedo = vec3<f32>(0.30, 0.33, 0.37);
        roughness = 0.78;
      }
    } else if (layerIdx == 6 && shadeId == 5) {
      albedo = vec3<f32>(0.08, 0.09, 0.11);
      roughness = 0.65;
    } else {
      albedo = texSample;
    }
  } else {
    if (shadeId == 0) {
      albedo = board.caseTopColor.rgb;
    } else if (shadeId == 2) {
      albedo = board.caseAccentColor.rgb;
      roughness = max(0.24, roughness - 0.12);
    } else if (shadeId == 3) {
      albedo = board.stemColor.rgb;
      roughness = 0.34;
      grainStrength = 0.05;
    } else if (shadeId == 4) {
      albedo = board.housingColor.rgb;
      roughness = 0.44;
    } else if (shadeId == 5) {
      albedo = vec3<f32>(0.12, 0.13, 0.16);
      roughness = 0.86;
      grainStrength = 0.32;
    } else if (shadeId == 6) {
      albedo = vec3<f32>(0.88, 0.90, 0.92);
      roughness = 0.72;
    } else if (shadeId == 7) {
      albedo = vec3<f32>(0.34, 0.37, 0.41);
      roughness = 0.78;
    } else if (shadeId == 8) {
      albedo = board.caseBottomColor.rgb;
    }
  }

  if (flag > 2.5 && flag < 3.5 && shadeId != 9 && shadeId != 8) {
    albedo = vec3<f32>(0.84, 0.69, 0.34);
    metallic = 0.92;
    roughness = 0.22;
    grainStrength = 0.0;
  }

  var keyGlow = vec3<f32>(0.0);
  var isHovered = 0.0;
  var keyPress = 0.0;
  if (keyIdx >= 0 && keyIdx < 82) {
    let ks = keyStates[keyIdx];
    keyGlow = ks.yzw;
    isHovered = select(0.0, 1.0, ks.x >= 1.5);
    keyPress = clamp(select(ks.x, ks.x - 2.0, ks.x >= 1.5), 0.0, 1.0);
  }

  if (isHovered > 0.5 && layerIdx == 0) {
    albedo = mix(albedo, albedo * 1.12 + vec3<f32>(0.025), 0.7);
  }

  let layerHighlight = layerStates[layerIdx].y;
  let explode = layerStates[layerIdx].z;
  let isDark = camera.env.x;

  let N = normalize(input.worldNormal);
  if (grainStrength > 0.002) {
    let n0 = pbtGrain(input.localPos);
    roughness = clamp(roughness + (n0 - 0.5) * grainStrength * 0.22, 0.16, 0.95);
  }

  let V = normalize(camera.cameraPos.xyz - input.worldPos);
  let NdotV = max(dot(N, V), 0.001);
  let f0 = mix(vec3<f32>(0.04), albedo, metallic);

  let studioDim = mix(1.0, 0.44, isDark);
  var color = vec3<f32>(0.0);
  color += evalLight(N, V, normalize(vec3<f32>(-2.4, 4.8, 3.2)), vec3<f32>(1.52, 1.50, 1.48) * studioDim, albedo, roughness, metallic, f0, clearcoat);
  color += evalLight(N, V, normalize(vec3<f32>(4.2, 2.4, 2.6)), vec3<f32>(0.68, 0.74, 0.84) * studioDim, albedo, roughness, metallic, f0, clearcoat);
  color += evalLight(N, V, normalize(vec3<f32>(1.8, 3.6, -4.4)), vec3<f32>(1.04, 1.03, 1.02) * studioDim, albedo, roughness, metallic, f0, clearcoat);

  let hemiBot = mix(vec3<f32>(0.24, 0.25, 0.26), vec3<f32>(0.06, 0.07, 0.09), isDark);
  let hemiTop = mix(vec3<f32>(0.52, 0.53, 0.54), vec3<f32>(0.18, 0.20, 0.24), isDark);
  let hemiColor = mix(hemiBot, hemiTop, N.y * 0.5 + 0.5);

  let Fenv = fresnelSchlick(NdotV, f0);
  let kDenv = (vec3<f32>(1.0) - Fenv) * (1.0 - metallic);
  let R = reflect(-V, N);
  let envSpec = evalStudioEnv(R, roughness, isDark) * Fenv * (1.0 - roughness * 0.5) * 0.52;

  color += kDenv * albedo * hemiColor + envSpec;

  if (layerIdx == 0) {
    let dishShade = 1.0 + topMask * clamp(N.y, 0.0, 1.0) * (-0.036 * localZ - 0.012);
    color *= dishShade;
    color *= ao;
    color *= 1.0 - 0.14 * pow(max(0.00001, 1.0 - N.y), 1.6);

    let facing = clamp(N.y, 0.0, 1.0);
    let shoulderSpec = 0.115 * exp(-169.0 * (facing - 0.832) * (facing - 0.832)) * ao * studioDim;
    let sideSheen = 0.022 * abs(N.x) * ao * studioDim;
    color += vec3<f32>(shoulderSpec + sideSheen);
    color = mix(color, color * 0.88, keyPress * 0.6);
  } else {
    color *= ao;
    if (layerIdx >= 2 && layerIdx <= 7) {
      let cavityAo = mix(0.12, 1.0, smoothstep(0.02, 0.28, explode));
      color *= cavityAo;
    }
  }

  if (flag > 1.5 && flag < 2.5) {
    let ledPower = mix(1.4, 3.0, isDark);
    color = mix(vec3<f32>(0.85, 0.88, 0.90) * 0.3, keyGlow * ledPower, clamp(length(keyGlow) * 1.4, 0.0, 1.0));
  } else if (layerIdx == 0 && keyIdx >= 0 && keyIdx < 82) {
    let skirtMask = pow(max(0.00001, 1.0 - ao), 1.35);
    let wallMask = 1.0 - max(0.0, N.y);
    let southBias = clamp(dot(N, vec3<f32>(0.0, -0.25, 0.92)) * 0.55 + 0.45, 0.0, 1.0);
    let darkKeyset = board.extra.z;
    let lightModeGlow = mix(0.08, 0.48, darkKeyset);
    let glowBoost = mix(lightModeGlow, 1.95, isDark);
    let halo = keyGlow * (skirtMask * 0.88 + wallMask * 0.12) * (0.45 + southBias * 0.55) * glowBoost;
    color += mix(halo, halo + vec3<f32>(0.08) * length(halo), isDark * 0.4);
  }

  let darkRim = isDark * pow(max(0.00001, 1.0 - NdotV), 3.4) * 0.085 * ao * vec3<f32>(0.84, 0.90, 1.0);
  color += darkRim;

  if (layerHighlight > 1.05) {
    let rim = pow(max(0.00001, 1.0 - NdotV), 2.5) * 0.24;
    color = color * 1.15 + vec3<f32>(0.18, 0.30, 0.42) * rim;
  } else if (layerHighlight < 0.95) {
    let gray = dot(color, vec3<f32>(0.299, 0.587, 0.114));
    color = mix(vec3<f32>(gray), color, 0.45) * layerHighlight;
  }

  let exposure = max(camera.env.y, 0.25);
  let mapped = acesFilmic(color * exposure);
  let dither = (hash2(input.clipPos.xy) - 0.5) * (0.008 * (1.0 - 0.5 * isDark));
  let srgb = clamp(linearToSrgb(mapped) + vec3<f32>(dither), vec3<f32>(0.0), vec3<f32>(1.0));
  return vec4<f32>(srgb, 1.0);
}
