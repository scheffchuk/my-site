export const PI: f32 = 3.14159265;

export struct HeadLiveVert {
  posStrain: vec4f,
  normFlush: vec4f,
  uvMeta: vec4f,
  localPos: vec4f,
  tangentU: vec4f,
};

export struct SceneUniforms {
  viewProj: mat4x4f,
  prevViewProj: mat4x4f,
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
  cameraOptics: vec4f,
  jitterParams: vec4f,
  burleyW0: vec4f,
  burleyW1: vec4f,
  burleyW2: vec4f,
  burleyW05: vec4f,
  burleyW10: vec4f,
  burleyW20: vec4f,
  burleyW40: vec4f,
};

export struct ShadowAtlasUniforms {
  viewProj: array<mat4x4f, 8>,
  lightOrigin: array<vec4f, 8>,
  lightFwd: array<vec4f, 8>,
};

export fn edgeK(x: f32) -> f32 {
  let y = abs(x);
  let p = (0.8543985 + (0.4965155 + 0.0145206 * y) * y)
    / (3.4175940 + (4.1616724 + y) * y);
  return select(0.5 * inverseSqrt(max(1.0 - x * x, 1e-7)) - p, p, x > 0.0);
}

export fn edgeN(a: vec3f, b: vec3f, n: vec3f) -> f32 {
  return dot(cross(a, b), n) * edgeK(dot(a, b));
}

struct HorizonClip {
  t: f32,
  enter: vec3f,
  exit: vec3f,
};

fn clipHorizonEdge(
  a: vec3f,
  za: f32,
  b: vec3f,
  zb: f32,
  n: vec3f,
  h: ptr<function, HorizonClip>,
) {
  if (za <= 0.0 && zb <= 0.0) {
    return;
  }
  var p = a;
  var q = b;
  if (za <= 0.0 || zb <= 0.0) {
    let m = normalize(a * abs(zb) + b * abs(za));
    if (za <= 0.0) {
      p = m;
      (*h).enter = m;
    } else {
      q = m;
      (*h).exit = m;
    }
  }
  (*h).t += edgeN(p, q, n);
}

export fn quadCosineIntegral(
  n: vec3f,
  a: vec3f,
  b: vec3f,
  c: vec3f,
  d: vec3f,
) -> f32 {
  let z = vec4f(dot(n, a), dot(n, b), dot(n, c), dot(n, d));
  if (all(z <= vec4f(0.0))) {
    return 0.0;
  }
  if (all(z > vec4f(0.0))) {
    return max(0.0, edgeN(a, b, n) + edgeN(b, c, n) + edgeN(c, d, n) + edgeN(d, a, n));
  }
  var h = HorizonClip(0.0, vec3f(0.0), vec3f(0.0));
  clipHorizonEdge(a, z.x, b, z.y, n, &h);
  clipHorizonEdge(b, z.y, c, z.z, n, &h);
  clipHorizonEdge(c, z.z, d, z.w, n, &h);
  clipHorizonEdge(d, z.w, a, z.x, n, &h);
  return max(0.0, h.t + edgeN(h.exit, h.enter, n));
}

export fn edgeVec(a: vec3f, b: vec3f) -> vec3f {
  return cross(a, b) * edgeK(dot(a, b));
}

export fn softboxDiffuseVec(
  center: vec3f,
  halfU: vec3f,
  halfV: vec3f,
  P: vec3f,
) -> vec3f {
  let m = center - P;
  let u = halfU * 0.86;
  let v = halfV * 0.86;
  let a = normalize(m - u - v);
  let b = normalize(m + u - v);
  let c = normalize(m + u + v);
  let d = normalize(m - u + v);
  return edgeVec(a, b) + edgeVec(b, c) + edgeVec(c, d) + edgeVec(d, a);
}

export fn evalIrradianceVec(eVec: vec3f, N: vec3f) -> f32 {
  let l = length(eVec);
  if (l < 1e-6) {
    return 0.0;
  }
  let z = dot(N, eVec) / l;
  let r = sqrt(min(l, 1.0));
  if (z >= r) {
    return PI * l * z;
  }
  if (z <= -r) {
    return 0.0;
  }
  let u = (z + r) / (2.0 * r);
  let om = 1.0 - u;
  return PI * l * r * u * u * (1.0 - 0.605 * om * om);
}

export fn softboxDiffuseFast(
  center: vec3f,
  halfU: vec3f,
  halfV: vec3f,
  P: vec3f,
  N: vec3f,
) -> f32 {
  let m = center - P;
  let u = halfU * 0.86;
  let v = halfV * 0.86;
  return PI * quadCosineIntegral(
    N,
    normalize(m - u - v),
    normalize(m + u - v),
    normalize(m + u + v),
    normalize(m - u + v),
  );
}

export fn softboxLtcFormFast(
  center: vec3f,
  halfU: vec3f,
  halfV: vec3f,
  P: vec3f,
  M: mat3x3f,
) -> f32 {
  let m = M * (center - P);
  let u = M * (halfU * 0.86);
  let v = M * (halfV * 0.86);
  let a = normalize(m - u - v);
  let b = normalize(m + u - v);
  let c = normalize(m + u + v);
  let d = normalize(m - u + v);
  let vSum = edgeVec(a, b) + edgeVec(b, c) + edgeVec(c, d) + edgeVec(d, a);
  let l = length(vSum);
  if (l < 1e-6) {
    return 0.0;
  }
  let z = vSum.z / l;
  let r = sqrt(min(l, 1.0));
  if (z >= r) {
    return max(0.0, vSum.z);
  }
  if (z <= -r) {
    return 0.0;
  }
  let t = (z + r) / (2.0 * r);
  let om = 1.0 - t;
  return l * r * t * t * (1.0 - 0.605 * om * om);
}

export fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(127.1, 311.7));
  let r = q + dot(q, q + 34.12);
  return fract(r.x * r.y);
}

export fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x),
    mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x),
    u.y,
  );
}

export fn kilIsik(tau: vec2f, nw: f32) -> f32 {
  let e = exp(-1.5 * tau.x / max(nw, 0.15));
  return e + (1.0 - e) * tau.y;
}

export fn kilOrtam(tau: vec2f) -> f32 {
  let k = exp(-1.55 * 0.785 * 1.5 * tau.x);
  return k + (1.0 - k) * tau.y;
}

export fn studioRoomIrradiance(N: vec3f, flashOn: f32) -> vec3f {
  let studioFactor = 1.0 - 0.84 * flashOn;
  let wall = mix(
    vec3f(0.0204, 0.0199, 0.0192),
    vec3f(0.0329, 0.0345, 0.0378),
    smoothstep(0.0, -1.0, N.z),
  );
  return PI * 3.35 * studioFactor * wall;
}

export fn studioBackdrop(S: SceneUniforms, origin: vec3f, rayDir: vec3f) -> vec3f {
  let focusPt = vec3f(0.0, -0.01, 0.05);
  let t = (dot(focusPt - origin, S.camFwd.xyz) + 1.5) / max(dot(rayDir, S.camFwd.xyz), 0.05);
  let q = origin + t * rayDir - focusPt;
  let r = (vec2f(dot(q, S.camRight.xyz), dot(q, S.camUp.xyz)) - vec2f(0.44, -0.144))
    / vec2f(0.74, 0.50);
  let darkCol = vec3f(0.974, 1.0, 1.091) * (0.0142 + 0.0265 * exp(-dot(r, r)));
  let flashDim = 1.0 - 0.82 * S.flashPos.w;
  let baseCol = darkCol * flashDim;
  let coldTint = mix(vec3f(1.0), vec3f(0.90, 0.96, 1.14), S.envParams.z * 0.52);
  let heatTint = mix(vec3f(1.0), vec3f(1.08, 0.97, 0.90), S.envParams.w * 0.42);
  return baseCol * coldTint * heatTint;
}

export fn computeSignedCoC(S: SceneUniforms, worldPos: vec3f) -> f32 {
  let distM = max(dot(worldPos - S.cameraPos.xyz, S.camFwd.xyz), 0.08);
  let focusDist = S.cameraOptics.x;
  let apertureRadius = S.cameraOptics.y;
  let screenH = S.cameraOptics.z;
  let tanHalf = S.cameraPos.w;
  let raw = apertureRadius * (distM - focusDist) / max(distM * focusDist, 0.01) / (2.0 * tanHalf) * screenH;
  let coc = clamp(raw, -18.0, 18.0);
  return select(coc, select(-0.02, 0.02, coc >= 0.0), abs(coc) < 0.02);
}

export fn shadowAtlasUv(lightClip: vec4f, tileIdx: u32) -> vec3f {
  let ndc = lightClip.xyz / lightClip.w;
  let localUv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let tx = f32(tileIdx & 3u);
  let ty = f32(tileIdx >> 2u);
  let atlasUv = (vec2f(tx, ty) + clamp(localUv, vec2f(0.002), vec2f(0.998))) * vec2f(0.25, 0.5);
  return vec3f(atlasUv, ndc.z);
}
