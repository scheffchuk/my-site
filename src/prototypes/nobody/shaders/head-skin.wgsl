struct SceneUniforms {
  viewProj: mat4x4<f32>,
  headModel: mat4x4<f32>,
  headNormalMat: mat4x4<f32>,
  cameraPos: vec4<f32>,
  ageA: vec4<f32>,
  ageB: vec4<f32>,
  skinParams: vec4<f32>,
  lightIntensity: vec4<f32>,
  keyDir: vec4<f32>,
  fillDir: vec4<f32>,
  rimDir: vec4<f32>,
  stateA: vec4<f32>,
  stateB: vec4<f32>,
  pullAnchor: vec4<f32>,
  pullDelta: vec4<f32>,
  flashPos: vec4<f32>,
  flashDir: vec4<f32>,
  dryerPos: vec4<f32>,
  dryerDir: vec4<f32>,
};

@group(0) @binding(0) var<uniform> scene: SceneUniforms;
@group(0) @binding(1) var skinLut: texture_2d<f32>;
@group(0) @binding(2) var lutSampler: sampler;

struct VertexIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) anatomy: vec4<f32>,
  @location(4) youngDelta: vec3<f32>,
  @location(5) oldDelta: vec3<f32>,
};

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) localPos: vec3<f32>,
  @location(2) worldNormal: vec3<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) anatomy: vec4<f32>,
  @location(5) strain: f32,
};

const PI: f32 = 3.14159265359;

fn hash3(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn valueNoise3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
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

fn fbm3(p: vec3<f32>) -> f32 {
  var v = 0.0;
  var amp = 0.5;
  var q = p;
  for (var i = 0; i < 3; i = i + 1) {
    v += amp * valueNoise3(q);
    q = q * 2.07 + vec3<f32>(17.3, 9.1, 23.7);
    amp *= 0.5;
  }
  return v;
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  let youngBlend = scene.ageA.x;
  let oldBlend = scene.ageA.y;
  let eyelidDroop = scene.ageA.w;
  let blink = scene.stateA.x;
  let squint = scene.stateA.y;
  let gazePitch = scene.stateA.z;
  let timeSec = scene.stateA.w;

  var p = input.position + input.youngDelta * youngBlend + input.oldDelta * oldBlend;
  var n = input.normal;

  let eyelidSign = input.anatomy.x;
  if (abs(eyelidSign) > 0.001) {
    let side = select(-1.0, 1.0, p.x >= 0.0);
    let eyeCenter = vec3<f32>(side * 0.0315, 0.0172, 0.0728);
    if (eyelidSign > 0.0) {
      let drop =
        (blink * 0.0088 + squint * 0.0022 + eyelidDroop - gazePitch * 0.002) *
        eyelidSign;
      p.y -= drop;
      let rel = p - eyeCenter;
      let r = length(rel);
      if (r > 0.005) {
        p = eyeCenter + rel * (max(r, 0.0128) / r);
      }
    } else {
      let rise = (blink * 0.0016 + squint * 0.002 - gazePitch * 0.001) * (-eyelidSign);
      p.y += rise;
    }
  }

  let softness = input.anatomy.y;
  var strain = 0.0;
  let pullActive = scene.pullAnchor.w;
  if (pullActive > 0.01 && softness > 0.01) {
    let dAnchor = p - scene.pullAnchor.xyz;
    let dist2 = dot(dAnchor, dAnchor);
    let influence = exp(-dist2 / (2.0 * 0.044 * 0.044)) * softness;
    let disp = scene.pullDelta.xyz * influence;
    p += disp;
    strain = clamp(length(disp) * 75.0, 0.0, 1.0);
    n = normalize(n - disp * 10.0);
  }

  let dryerOn = scene.dryerPos.w;
  if (dryerOn > 0.01 && softness > 0.05) {
    let toP = p - scene.dryerPos.xyz;
    let proj = dot(toP, scene.dryerDir.xyz);
    if (proj > 0.0) {
      let perp = toP - scene.dryerDir.xyz * proj;
      let cone = exp(-dot(perp, perp) / (2.0 * 0.055 * 0.055));
      let flutter = sin(timeSec * 42.0 + p.y * 90.0) * 0.0012;
      p += scene.dryerDir.xyz * (cone * softness * (0.0042 + flutter) * dryerOn);
    }
  }

  let worldPos4 = scene.headModel * vec4<f32>(p, 1.0);
  let worldN = normalize((scene.headNormalMat * vec4<f32>(n, 0.0)).xyz);

  var out: VertexOut;
  out.clipPos = scene.viewProj * worldPos4;
  out.worldPos = worldPos4.xyz;
  out.localPos = p;
  out.worldNormal = worldN;
  out.uv = input.uv;
  out.anatomy = input.anatomy;
  out.strain = strain;
  return out;
}

fn sampleSkinLut(melanin: f32, blood: f32, oxy: f32) -> vec3<f32> {
  let mU = clamp(
    log(clamp(melanin, 0.005, 0.15) / 0.005) / log(0.15 / 0.005),
    0.0,
    1.0,
  );
  let bV = clamp(
    log(clamp(blood, 0.001, 0.15) / 0.001) / log(0.15 / 0.001),
    0.0,
    1.0,
  );
  let oT = clamp((oxy - 0.3) / (0.95 - 0.3), 0.0, 1.0) * 3.0;
  let o0 = floor(oT);
  let o1 = min(3.0, o0 + 1.0);
  let ofrac = oT - o0;

  let insetU = (mU * 62.0 + 1.0) / 64.0;
  let u0 = (o0 + insetU) * 0.25;
  let u1 = (o1 + insetU) * 0.25;
  let vCoord = (bV * 62.0 + 1.0) / 64.0;

  let c0 = textureSampleLevel(skinLut, lutSampler, vec2<f32>(u0, vCoord), 0.0).rgb;
  let c1 = textureSampleLevel(skinLut, lutSampler, vec2<f32>(u1, vCoord), 0.0).rgb;
  return mix(c0, c1, ofrac);
}

fn ggxD(nDotH: f32, rough: f32) -> f32 {
  let a = max(0.04, rough * rough);
  let a2 = a * a;
  let d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-5);
}

fn fresnelSchlick(vDotH: f32, f0: f32) -> f32 {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - vDotH, 0.0, 1.0), 5.0);
}

fn revSmooth(hi: f32, lo: f32, x: f32) -> f32 {
  return 1.0 - smoothstep(lo, hi, x);
}

fn sq(x: f32) -> f32 {
  return x * x;
}

fn evalStudioLight(
  n: vec3<f32>,
  v: vec3<f32>,
  l: vec3<f32>,
  radiance: vec3<f32>,
  albedo: vec3<f32>,
  sssMask: f32,
  roughA: f32,
  roughB: f32,
  specWeight: f32,
  wetLayer: f32,
  translucency: f32,
) -> vec3<f32> {
  let nDotL = dot(n, l);
  let diff = max(0.0, nDotL);

  let wrapR = clamp((nDotL + 0.36 * sssMask) / (1.0 + 0.36 * sssMask), 0.0, 1.0);
  let wrapG = clamp((nDotL + 0.16 * sssMask) / (1.0 + 0.16 * sssMask), 0.0, 1.0);
  let wrapB = clamp((nDotL + 0.07 * sssMask) / (1.0 + 0.07 * sssMask), 0.0, 1.0);
  let scatterBand = smoothstep(-0.32, 0.12, nDotL) * revSmooth(0.5, 0.0, nDotL);
  let sssTint = vec3<f32>(0.24, 0.06, 0.025) * scatterBand * sssMask;
  let diffuseTerm = (vec3<f32>(wrapR, wrapG, wrapB) + sssTint) * albedo / PI;

  let h = normalize(l + v);
  let nDotH = max(0.0, dot(n, h));
  let vDotH = max(0.0, dot(v, h));
  let f = fresnelSchlick(vDotH, mix(0.024, 0.052, wetLayer));
  let specDual =
    0.26 * ggxD(nDotH, roughA) +
    0.74 * ggxD(nDotH, roughB) +
    wetLayer * 1.9 * ggxD(nDotH, 0.058);
  let specTerm = vec3<f32>(f * specDual * 0.11 * specWeight * diff);

  let backWrap = pow(clamp(dot(-l, v) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  let backScatter =
    vec3<f32>(0.92, 0.16, 0.05) *
    translucency *
    sssMask *
    backWrap *
    smoothstep(-0.85, 0.2, -nDotL) *
    0.48;

  return radiance * (diffuseTerm + specTerm + backScatter);
}

fn acesFilm(x: vec3<f32>) -> vec3<f32> {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let displayMode = i32(round(scene.lightIntensity.w));
  let wrinkleDepth = scene.ageA.z;
  let hairSilvering = scene.ageB.x;
  let stubbleDensity = scene.ageB.y;
  let freckleStrength = scene.ageB.z;
  let ageSpotStrength = scene.ageB.w;

  let melaninMul = scene.skinParams.x;
  let bloodMul = scene.skinParams.y;
  let sssStrength = scene.skinParams.z;
  let poreDetail = scene.skinParams.w;

  let wetness = scene.stateB.x;
  let sweat = scene.stateB.y;
  let coldFactor = scene.stateB.z;
  let heatFactor = scene.stateB.w;
  let timeSec = scene.stateA.w;
  let pullFlush = scene.pullDelta.w;

  let pMm = in.localPos * 1000.0;
  let absX = abs(pMm.x);
  let yMm = pMm.y;
  let zMm = pMm.z;
  let materialPart = in.anatomy.w;
  let translucency = in.anatomy.z;

  let noseMask = exp(-((absX * absX) / 130.0 + ((yMm + 16.0) * (yMm + 16.0)) / 220.0)) * smoothstep(60.0, 96.0, zMm);
  let foreheadMask = smoothstep(38.0, 62.0, yMm) * revSmooth(106.0, 74.0, yMm) * smoothstep(42.0, 78.0, zMm);
  let neckMask = revSmooth(-98.0, -138.0, yMm);

  let warp = (fbm3(pMm * 0.055) - 0.5) * 4.2;
  let foreheadBreak = smoothstep(0.28, 0.72, valueNoise3(pMm * 0.07 + vec3<f32>(2.1, 0.0, 5.3)));
  let foreheadWave = sin((yMm + warp) * 0.58 + sin(pMm.x * 0.08) * 1.1) * 0.5 + 0.5;
  let foreheadCrease = pow(foreheadWave, 8.0) * foreheadMask * revSmooth(54.0, 22.0, absX) * foreheadBreak;
  let frownCrease = exp(-sq(absX - 6.0) / 2.6) * smoothstep(23.0, 29.0, yMm) * revSmooth(46.0, 39.0, yMm) * smoothstep(82.0, 96.0, zMm);
  let crowAngle = atan2(yMm - 16.0, absX - 45.5);
  let crowWave = pow(sin(crowAngle * 5.0) * 0.5 + 0.5, 6.0);
  let crowFeet = crowWave * exp(-sq(absX - 52.0) / 50.0 - sq(yMm - 16.0) / 62.0) * smoothstep(48.0, 72.0, zMm);
  let neckLine = pow(sin((yMm + warp * 0.6) * 0.25) * 0.5 + 0.5, 8.0) * neckMask * smoothstep(20.0, 50.0, zMm);
  let totalWrinkle = (foreheadCrease * 0.68 + frownCrease * 0.62 + crowFeet * 0.55 + neckLine * 0.52) * wrinkleDepth;

  let poreA = valueNoise3(pMm * 1.85) - 0.5;
  let poreB = valueNoise3(pMm * 4.1) - 0.5;
  let poreHeight = (poreA * 0.55 + poreB * 0.45) * 0.13 * poreDetail - totalWrinkle * 0.26;

  let sweatZone = (foreheadMask + noseMask * 0.8 + revSmooth(-32.0, -48.0, yMm) * revSmooth(22.0, 0.0, absX) * 0.7);
  let activeWet = clamp(wetness + sweat * sweatZone * 0.78, 0.0, 1.0);
  let dropSlide = pMm + vec3<f32>(0.0, timeSec * (4.5 + activeWet * 11.0), 0.0);
  let dropField = valueNoise3(dropSlide * 0.28);
  let dropBead = smoothstep(0.74, 0.86, dropField) * activeWet;

  let dPx = dpdx(in.worldPos);
  let dPy = dpdy(in.worldPos);
  let dHx = dpdx(poreHeight);
  let dHy = dpdy(poreHeight);
  let dBx = dpdx(dropBead);
  let dBy = dpdy(dropBead);
  let poreGrad = dPx * dHx + dPy * dHy;
  let dropGrad = dPx * dBx + dPy * dBy;

  var n = normalize(in.worldNormal);
  let v = normalize(scene.cameraPos.xyz - in.worldPos);

  if (materialPart > 1.5) {
    let knit =
      sin(pMm.x * 1.85) * 0.5 +
      cos(pMm.y * 2.1 + sin(pMm.x * 0.75)) * 0.5;
    let micro = (valueNoise3(pMm * 0.65) - 0.5) * 0.06;
    let clothCol = select(
      vec3<f32>(0.015, 0.016, 0.019) * (1.0 + knit * 0.08 + micro),
      vec3<f32>(0.52, 0.51, 0.49),
      displayMode == 1,
    );
    let keyL = normalize(scene.keyDir.xyz);
    let fillL = normalize(scene.fillDir.xyz);
    let rimL = normalize(scene.rimDir.xyz);
    let nDotV = max(0.0, dot(n, v));
    let sheen = pow(1.0 - nDotV, 4.2) * 0.045;
    var lit =
      clothCol * (0.12 + max(0.0, dot(n, keyL)) * scene.lightIntensity.x * 0.85 + max(0.0, dot(n, fillL)) * scene.lightIntensity.y * 0.65) +
      vec3<f32>(sheen) * (0.35 + max(0.0, dot(n, rimL)) * scene.lightIntensity.z * 1.4);

    if (displayMode == 2) {
      lit = clothCol * 1.4;
    } else if (displayMode == 3) {
      let gx = abs(fract(in.uv.x * 96.0) - 0.5);
      let gy = abs(fract(in.uv.y * 28.0) - 0.5);
      let wire = 1.0 - smoothstep(0.03, 0.075, min(gx, gy));
      lit = mix(vec3<f32>(0.02, 0.022, 0.026), vec3<f32>(0.6, 0.62, 0.68), wire * 0.75);
    }

    let finalCol = pow(acesFilm(lit * scene.keyDir.w), vec3<f32>(1.0 / 2.2));
    return vec4<f32>(finalCol, 1.0);
  }

  let cheekMask = exp(-(((absX - 38.0) * (absX - 38.0)) / 560.0 + ((yMm + 18.0) * (yMm + 18.0)) / 500.0)) * smoothstep(42.0, 82.0, zMm);
  let underEyeMask = exp(-(((absX - 30.5) * (absX - 30.5)) / 170.0 + ((yMm - 8.5) * (yMm - 8.5)) / 34.0)) * smoothstep(60.0, 82.0, zMm);
  let lipMask = clamp(materialPart, 0.0, 1.0);
  let earMask = smoothstep(64.0, 76.0, absX) * smoothstep(-32.0, -5.0, yMm) * revSmooth(35.0, 12.0, yMm);

  let skinMottle = fbm3(pMm * 0.048) - 0.5;
  var melanin = (0.0185 + 0.004 * foreheadMask + 0.006 * neckMask - 0.004 * earMask + skinMottle * 0.0038) * melaninMul;
  var blood = (0.0175 + 0.013 * noseMask + 0.0075 * cheekMask + 0.042 * lipMask + 0.014 * earMask + skinMottle * 0.0028) * bloodMul;
  var oxy = clamp(0.74 - 0.22 * underEyeMask - 0.05 * lipMask + 0.04 * cheekMask, 0.34, 0.94);

  blood *= 1.0 - in.strain * 0.58;
  blood += pullFlush * 0.032 * in.anatomy.y;
  blood += coldFactor * (0.036 * noseMask + 0.022 * cheekMask + 0.016 * earMask);
  blood += heatFactor * (0.014 * foreheadMask + 0.012 * cheekMask);

  let freckleNoise = valueNoise3(pMm * 0.44);
  let freckleMask = smoothstep(0.68, 0.84, freckleNoise) * (noseMask + cheekMask * 0.85) * freckleStrength;
  melanin += freckleMask * 0.034;

  let spotNoise = valueNoise3(pMm * 0.14 + vec3<f32>(4.2, 8.7, 1.9));
  let spotMask = smoothstep(0.73, 0.87, spotNoise) * (foreheadMask + cheekMask + smoothstep(45.0, 68.0, absX) * 0.55) * ageSpotStrength;
  melanin += spotMask * 0.038;

  var albedo = sampleSkinLut(melanin, blood, oxy);

  let nostrilShadow = exp(-(((absX - 7.1) * (absX - 7.1)) / 9.2 + ((yMm + 25.8) * (yMm + 25.8)) / 5.5)) * smoothstep(94.0, 108.0, zMm);
  let mouthCrease = exp(-((yMm + 54.5) * (yMm + 54.5)) / 1.9) * revSmooth(26.0, 12.0, absX) * smoothstep(78.0, 96.0, zMm);
  let eyeSocketAo = exp(-(((absX - 31.5) * (absX - 31.5)) / 290.0 + ((yMm - 17.2) * (yMm - 17.2)) / 135.0)) * smoothstep(64.0, 82.0, zMm) * 0.28;
  let submentalAo = exp(-((yMm + 110.0) * (yMm + 110.0)) / 240.0) * revSmooth(56.0, 16.0, absX) * smoothstep(22.0, 62.0, zMm) * 0.34;
  let earConchaAo = smoothstep(65.0, 74.0, absX) * exp(-((yMm + 4.0) * (yMm + 4.0)) / 140.0) * smoothstep(-24.0, -2.0, zMm) * 0.32;
  let totalAo = (1.0 - nostrilShadow * 0.86) * (1.0 - mouthCrease * 0.64) * (1.0 - eyeSocketAo) * (1.0 - submentalAo) * (1.0 - earConchaAo);
  albedo *= totalAo;

  n = normalize(n - poreGrad * 14.0);
  albedo *= 1.0 - totalWrinkle * 0.19;

  let browArchY = 31.8 + 3.8 * exp(-sq((absX - 27.5) / 14.0));
  let browUnder = exp(-sq((yMm - browArchY) / 3.4)) * revSmooth(54.0, 44.0, absX) * smoothstep(10.0, 16.0, absX) * smoothstep(68.0, 86.0, zMm);
  if (browUnder > 0.01) {
    let browCol = mix(vec3<f32>(0.06, 0.048, 0.036), vec3<f32>(0.36, 0.35, 0.34), hairSilvering * 0.5);
    albedo = mix(albedo, browCol, browUnder * 0.38);
  }

  let beardZone =
    revSmooth(-22.0, -38.0, yMm) *
    smoothstep(-108.0, -84.0, yMm) *
    revSmooth(65.0, 32.0, absX) *
    smoothstep(22.0, 62.0, zMm) *
    (1.0 - lipMask * 0.96);
  let cheekBeardCut = revSmooth(-26.0, -42.0, yMm + absX * 0.28);
  let stubbleMask = beardZone * cheekBeardCut * stubbleDensity;
  if (stubbleMask > 0.01) {
    let follicle = smoothstep(0.54, 0.84, valueNoise3(pMm * 2.8));
    let silverPick = smoothstep(0.40, 0.76, valueNoise3(pMm * 1.2 + vec3<f32>(11.0, 3.0, 7.0)));
    let stubbleCol = mix(vec3<f32>(0.048, 0.038, 0.030), vec3<f32>(0.54, 0.53, 0.51), hairSilvering * silverPick);
    albedo = mix(albedo, stubbleCol, (0.14 + follicle * 0.48) * stubbleMask);
  }

  let hairlineCurve = 73.0 + 13.0 * smoothstep(16.0, 54.0, absX) * smoothstep(0.0, 72.0, zMm) - 62.0 * revSmooth(16.0, -68.0, zMm);
  let scalpMask = smoothstep(hairlineCurve - 7.0, hairlineCurve + 10.0, yMm) * (1.0 - smoothstep(62.0, 70.0, absX) * revSmooth(24.0, 0.0, yMm) * smoothstep(-20.0, 12.0, zMm));
  let templeRecede = smoothstep(22.0, 56.0, absX) * smoothstep(24.0, 74.0, zMm) * revSmooth(112.0, 66.0, yMm);
  let crownThin = smoothstep(100.0, 130.0, yMm) * revSmooth(42.0, -32.0, zMm) * 0.42;
  let hairCoverage = clamp(scalpMask * (1.0 - max(templeRecede, crownThin) * (0.16 + hairSilvering * 0.72)), 0.0, 1.0);
  if (hairCoverage > 0.01) {
    let hairGrain = valueNoise3(vec3<f32>(pMm.x * 2.1, pMm.y * 0.9, pMm.z * 2.1));
    let hairFine = valueNoise3(pMm * 4.4);
    let silverMix = smoothstep(0.92 - hairSilvering * 0.88, 1.04 - hairSilvering * 0.48, hairGrain);
    let buzzDark = mix(vec3<f32>(0.022, 0.018, 0.015), vec3<f32>(0.055, 0.044, 0.034), hairFine);
    let buzzCol = mix(buzzDark, vec3<f32>(0.42, 0.41, 0.40), silverMix * hairSilvering);
    let capStrength = hairCoverage * (0.92 - hairSilvering * 0.22) * (0.76 + 0.24 * hairFine);
    albedo = mix(albedo, buzzCol, capStrength);
  }

  if (dropBead > 0.01) {
    n = normalize(n - dropGrad * 28.0);
  }
  albedo *= 1.0 - activeWet * 0.16;

  if (displayMode == 1) {
    albedo = vec3<f32>(0.68, 0.67, 0.65) * totalAo;
  } else if (displayMode == 2) {
    let flatOut = pow(acesFilm(albedo * 1.45), vec3<f32>(1.0 / 2.2));
    return vec4<f32>(flatOut, 1.0);
  } else if (displayMode == 3) {
    let gx = abs(fract(in.uv.x * 164.0) - 0.5);
    let gy = abs(fract(in.uv.y * 144.0) - 0.5);
    let wire = 1.0 - smoothstep(0.035, 0.085, min(gx, gy));
    let wireCol = mix(vec3<f32>(0.035, 0.038, 0.045), vec3<f32>(0.88, 0.90, 0.94), wire);
    return vec4<f32>(wireCol, 1.0);
  }

  let effectiveSss = select(sssStrength * (1.0 - hairCoverage * 0.75), 0.0, displayMode == 1);
  let roughA = mix(0.36, 0.11, activeWet);
  let roughB = mix(0.72, 0.24, activeWet);
  let drySpec = mix(0.42, 0.14, hairCoverage);
  let specScale = select(drySpec + activeWet * 1.55 + dropBead * 1.1, 0.22, displayMode == 1);

  let keyCol = vec3<f32>(1.02, 0.99, 0.96) * scene.lightIntensity.x * 2.55;
  let fillCol = vec3<f32>(0.94, 0.97, 1.04) * scene.lightIntensity.y * 2.2;
  let rimCol = vec3<f32>(1.03, 0.97, 0.90) * scene.lightIntensity.z * 2.8;

  var color = vec3<f32>(0.0);
  color += evalStudioLight(n, v, normalize(scene.keyDir.xyz), keyCol, albedo, effectiveSss, roughA, roughB, specScale, activeWet, translucency);
  color += evalStudioLight(n, v, normalize(scene.fillDir.xyz), fillCol, albedo, effectiveSss, roughA, roughB, specScale * 0.6, activeWet, translucency * 0.4);
  color += evalStudioLight(n, v, normalize(scene.rimDir.xyz), rimCol, albedo, effectiveSss, roughA, roughB, specScale * 1.1, activeWet, translucency * 1.25);

  let hemi = n.y * 0.5 + 0.5;
  let ambCol = mix(vec3<f32>(0.042, 0.040, 0.044), vec3<f32>(0.082, 0.085, 0.092), hemi);
  color += albedo * ambCol * totalAo;

  let flashOn = scene.flashPos.w;
  if (flashOn > 0.01) {
    let toLight = scene.flashPos.xyz - in.worldPos;
    let dist = max(0.06, length(toLight));
    let lDir = toLight / dist;
    let spotCos = dot(-lDir, normalize(scene.flashDir.xyz));
    let spot = smoothstep(0.68, 0.95, spotCos);
    let atten = spot / (1.0 + dist * dist * 16.0);
    let flashRad = vec3<f32>(1.35, 1.05, 0.72) * 3.8 * atten * flashOn;

    color += evalStudioLight(n, v, lDir, flashRad, albedo, effectiveSss, roughA, roughB, specScale * 1.45, activeWet, translucency * 2.8);

    let earBackGlow =
      translucency *
      effectiveSss *
      flashOn *
      revSmooth(0.28, 0.04, dist) *
      smoothstep(-0.2, 0.75, dot(-lDir, n) * 0.5 + 0.5);
    color += vec3<f32>(1.45, 0.14, 0.03) * earBackGlow * 1.2;
  }

  let mapped = acesFilm(color * scene.keyDir.w);
  let srgb = pow(mapped, vec3<f32>(1.0 / 2.2));
  return vec4<f32>(srgb, 1.0);
}
