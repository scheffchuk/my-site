struct HeadLiveVert {
  posStrain: vec4f,
  normFlush: vec4f,
  uvMeta: vec4f,
  localPos: vec4f,
};

struct HairStrand {
  rootVIdx: vec4f,
  midRad: vec4f,
  tipPacked: vec4f,
};

struct SceneUniforms {
  viewProj: mat4x4f,
  lightViewProj: mat4x4f,
  headMatrix: mat4x4f,
  cameraPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  ageWeights: vec4f,
  keyCenter: vec4f,
  keyHalfU: vec4f,
  keyHalfV: vec4f,
  keyRad: vec4f,
  fillCenter: vec4f,
  fillHalfU: vec4f,
  fillHalfV: vec4f,
  fillRad: vec4f,
  rimCenter: vec4f,
  rimHalfU: vec4f,
  rimHalfV: vec4f,
  rimRad: vec4f,
  flashPos: vec4f,
  flashDir: vec4f,
  dryerPos: vec4f,
  dryerDir: vec4f,
  skinParams: vec4f,
  envParams: vec4f,
  renderParams: vec4f,
  shirtScale: vec4f,
  shirtOffset: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> liveVerts: array<HeadLiveVert>;
@group(0) @binding(2) var<storage, read> strands: array<HairStrand>;
@group(0) @binding(3) var shadowTex: texture_2d<f32>;
@group(0) @binding(4) var linSamp: sampler;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) tangent: vec3f,
  @location(2) rootNorm: vec3f,
  @location(3) strandUv: vec2f,
  @location(4) hairProps: vec4f,
  @location(5) lightClip: vec4f,
};

const PI: f32 = 3.14159265;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let strandIdx = vid / 12u;
  let localV = vid % 12u;
  let seg = localV / 6u;
  let tri = localV % 6u;

  let st = strands[strandIdx];
  let vIdx = u32(st.rootVIdx.w);
  let packed = st.tipPacked.w;
  let melaninBucket = floor(packed / 1024.0);
  let melanin = melaninBucket / 40.0;
  let rem = packed - melaninBucket * 1024.0;
  let flags = u32(floor(rem));
  let seed = clamp(fract(rem) / 0.95, 0.0, 1.0);

  let tur = flags & 15u;
  let ageBand = (flags >> 4u) & 7u;
  let isGray58 = (flags >> 7u) & 1u;

  let w = S.ageWeights;
  let ageApprox = 8.0 * w.x + 24.0 * w.y + 58.0 * w.z + 90.0 * w.w;

  var visible = 1.0;
  if (ageBand == 1u) {
    let youngKeep = clamp(w.x * 1.15 + w.y * 0.92 + w.z * 0.04, 0.0, 1.0);
    if (seed > youngKeep) {
      visible = 0.0;
    }
  } else if (ageBand == 2u) {
    let beardKeep = S.renderParams.w;
    if (seed > beardKeep) {
      visible = 0.0;
    }
  } else if (tur == 0u && w.w > 0.05) {
    let lv = liveVerts[vIdx];
    let crown = smoothstep(0.055, 0.115, lv.localPos.y) * smoothstep(-0.04, 0.06, lv.localPos.z);
    let thinProb = 1.0 - w.w * (0.28 + 0.56 * crown);
    if (seed > thinProb) {
      visible = 0.0;
    }
  }

  var out: VsOut;
  if (visible < 0.5 || u32(S.renderParams.x) == 1u) {
    out.clipPos = vec4f(2.0, 2.0, 2.0, 1.0);
    out.worldPos = vec3f(0.0);
    out.tangent = vec3f(0.0, 1.0, 0.0);
    out.rootNorm = vec3f(0.0, 0.0, 1.0);
    out.strandUv = vec2f(0.0);
    out.hairProps = vec4f(0.0);
    out.lightClip = vec4f(0.0);
    return out;
  }

  let lv = liveVerts[vIdx];
  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let ageScale = mix(1.0, 0.90, w.x);

  let pRoot = lv.posStrain.xyz + (headRot * st.rootVIdx.xyz) * ageScale;
  let isCrown = smoothstep(0.052, 0.082, lv.localPos.y);
  let youngGrow = 1.0 + (w.x * 0.20 + w.y * 0.14) * select(0.0, isCrown, tur == 0u);
  let lenScale = select(youngGrow, mix(0.75, 1.0, smoothstep(14.0, 32.0, ageApprox)), tur == 1u);
  var pMid = pRoot + (headRot * st.midRad.xyz) * ageScale * lenScale;
  var pTip = pRoot + (headRot * st.tipPacked.xyz) * ageScale * lenScale;

  if (S.dryerPos.w > 0.5) {
    let toH = pRoot - S.dryerPos.xyz;
    let dist = length(toH);
    let cone = smoothstep(0.32, 0.04, dist) * smoothstep(0.15, 0.85, dot(normalize(toH), S.dryerDir.xyz));
    let flutter = 0.65 + 0.35 * sin(S.camUp.w * 28.0 + seed * 40.0 + pRoot.x * 65.0);
    let bendLen = length(st.tipPacked.xyz) * cone * flutter * select(0.9, 0.35, tur == 1u);
    pMid += S.dryerDir.xyz * bendLen * 0.45;
    pTip += S.dryerDir.xyz * bendLen * 1.15;
  }

  let isEnd = select(0u, 1u, tri == 1u || tri == 4u || tri == 5u);
  let side = select(-1.0, 1.0, tri == 2u || tri == 3u || tri == 5u);

  let tParam = (f32(seg) + f32(isEnd)) * 0.5;
  let p0 = select(pMid, pRoot, seg == 0u);
  let p1 = select(pTip, pMid, seg == 0u);
  let pCenter = select(p0, p1, isEnd == 1u);
  let tang = normalize(p1 - p0 + vec3f(1e-7, 0.0, 0.0));

  let viewDir = normalize(S.cameraPos.xyz - pCenter);
  let sideVec = normalize(cross(tang, viewDir) + vec3f(1e-7, 0.0, 0.0));

  let distCam = length(S.cameraPos.xyz - pCenter);
  let minPixelWidth = distCam * S.cameraPos.w * 0.0014;
  let taper = mix(1.0, 0.42, tParam);
  let youthBoost = 1.0 + (w.x * 0.42 + w.y * 0.32) * select(0.0, isCrown, tur == 0u);
  let scalpWidth = mix(1.82, 1.65, w.w) * youthBoost;
  let typeWidth = select(select(scalpWidth, 1.02, tur == 1u), select(1.12, 1.05, tur >= 3u), tur >= 2u);
  let halfWidth = max(st.midRad.w * 1.28 * typeWidth, minPixelWidth * select(1.10 * youthBoost, 0.70, tur != 0u)) * taper;

  let wp = pCenter + sideVec * (side * halfWidth);

  var grayness = 0.0;
  let baseGray58 = select(0.0, 1.0, isGray58 == 1u);
  if (tur == 0u) {
    let midGray = baseGray58 * smoothstep(32.0, 56.0, ageApprox);
    let oldGray = smoothstep(0.08, 0.82, w.w * 1.15 + (seed - 0.5) * 0.35);
    grayness = max(midGray * 0.78, oldGray * w.w);
  } else if (tur == 1u) {
    let midBeard = baseGray58 * smoothstep(36.0, 58.0, ageApprox) * 0.72;
    grayness = mix(midBeard, 0.88, w.w);
  } else if (tur == 2u) {
    let midBrow = select(0.0, 0.55, seed < 0.24 && ageApprox > 48.0);
    grayness = mix(midBrow, 0.78, w.w);
  } else {
    grayness = w.w * 0.25;
  }

  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.worldPos = wp;
  out.tangent = tang;
  out.rootNorm = normalize(lv.normFlush.xyz);
  out.strandUv = vec2f(side * 0.5 + 0.5, tParam);
  out.hairProps = vec4f(melanin, grayness, seed, f32(tur));
  out.lightClip = S.lightViewProj * vec4f(wp, 1.0);
  return out;
}

fn sampleShadow(lightClip: vec4f) -> f32 {
  let ndc = lightClip.xyz / lightClip.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) {
    return 1.0;
  }
  let d = textureSampleLevel(shadowTex, linSamp, uv, 0.0).r;
  return select(0.32, 1.0, ndc.z - 0.003 <= d);
}

fn hairScatter(T: vec3f, V: vec3f, L: vec3f, baseCol: vec3f, gray: f32) -> vec3f {
  let sinTi = dot(T, L);
  let sinTo = dot(T, V);
  let cosTi = sqrt(max(1.0 - sinTi * sinTi, 0.001));
  let cosTo = sqrt(max(1.0 - sinTo * sinTo, 0.001));

  let hR = sinTi + sinTo + 0.085;
  let mR = exp(-(hR * hR) / 0.055);
  let hTRT = sinTi + sinTo - 0.14;
  let mTRT = exp(-(hTRT * hTRT) / 0.14);
  let hTT = sinTi + sinTo - 0.04;
  let mTT = exp(-(hTT * hTT) / 0.09);

  let forward = pow(clamp(dot(-L, V) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  let specR = vec3f(0.045 + 0.045 * gray) * mR * cosTi * cosTo;
  let specTRT = baseCol * (0.18 + 0.14 * gray) * mTRT * cosTi;
  let transTT = baseCol * (0.10 + 0.18 * gray) * mTT * forward;
  let diff = baseCol * (0.44 * cosTi + 0.18);
  return diff + specR + specTRT + transTT;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let T = normalize(in.tangent);
  let N = normalize(in.rootNorm);
  let V = normalize(S.cameraPos.xyz - in.worldPos);
  let t = in.strandUv.y;
  let crossCoord = abs(in.strandUv.x * 2.0 - 1.0);
  let edgeAlpha = 1.0 - smoothstep(0.62, 1.0, crossCoord);
  if (edgeAlpha < 0.05) {
    discard;
  }

  let melanin = in.hairProps.x;
  let gray = in.hairProps.y;
  let seed = in.hairProps.z;
  let tur = u32(in.hairProps.w);
  let w = S.ageWeights;

  let darkBrown = vec3f(0.028, 0.020, 0.014) * (0.72 + 0.55 * (1.0 - clamp(melanin / 2.2, 0.0, 1.0)));
  let youthWarm = mix(darkBrown, vec3f(0.052, 0.035, 0.021), w.x * 0.72);
  let silverMid = mix(vec3f(0.19, 0.182, 0.172), vec3f(0.38, 0.37, 0.35), w.w);
  let silverCol = silverMid * (0.72 + 0.48 * seed);
  var baseCol = mix(youthWarm, silverCol, gray);

  if (tur == 3u || tur == 4u) {
    baseCol *= 0.42;
  } else if (tur == 2u) {
    baseCol = mix(baseCol * 0.80, silverCol * 0.65, gray * 0.72);
  }

  let wetness = S.envParams.x;
  baseCol *= mix(1.0, 0.52, wetness);

  let rootShadow = mix(vec3f(0.32, 0.28, 0.25), vec3f(1.0), smoothstep(0.0, 0.78, t));
  let tuftVar = 0.68 + 0.62 * seed;

  let shadow = sampleShadow(in.lightClip);
  let lKey = normalize(S.keyCenter.xyz - in.worldPos);
  let lFill = normalize(S.fillCenter.xyz - in.worldPos);
  let lRim = normalize(S.rimCenter.xyz - in.worldPos);

  let keyVis = max(dot(N, lKey) * 0.72 + 0.28, 0.06) * shadow;
  let fillVis = max(dot(N, lFill) * 0.65 + 0.35, 0.10);
  let rimVis = max(dot(N, lRim) * 0.6 + 0.4, 0.12);

  var col = S.keyRad.rgb * 0.26 * keyVis * hairScatter(T, V, lKey, baseCol, gray)
    + S.fillRad.rgb * 0.20 * fillVis * hairScatter(T, V, lFill, baseCol, gray)
    + S.rimRad.rgb * 0.34 * rimVis * hairScatter(T, V, lRim, baseCol, gray);

  if (S.flashPos.w > 0.5) {
    let toF = S.flashPos.xyz - in.worldPos;
    let fDist2 = dot(toF, toF) + 0.048;
    let fL = toF * inverseSqrt(fDist2);
    let spot = smoothstep(0.52, 0.92, dot(-fL, S.flashDir.xyz));
    col += vec3f(1.22, 1.12, 0.98) * spot * hairScatter(T, V, fL, baseCol, gray) * 0.068 / fDist2;
  }

  let amb = vec3f(0.022, 0.021, 0.020) * (1.0 - 0.78 * S.flashPos.w);
  col = (col + baseCol * amb) * rootShadow * tuftVar;

  let alpha = edgeAlpha * mix(0.92, 0.55, t * t) * select(1.0, 0.68, tur == 1u);
  return vec4f(col, alpha);
}
