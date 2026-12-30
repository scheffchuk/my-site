struct HairUniforms {
  viewProj: mat4x4<f32>,
  headModel: mat4x4<f32>,
  headNormalMat: mat4x4<f32>,
  cameraPos: vec4<f32>,
  ageParams: vec4<f32>,
  stateA: vec4<f32>,
  keyDir: vec4<f32>,
  rimDir: vec4<f32>,
  dryerPos: vec4<f32>,
  dryerDir: vec4<f32>,
  lightIntensity: vec4<f32>,
};

@group(0) @binding(0) var<uniform> hair: HairUniforms;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) strandInfo: vec4<f32>,
  @location(3) tangentXZ: vec2<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) strandInfo: vec4<f32>,
  @location(3) visible: f32,
};

fn acesFilm(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let youngBlend = hair.ageParams.x;
  let hairlineRecede = hair.ageParams.z;
  let blink = hair.stateA.x;
  let squint = hair.stateA.y;
  let gazePitch = hair.stateA.z;
  let timeSec = hair.stateA.w;

  let t = input.strandInfo.x;
  let strandHash = input.strandInfo.y;
  let recedeThreshold = input.strandInfo.z;
  let regionKind = input.strandInfo.w;

  var p = input.position;
  let headScale = mix(1.0, 0.915, youngBlend);
  p *= headScale;

  var visible = 1.0;
  if (regionKind < 0.5 && recedeThreshold < hairlineRecede) {
    visible = 0.0;
    p = vec3<f32>(0.0, 0.03, 0.0);
  }

  if (regionKind > 1.5) {
    let drop = blink * 0.0094 + squint * 0.0024 - gazePitch * 0.0022;
    p.y -= drop;
  }

  let dryerOn = hair.dryerPos.w;
  if (dryerOn > 0.01 && visible > 0.5 && regionKind < 1.5) {
    let toP = p - hair.dryerPos.xyz;
    let proj = dot(toP, hair.dryerDir.xyz);
    if (proj > 0.0) {
      let perp = toP - hair.dryerDir.xyz * proj;
      let cone = exp(-dot(perp, perp) / (2.0 * 0.075 * 0.075));
      let flutter = sin(timeSec * 52.0 + strandHash * 31.4) * 0.0022;
      let bend = t * t * cone * dryerOn * (0.0085 + flutter);
      p += hair.dryerDir.xyz * bend + vec3<f32>(0.0, bend * 0.3, 0.0);
    }
  }

  let worldPos4 = hair.headModel * vec4<f32>(p, 1.0);
  let worldN = normalize((hair.headNormalMat * vec4<f32>(input.normal, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = hair.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.worldNormal = worldN;
  out.strandInfo = input.strandInfo;
  out.visible = visible;
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  if (in.visible < 0.5) {
    discard;
  }

  let displayMode = i32(round(hair.lightIntensity.w));
  if (displayMode == 1 || displayMode == 2) {
    discard;
  }

  let silvering = hair.ageParams.y;
  let exposure = hair.ageParams.w;
  let t = in.strandInfo.x;
  let strandHash = in.strandInfo.y;
  let regionKind = in.strandInfo.w;

  let n = normalize(in.worldNormal);
  let v = normalize(hair.cameraPos.xyz - in.worldPos);
  let keyL = normalize(hair.keyDir.xyz);
  let rimL = normalize(hair.rimDir.xyz);

  if (displayMode == 3) {
    return vec4<f32>(0.42, 0.45, 0.50, 1.0);
  }

  let darkBrown = vec3<f32>(0.020, 0.016, 0.013);
  let warmBrown = vec3<f32>(0.052, 0.041, 0.031);
  let silver = vec3<f32>(0.42, 0.41, 0.40);

  let isLash = regionKind > 1.5;
  let isBrow = regionKind > 0.5 && regionKind < 1.5;

  let strandBase = mix(darkBrown, warmBrown, strandHash * 0.75);
  let silverPick = smoothstep(1.0 - silvering * 1.08, 1.0 - silvering * 0.65, strandHash);
  let silverFactor = select(
    silverPick * silvering,
    silverPick * silvering * 0.65,
    isBrow,
  );
  var baseCol = select(mix(strandBase, silver, silverFactor), vec3<f32>(0.015, 0.013, 0.012), isLash);
  baseCol *= 0.55 + 0.55 * t;

  let diffKey = max(0.0, dot(n, keyL) * 0.65 + 0.35);
  let hKey = normalize(keyL + v);
  let specKajiya = pow(max(0.0, 1.0 - abs(dot(n, hKey) - 0.15)), 18.0) * 0.18 * (0.5 + 0.5 * t);
  let rimBack = pow(clamp(1.0 - max(0.0, dot(n, v)), 0.0, 1.0), 2.5) * max(0.0, dot(n, rimL) * 0.5 + 0.5) * 0.35 * hair.lightIntensity.z;

  let lit =
    baseCol * (0.16 + diffKey * hair.lightIntensity.x * 1.25) +
    mix(vec3<f32>(0.18, 0.14, 0.10), vec3<f32>(0.42, 0.42, 0.44), silverFactor) * (specKajiya + rimBack);

  let mapped = acesFilm(lit * exposure);
  return vec4<f32>(pow(mapped, vec3<f32>(1.0 / 2.2)), 1.0);
}
