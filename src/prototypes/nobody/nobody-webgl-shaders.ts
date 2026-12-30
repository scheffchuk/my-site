const FILM_GLSL = `
float shoulder(float x) {
  if (x <= 0.45) return x;
  float t = (x - 0.45) / 0.55;
  return 0.45 + 0.55 * t * (1.0 + t / 41.6) / (1.0 + t);
}

vec3 filmTone(vec3 c0, float exposure) {
  vec3 c = max(c0 * exposure, vec3(1e-6));
  vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float lum = dot(c, W);
  vec4 u4 = 0.18 * pow(vec4(c, lum) / 0.18, vec4(1.35));
  vec3 k = 0.5 * u4.rgb + 0.5 * c * (u4.a / max(lum, 1e-6));
  float y = max(dot(k, W), 1e-6);
  k = max(mix(vec3(y), k, 1.1), vec3(0.0));
  float toe = y / (y + 0.006);
  vec3 s = toe * (0.35 * vec3(shoulder(k.x), shoulder(k.y), shoulder(k.z)) + 0.65 * k * (shoulder(y) / y));
  vec3 cl = clamp(s, 0.0, 1.0);
  return mix(12.92 * cl, 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), cl));
}
`;

export const WEBGL_BACKDROP_VS = `
out vec2 vNdc;
void main() {
  vec2 p = position.xy;
  vNdc = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`;

export const WEBGL_BACKDROP_FS = `
precision highp float;
in vec2 vNdc;
out vec4 fragColor;
uniform vec4 uCameraPos;
uniform vec4 uCamRight;
uniform vec4 uCamUp;
uniform vec4 uCamFwd;
uniform vec4 uEnvParams;
uniform vec4 uRenderParams;
uniform float uFlashOn;
${FILM_GLSL}
void main() {
  vec3 dir = normalize(uCamFwd.xyz + uCameraPos.w * (vNdc.x * uCamRight.w * uCamRight.xyz + vNdc.y * uCamUp.xyz));
  vec3 focusPt = vec3(0.0, -0.01, 0.05);
  float t = (dot(focusPt - uCameraPos.xyz, uCamFwd.xyz) + 1.5) / max(dot(dir, uCamFwd.xyz), 0.05);
  vec3 q = uCameraPos.xyz + t * dir - focusPt;
  vec2 r = (vec2(dot(q, uCamRight.xyz), dot(q, uCamUp.xyz)) - vec2(0.44, -0.144)) / vec2(0.74, 0.50);
  vec3 baseCol = vec3(0.974, 1.0, 1.091) * (0.0164 + 0.0309 * exp(-dot(r, r)));
  baseCol *= mix(1.45, 1.0, uCamFwd.w) * (1.0 - 0.80 * uFlashOn);
  baseCol *= mix(vec3(1.0), vec3(0.92, 0.97, 1.12), uEnvParams.z * 0.55);
  baseCol *= mix(vec3(1.0), vec3(1.08, 0.97, 0.90), uEnvParams.w * 0.45);
  fragColor = vec4(filmTone(baseCol, uRenderParams.y), 1.0);
}
`;

export const WEBGL_HEAD_VS = `
in vec3 aDelta8;
in vec3 aDelta24;
in vec3 aDelta90;
in vec3 aDeltaBlink;
in vec3 aNormD8;
in vec3 aNormD24;
in vec3 aNormD90;
in vec4 aMeta;

uniform mat4 uHeadMatrix;
uniform vec4 uAgeWeights;
uniform vec4 uPullAnchor;
uniform vec4 uPullDelta;
uniform vec4 uAnimParams;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;
out vec4 vPhys;
out vec3 vLocalPos;

void main() {
  float w8 = uAgeWeights.x;
  float w24 = uAgeWeights.y;
  float w90 = uAgeWeights.w;
  float blink = clamp(uAnimParams.x, 0.0, 1.0);

  vec3 p = position + w8 * aDelta8 + w24 * aDelta24 + w90 * aDelta90 + blink * aDeltaBlink;
  vec3 n = normalize(normal + w8 * aNormD8 + w24 * aNormD24 + w90 * aNormD90);

  float shoulderF = 1.0 - smoothstep(-0.20, -0.10, p.y);
  p.y += uAnimParams.y * 0.0022 * shoulderF;
  p.z += uAnimParams.y * 0.0018 * shoulderF;
  float underShirt = 1.0 - smoothstep(-0.195, -0.155, p.y);
  p -= n * (0.0032 * underShirt);

  if (uAnimParams.w > 0.05) {
    p.y += sin(uAnimParams.z) * 0.00055 * aMeta.z * uAnimParams.w;
  }

  vec3 wp = (uHeadMatrix * vec4(p, 1.0)).xyz;
  vec3 wn = normalize((uHeadMatrix * vec4(n, 0.0)).xyz);
  float strain = 0.0;
  float flush = 0.0;

  if (uPullAnchor.w > 0.5 || uPullDelta.w > 0.001) {
    vec3 diff = wp - uPullAnchor.xyz;
    float sigma = 0.036;
    float falloff = exp(-dot(diff, diff) / (2.0 * sigma * sigma)) * (0.2 + 0.8 * aMeta.w);
    if (uPullAnchor.w > 0.5) {
      vec3 disp = uPullDelta.xyz * falloff;
      wp += disp;
      strain = clamp(length(uPullDelta.xyz) * 46.0 * falloff, 0.0, 1.0);
      wn = normalize(wn - diff * (dot(disp, wn) * (-falloff / (sigma * sigma)) * 0.14));
    }
    flush = clamp(uPullDelta.w * falloff * 1.4, 0.0, 1.0);
  }

  vWorldPos = wp;
  vWorldNorm = wn;
  vUv = uv;
  vPhys = vec4(strain, flush, aMeta.y, aMeta.x);
  vLocalPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const WEBGL_HEAD_FS = `
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;
in vec4 vPhys;
in vec3 vLocalPos;
out vec4 fragColor;

uniform sampler2D uAlb8;
uniform sampler2D uAlb24;
uniform sampler2D uAlb58;
uniform sampler2D uAlb90;
uniform sampler2D uDet8;
uniform sampler2D uDet24;
uniform sampler2D uDet58;
uniform sampler2D uDet90;
uniform sampler2D uHairRoot;

uniform vec4 uCameraPos;
uniform vec4 uCamRight;
uniform vec4 uCamUp;
uniform vec4 uCamFwd;
uniform vec4 uAgeWeights;
uniform vec4 uKeyCenter;
uniform vec4 uKeyRad;
uniform vec4 uFillCenter;
uniform vec4 uFillRad;
uniform vec4 uRimCenter;
uniform vec4 uRimRad;
uniform vec4 uFlashPos;
uniform vec4 uFlashDir;
uniform vec4 uSkinParams;
uniform vec4 uEnvParams;
uniform vec4 uRenderParams;

${FILM_GLSL}

const float PI = 3.14159265;

vec3 toLinear(vec3 s) {
  return pow(max(s, vec3(0.0)), vec3(2.2));
}

float ggxSpec(vec3 N, vec3 V, vec3 L, float alpha, float f0) {
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 0.02);
  if (ndl <= 0.0) return 0.0;
  vec3 H = normalize(L + V);
  float ndh = clamp(dot(N, H), 0.0, 1.0);
  float vdh = clamp(dot(V, H), 0.0, 1.0);
  float a2 = alpha * alpha;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d);
  float G = 0.5 / (ndl * sqrt(a2 + (1.0 - a2) * ndv * ndv) + ndv * sqrt(a2 + (1.0 - a2) * ndl * ndl));
  float om = 1.0 - vdh;
  float om2 = om * om;
  float F = f0 + (1.0 - f0) * om2 * om2 * om;
  return D * G * F * ndl;
}

void main() {
  vec3 N_geo = normalize(vWorldNorm);
  vec3 V = normalize(uCameraPos.xyz - vWorldPos);
  vec4 w = uAgeWeights;
  int displayMode = int(uRenderParams.x + 0.5);

  vec3 alb = vec3(0.0);
  vec4 det = vec4(0.0);
  if (w.x > 0.001) {
    alb += w.x * toLinear(texture(uAlb8, vUv).rgb);
    det += w.x * texture(uDet8, vUv);
  }
  if (w.y > 0.001) {
    alb += w.y * toLinear(texture(uAlb24, vUv).rgb);
    det += w.y * texture(uDet24, vUv);
  }
  if (w.z > 0.001) {
    alb += w.z * toLinear(texture(uAlb58, vUv).rgb);
    det += w.z * texture(uDet58, vUv);
  }
  if (w.w > 0.001) {
    alb += w.w * toLinear(texture(uAlb90, vUv).rgb);
    det += w.w * texture(uDet90, vUv);
  }

  vec3 kok = texture(uHairRoot, vUv).rgb;
  float isLowerFace = 1.0 - smoothstep(0.45, 0.56, vUv.y);
  float kokStrength = mix(mix(0.92, 0.45, w.w), uRenderParams.w * 0.85, isLowerFace);
  alb *= mix(vec3(1.0), kok, kokStrength);

  float youngFull = w.x + w.y * 0.85;
  if (youngFull > 0.01) {
    float crownDist = length(vec2(vLocalPos.x * 1.15, (vLocalPos.y - 0.095) * 1.35));
    float aboveForehead = smoothstep(0.056, 0.088, vLocalPos.y + 0.22 * max(0.0, -vLocalPos.z));
    float sideHair = smoothstep(0.052, 0.072, abs(vLocalPos.x)) * smoothstep(0.010, 0.052, vLocalPos.y) * (1.0 - smoothstep(0.005, 0.045, vLocalPos.z));
    float youngScalp = clamp(max(aboveForehead * (1.0 - smoothstep(0.075, 0.145, crownDist)), sideHair), 0.0, 1.0);
    vec3 hairUnderCol = mix(vec3(0.048, 0.034, 0.024), vec3(0.032, 0.024, 0.018), w.y);
    alb = mix(alb, mix(alb * 0.34, hairUnderCol, 0.62), youngScalp * youngFull * 0.78);
  }

  float mel = uSkinParams.x;
  if (abs(mel - 1.0) > 0.005) {
    alb = pow(max(alb, vec3(1e-4)), vec3(mel * 0.92, mel * 1.02, mel * 1.12));
  }
  float fDelta = uSkinParams.y - 1.0;
  alb *= vec3(1.0 + 0.14 * fDelta, 1.0 - 0.16 * fDelta, 1.0 - 0.20 * fDelta);

  alb = mix(alb, alb * vec3(1.08, 1.10, 1.04) + vec3(0.03), vPhys.x * 0.55);
  alb *= mix(vec3(1.0), vec3(1.18, 0.78, 0.74), vPhys.y * 0.65);

  float coldNose = 1.0 - smoothstep(0.012, 0.075, length(vLocalPos.xy - vec2(0.0, -0.018)));
  alb *= mix(vec3(1.0), vec3(1.12, 0.80, 0.78), coldNose * uEnvParams.z * 0.65);
  alb *= mix(vec3(1.0), vec3(1.10, 0.86, 0.80), uEnvParams.w * 0.42);

  float wetness = uEnvParams.x;
  float sweat = uEnvParams.y;
  float film = clamp(wetness + sweat * 0.65, 0.0, 1.0);
  alb *= 1.0 - 0.12 * wetness - 0.05 * sweat;

  if (displayMode == 2) {
    vec3 cl = clamp(alb, 0.0, 1.0);
    fragColor = vec4(pow(cl, vec3(1.0 / 2.2)), 1.0);
    return;
  }

  vec2 slope = (det.xy - vec2(0.5)) / 0.45 * uSkinParams.w;
  vec3 dp1 = dFdx(vWorldPos);
  vec3 dp2 = dFdy(vWorldPos);
  vec2 duv1 = dFdx(vUv);
  vec2 duv2 = dFdy(vUv);
  float detUv = duv1.x * duv2.y - duv1.y * duv2.x;
  float invDet = abs(detUv) > 1e-11 ? (1.0 / detUv) : 0.0;
  vec3 tuRaw = (dp1 * duv2.y - dp2 * duv1.y) * invDet;
  vec3 tvRaw = (dp2 * duv1.x - dp1 * duv2.x) * invDet;
  vec3 Tu = length(tuRaw) > 1e-7 ? normalize(tuRaw - N_geo * dot(N_geo, tuRaw)) : vec3(1.0, 0.0, 0.0);
  vec3 Tv = length(tvRaw) > 1e-7 ? normalize(tvRaw - N_geo * dot(N_geo, tvRaw)) : vec3(0.0, 1.0, 0.0);

  vec3 N_det = normalize(N_geo - (slope.x * Tu + slope.y * Tv) * 0.85);
  vec3 N_sp = normalize(N_geo - (slope.x * Tu + slope.y * Tv) * 1.32);

  bool isClay = displayMode == 1;
  vec3 surfAlb = isClay ? vec3(0.42, 0.39, 0.36) : alb;

  vec3 lKey = normalize(uKeyCenter.xyz - vWorldPos);
  vec3 lFill = normalize(uFillCenter.xyz - vWorldPos);
  vec3 lRim = normalize(uRimCenter.xyz - vWorldPos);

  float rimBlock = 1.0 - smoothstep(0.034, 0.068, vLocalPos.z);
  float sss = isClay ? 0.0 : uSkinParams.z;

  float ndlKeyD = max(dot(N_det, lKey), 0.0);
  float ndlKeyS = max(dot(N_geo, lKey), 0.0);
  float ndlFill = max(dot(N_det, lFill), 0.0);
  float ndlRim = max(dot(N_det, lRim), 0.0) * rimBlock;

  float kScale = uKeyCenter.w / max(dot(uKeyCenter.xyz - vWorldPos, uKeyCenter.xyz - vWorldPos), 0.25) * 0.65;
  float fScale = uFillCenter.w / max(dot(uFillCenter.xyz - vWorldPos, uFillCenter.xyz - vWorldPos), 0.35) * 0.52;
  float rScale = uRimCenter.w / max(dot(uRimCenter.xyz - vWorldPos, uRimCenter.xyz - vWorldPos), 0.25) * 0.72;

  vec3 eKey = uKeyRad.rgb * kScale * mix(vec3(ndlKeyD), vec3(ndlKeyS), vec3(0.55, 0.22, 0.12) * sss);
  vec3 eFill = uFillRad.rgb * fScale * ndlFill;
  vec3 eRim = uRimRad.rgb * rScale * ndlRim;

  float wrapRed = smoothstep(-0.32, 0.42, dot(N_geo, lKey)) * (1.0 - smoothstep(0.02, 0.48, dot(N_geo, lKey)));
  vec3 sssTerm = uKeyRad.rgb * vec3(0.28, 0.065, 0.025) * wrapRed * sss;

  float isEar = smoothstep(0.062, 0.078, abs(vLocalPos.x))
    * smoothstep(-0.048, -0.018, vLocalPos.y)
    * (1.0 - smoothstep(0.022, 0.048, vLocalPos.y));
  float isNoseWing = (1.0 - smoothstep(0.010, 0.022, length(vec2(abs(vLocalPos.x) - 0.015, vLocalPos.y + 0.024))))
    * smoothstep(0.082, 0.102, vLocalPos.z);
  float transMask = max(isEar * vPhys.z, isNoseWing * 0.35);
  vec3 backTrans = (uKeyRad.rgb * max(dot(-N_geo, lKey), 0.0) + uRimRad.rgb * max(dot(-N_geo, lRim), 0.0))
    * vec3(0.82, 0.14, 0.05) * transMask * sss * 0.055;

  vec3 flashDiff = vec3(0.0);
  vec3 flashSpec = vec3(0.0);
  if (uFlashPos.w > 0.5) {
    vec3 toF = uFlashPos.xyz - vWorldPos;
    float fDist = length(toF);
    float d2 = fDist * fDist + 0.038;
    vec3 fL = toF / max(fDist, 1e-4);
    float spot = smoothstep(0.52, 0.92, dot(-fL, uFlashDir.xyz));
    vec3 fRad = vec3(1.22, 1.12, 0.98) * spot * 0.11 / d2;
    flashDiff = fRad * max(dot(N_det, fL), 0.0) * PI;
    float fView = pow(clamp(dot(-fL, V), 0.0, 1.0), 1.4);
    float flashProx = 1.0 - smoothstep(0.06, 0.24, fDist);
    backTrans += vec3(1.35, 0.12, 0.03) * isEar * vPhys.z * sss * flashProx * (0.45 + 1.65 * fView) * max(dot(-N_geo, fL), 0.0) * 0.11 / d2;
    flashSpec = fRad * ggxSpec(N_sp, V, fL, 0.24, 0.04);
  }
  if (isClay) backTrans = vec3(0.0);

  vec3 amb = PI * 6.3 * (1.0 - 0.84 * uFlashPos.w) * mix(vec3(0.0204, 0.0199, 0.0192), vec3(0.0329, 0.0345, 0.0378), 1.0 - smoothstep(-1.0, 0.0, N_geo.z))
    + (w.x * 0.14 + w.y * 0.07) * (1.0 - 0.84 * uFlashPos.w) * vec3(1.08, 0.94, 0.86);
  float rough = clamp(det.b, 0.24, 0.58);
  float oil = clamp(det.a, 0.0, 1.0);
  float aN = clamp(rough * (0.88 - 0.22 * oil), 0.14, 0.52);
  float aB = clamp(rough + 0.16, 0.34, 0.70);
  float f0 = isClay ? 0.022 : 0.028 * (0.78 + 0.44 * oil);

  vec3 spec = uKeyRad.rgb * kScale * mix(ggxSpec(N_det, V, lKey, aB, f0), ggxSpec(N_sp, V, lKey, aN, f0), 0.45)
    + uFillRad.rgb * fScale * ggxSpec(N_det, V, lFill, aB, f0)
    + uRimRad.rgb * rScale * rimBlock * ggxSpec(N_sp, V, lRim, aN, f0)
    + flashSpec;

  if (film > 0.02 && !isClay) {
    float wa = mix(0.11, 0.055, wetness);
    spec = spec * (1.0 - 0.35 * film) + (uKeyRad.rgb * kScale * ggxSpec(N_det, V, lKey, wa, 0.024) + uRimRad.rgb * rScale * rimBlock * ggxSpec(N_det, V, lRim, wa, 0.024)) * film * 1.4;
  }

  vec3 col = (surfAlb / PI) * (eKey + eFill + eRim + flashDiff + amb + sssTerm) + backTrans + spec;

  vec3 bgDir = normalize(vWorldPos - uCameraPos.xyz);
  vec3 focusPt = vec3(0.0, -0.01, 0.05);
  float tb = (dot(focusPt - uCameraPos.xyz, uCamFwd.xyz) + 1.5) / max(dot(bgDir, uCamFwd.xyz), 0.05);
  vec3 qb = uCameraPos.xyz + tb * bgDir - focusPt;
  vec2 rb = (vec2(dot(qb, uCamRight.xyz), dot(qb, uCamUp.xyz)) - vec2(0.44, -0.144)) / vec2(0.74, 0.50);
  vec3 bg = vec3(0.974, 1.0, 1.091) * (0.0164 + 0.0309 * exp(-dot(rb, rb))) * mix(1.45, 1.0, uCamFwd.w) * (1.0 - 0.80 * uFlashPos.w);
  bg *= mix(vec3(1.0), vec3(0.92, 0.97, 1.12), uEnvParams.z * 0.55);
  bg *= mix(vec3(1.0), vec3(1.08, 0.97, 0.90), uEnvParams.w * 0.45);

  float cut = smoothstep(-0.235, -0.185, vWorldPos.y);
  col = mix(bg, col, cut);

  fragColor = vec4(filmTone(col, uRenderParams.y), 1.0);
}
`;

export const WEBGL_EYE_VS = `
uniform mat4 uEyeMatrix;
out vec3 vWorldPos;
out vec3 vLocalPos;
out vec3 vWorldNorm;

void main() {
  vec3 dir = normalize(position);
  float rho = length(dir.xy) * 11.6;
  float cornea = dir.z > 0.0 ? (1.0 - smoothstep(4.8, 6.2, rho)) : 0.0;
  float bulge = 0.92 * cornea * max(0.0, 1.0 - (rho * rho) / (6.3 * 6.3));
  vec3 posM = dir * (11.6 + bulge) * 0.001;
  vec3 wp = (uEyeMatrix * vec4(posM, 1.0)).xyz;
  vec3 cNorm = normalize(vec3(dir.xy * (1.0 + 0.35 * cornea), dir.z));
  vWorldPos = wp;
  vLocalPos = posM * 1000.0;
  vWorldNorm = normalize((uEyeMatrix * vec4(cNorm, 0.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const WEBGL_EYE_FS = `
precision highp float;
in vec3 vWorldPos;
in vec3 vLocalPos;
in vec3 vWorldNorm;
out vec4 fragColor;

uniform sampler2D uIrisTex;
uniform sampler2D uScleraTex;
uniform sampler2D uCausticTex;
uniform mat4 uEyeMatrix;
uniform vec4 uCameraPos;
uniform vec4 uAgeWeights;
uniform vec4 uKeyCenter;
uniform vec4 uKeyHalfU;
uniform vec4 uKeyHalfV;
uniform vec4 uKeyRad;
uniform vec4 uFillCenter;
uniform vec4 uFillRad;
uniform vec4 uEyeParams;
uniform vec4 uRenderParams;
uniform float uFlashOn;

${FILM_GLSL}

const float PI = 3.14159265;

vec3 toLinear(vec3 s) {
  return pow(max(s, vec3(0.0)), vec3(2.2));
}

void main() {
  int displayMode = int(uRenderParams.x + 0.5);
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(uCameraPos.xyz - vWorldPos);
  if (displayMode == 1) {
    vec3 L = normalize(uKeyCenter.xyz - vWorldPos);
    vec3 c = vec3(0.42, 0.39, 0.36) * (0.08 + 0.52 * max(dot(N, L), 0.0));
    fragColor = vec4(filmTone(c, uRenderParams.y), 1.0);
    return;
  }

  float mu = max(dot(N, V), 0.04);
  float g = sqrt(1.336 * 1.336 - 1.0 + mu * mu);
  float fa = (g - mu) / (g + mu);
  float fb = (mu * (g + mu) - 1.0) / (mu * (g - mu) + 1.0);
  float F = 0.5 * fa * fa * (1.0 + fb * fb);

  mat3 invRot = transpose(mat3(uEyeMatrix));
  vec3 localN = normalize(invRot * N);
  vec3 localV = normalize(invRot * V);
  vec3 refr = refract(-localV, localN, 1.0 / 1.336);
  float tIris = max(0.0, (9.4 - vLocalPos.z) / min(refr.z, -0.25));
  vec2 qIris = vLocalPos.xy + refr.xy * tIris;

  float rp = clamp(uEyeParams.x, 0.95, 3.6);
  float rCornea = length(vec2(vLocalPos.x, vLocalPos.y / 0.96));
  float isSclera = vLocalPos.z > 0.0 ? smoothstep(5.55, 6.35, rCornea) : 1.0;

  float rIris = length(vec2(qIris.x, qIris.y / 0.96));
  float ang = fract(atan(qIris.y, qIris.x) / (2.0 * PI) + 1.0);
  float rho = clamp((rIris - rp) / max(5.9 - rp, 0.5), 0.0, 1.0);
  vec4 irisSample = texture(uIrisTex, vec2(ang, rho));
  float pupilMask = smoothstep(rp - 0.14, rp + 0.18, rIris);

  vec3 lKey = normalize(uKeyCenter.xyz - vWorldPos);
  vec3 lKeyLocal = normalize(invRot * lKey);
  float caustic = texture(uCausticTex, clamp(qIris / 12.8 + 0.5, 0.02, 0.98)).r;
  float opp = smoothstep(-0.1, 0.9, -dot(normalize(qIris + vec2(1e-4)), normalize(lKeyLocal.xy + vec2(1e-4))))
    * smoothstep(rp + 0.3, 5.4, rIris);

  float limbal = 1.0 - 0.58 * smoothstep(4.5, 5.65, rIris);
  vec3 irisCol = toLinear(irisSample.rgb) * limbal * mix(0.62, 1.15, irisSample.a);
  float irisLuma = dot(irisCol, vec3(0.2126, 0.7152, 0.0722));
  irisCol = mix(vec3(irisLuma), irisCol, 0.80);
  irisCol = mix(vec3(0.004, 0.004, 0.005), irisCol, pupilMask);

  float arcMm = 11.6 * acos(clamp(vLocalPos.z / max(length(vLocalPos), 1.0), -1.0, 1.0));
  vec2 scUv = clamp(normalize(vLocalPos.xy + vec2(1e-5)) * (arcMm / 36.0) + 0.5, 0.01, 0.99);
  vec3 vein = texture(uScleraTex, scUv).rgb;
  float corner = smoothstep(7.2, 13.8, arcMm);
  vec3 scCol = mix(vec3(0.66, 0.62, 0.58), vec3(0.54, 0.38, 0.35), corner * 0.72);
  scCol *= exp(-vein.r * vec3(0.18, 1.15, 1.10));
  scCol *= mix(vec3(0.62, 0.62, 0.64), vec3(1.0), smoothstep(5.6, 7.6, arcMm));

  float lidShadow = (1.0 - smoothstep(-1.2, 4.2, vLocalPos.y)) * 0.82 + 0.18;
  float ndl = max(dot(N, lKey), 0.0);
  vec3 amb = vec3(0.072, 0.075, 0.080) * (1.0 - 0.78 * uFlashOn);
  vec3 baseEye = mix(
    (irisCol / PI) * (uKeyRad.rgb * (0.14 + 0.48 * ndl + 0.28 * opp * (0.6 + caustic)) + amb),
    (scCol / PI) * (uKeyRad.rgb * (0.10 + 0.46 * ndl) + uFillRad.rgb * 0.22 + amb),
    isSclera
  ) * lidShadow;

  vec3 R = reflect(-V, N);
  vec3 nL = normalize(cross(uKeyHalfV.xyz, uKeyHalfU.xyz));
  float denom = dot(R, nL);
  vec3 catchCol = vec3(0.0);
  if (abs(denom) > 1e-5) {
    float t = dot(uKeyCenter.xyz - vWorldPos, nL) / denom;
    if (t > 0.0) {
      vec3 hit = vWorldPos + R * t - uKeyCenter.xyz;
      vec2 suv = vec2(dot(hit, uKeyHalfU.xyz) / dot(uKeyHalfU.xyz, uKeyHalfU.xyz), dot(hit, uKeyHalfV.xyz) / dot(uKeyHalfV.xyz, uKeyHalfV.xyz));
      float soft = mix(0.08, 0.24, isSclera);
      vec2 edge = 1.0 - smoothstep(vec2(1.0 - soft), vec2(1.0 + soft), abs(suv));
      catchCol = uKeyRad.rgb * 2.45 * edge.x * edge.y;
    }
  }

  vec3 finalCol = baseEye * (1.0 - F * 0.6) + catchCol * F * mix(1.0, 0.32, isSclera) * 2.15;
  fragColor = vec4(filmTone(finalCol, uRenderParams.y), 1.0);
}
`;

export const WEBGL_SHIRT_VS = `
in vec4 aD8Rib;
uniform mat4 uHeadMatrix;
uniform vec4 uShirtScale;
uniform vec4 uShirtOffset;
uniform vec4 uDryerPos;
uniform vec4 uDryerDir;
uniform vec4 uCamUp;
out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;
out float vRib;

void main() {
  vec3 p = position * uShirtScale.xyz + uShirtOffset.xyz + uShirtScale.w * aD8Rib.xyz;
  float chest = 1.0 - smoothstep(-0.26, -0.14, p.y);
  p.y += uShirtOffset.w * 0.0028 * chest;
  p.z += uShirtOffset.w * 0.0026 * chest;
  vec3 n = normalize(normal / uShirtScale.xyz);
  p += n * (0.0024 * (1.0 - smoothstep(-0.175, -0.13, p.y)));
  if (uDryerPos.w > 0.5) {
    vec3 toP = p - uDryerPos.xyz;
    float dist = length(toP);
    float cone = (1.0 - smoothstep(0.04, 0.32, dist)) * smoothstep(0.15, 0.85, dot(normalize(toP + vec3(1e-6)), uDryerDir.xyz));
    float wave = sin(p.x * 52.0 - p.y * 44.0 - uCamUp.w * 26.0) * 0.0026 * cone * chest;
    p += n * wave;
  }
  vWorldPos = (uHeadMatrix * vec4(p, 1.0)).xyz;
  vWorldNorm = normalize((uHeadMatrix * vec4(n, 0.0)).xyz);
  vUv = uv;
  vRib = aD8Rib.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
}
`;

export const WEBGL_SHIRT_FS = `
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;
in float vRib;
out vec4 fragColor;

uniform vec4 uCameraPos;
uniform vec4 uCamRight;
uniform vec4 uCamUp;
uniform vec4 uCamFwd;
uniform vec4 uKeyCenter;
uniform vec4 uKeyRad;
uniform vec4 uRimCenter;
uniform vec4 uRimRad;
uniform vec4 uEnvParams;
uniform vec4 uRenderParams;
uniform float uFlashOn;

${FILM_GLSL}

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(uCameraPos.xyz - vWorldPos);
  vec3 lKey = normalize(uKeyCenter.xyz - vWorldPos);
  vec3 lRim = normalize(uRimCenter.xyz - vWorldPos);

  float rib = sin(vUv.x * (vRib > 0.5 ? 118.0 : 260.0) * 6.2831853);
  float wet = uEnvParams.x * 0.5;
  vec3 alb = vec3(0.0085, 0.0088, 0.0096) * (1.0 + 0.06 * rib) * mix(1.0, 0.45, wet);
  if (int(uRenderParams.x + 0.5) == 1) alb = vec3(0.32, 0.30, 0.28);

  float ndl = max(dot(N, lKey), 0.0);
  float ndr = max(dot(N, lRim), 0.0);
  float sheen = pow(1.0 - max(dot(N, V), 0.04), 3.0);
  vec3 col = alb * (uKeyRad.rgb * ndl * 0.45 + uRimRad.rgb * ndr * 0.45 + vec3(0.05) * (1.0 - 0.78 * uFlashOn))
    + vec3(0.032) * sheen * (0.35 + ndr);

  vec3 bgDir = normalize(vWorldPos - uCameraPos.xyz);
  vec3 focusPt = vec3(0.0, -0.01, 0.05);
  float tb = (dot(focusPt - uCameraPos.xyz, uCamFwd.xyz) + 1.5) / max(dot(bgDir, uCamFwd.xyz), 0.05);
  vec3 qb = uCameraPos.xyz + tb * bgDir - focusPt;
  vec2 rb = (vec2(dot(qb, uCamRight.xyz), dot(qb, uCamUp.xyz)) - vec2(0.44, -0.144)) / vec2(0.74, 0.50);
  vec3 bg = vec3(0.974, 1.0, 1.091) * (0.0164 + 0.0309 * exp(-dot(rb, rb))) * mix(1.45, 1.0, uCamFwd.w) * (1.0 - 0.80 * uFlashOn);
  bg *= mix(vec3(1.0), vec3(0.92, 0.97, 1.12), uEnvParams.z * 0.55);
  bg *= mix(vec3(1.0), vec3(1.08, 0.97, 0.90), uEnvParams.w * 0.45);

  float fade = smoothstep(-0.34, -0.22, vWorldPos.y);
  col = mix(bg, col, fade);
  fragColor = vec4(filmTone(col, uRenderParams.y), 1.0);
}
`;

export const WEBGL_HAIR_VS = `
in vec3 aDelta8;
in vec3 aDelta24;
in vec3 aDelta90;
in vec3 aDeltaBlink;
in vec4 aRootOff;
in vec4 aTipOff;
in vec4 aHairInfo;

uniform mat4 uHeadMatrix;
uniform vec4 uAgeWeights;
uniform vec4 uPullAnchor;
uniform vec4 uPullDelta;
uniform vec4 uAnimParams;
uniform vec4 uDryerPos;
uniform vec4 uDryerDir;
uniform vec4 uCamUp;
uniform vec4 uRenderParams;

out vec3 vWorldPos;
out vec3 vTangent;
out vec4 vHairProps;
out vec2 vHairMeta;

void main() {
  int flags = int(aHairInfo.y + 0.5);
  int tur = flags & 15;
  int ageBand = (flags >> 4) & 7;
  int isGray58 = (flags >> 7) & 1;
  float seed = aHairInfo.z;
  float melanin = aHairInfo.w;

  vec3 p = position
    + uAgeWeights.x * aDelta8
    + uAgeWeights.y * aDelta24
    + uAgeWeights.w * aDelta90
    + clamp(uAnimParams.x, 0.0, 1.0) * aDeltaBlink;

  float shoulderF = 1.0 - smoothstep(-0.20, -0.10, p.y);
  p.y += uAnimParams.y * 0.0022 * shoulderF;
  p.z += uAnimParams.y * 0.0018 * shoulderF;
  if (uAnimParams.w > 0.05) {
    p.y += sin(uAnimParams.z) * 0.00055 * aRootOff.w * uAnimParams.w;
  }

  float keep = 1.0;
  if (ageBand == 1) {
    float youngKeep = clamp(uAgeWeights.x * 1.15 + uAgeWeights.y * 1.0, 0.0, 1.0);
    if (seed > youngKeep) keep = 0.0;
  } else if (ageBand == 2) {
    if (seed > uRenderParams.w) keep = 0.0;
  } else if (tur == 0 && uAgeWeights.w > 0.05) {
    float crown = smoothstep(0.055, 0.115, p.y) * smoothstep(-0.04, 0.06, p.z);
    float thinProb = 1.0 - uAgeWeights.w * (0.28 + 0.56 * crown);
    if (seed > thinProb) keep = 0.0;
  }

  if (keep < 0.5) {
    vWorldPos = vec3(0.0);
    vTangent = vec3(0.0, 1.0, 0.0);
    vHairProps = vec4(0.0);
    vHairMeta = vec2(0.0, 0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 wpAnchor = (uHeadMatrix * vec4(p, 1.0)).xyz;
  if (uPullAnchor.w > 0.5) {
    vec3 diff = wpAnchor - uPullAnchor.xyz;
    float sigma = 0.036;
    float falloff = exp(-dot(diff, diff) / (2.0 * sigma * sigma)) * (0.2 + 0.8 * aTipOff.w);
    wpAnchor += uPullDelta.xyz * falloff;
  }

  mat3 headRot = mat3(uHeadMatrix);
  float ageScale = mix(1.0, 0.90, uAgeWeights.x);
  float ageApprox = 8.0 * uAgeWeights.x + 24.0 * uAgeWeights.y + 58.0 * uAgeWeights.z + 90.0 * uAgeWeights.w;

  vec3 pRoot = wpAnchor + (headRot * aRootOff.xyz) * ageScale;
  float isCrown = smoothstep(0.052, 0.082, p.y);
  float youngGrow = 1.0 + (uAgeWeights.x * 0.20 + uAgeWeights.y * 0.14) * (tur == 0 ? isCrown : 0.0);
  float lenScale = tur == 1 ? mix(0.75, 1.0, smoothstep(14.0, 32.0, ageApprox)) : youngGrow;
  vec3 pTip = pRoot + (headRot * aTipOff.xyz) * ageScale * lenScale;

  if (uDryerPos.w > 0.5) {
    vec3 toH = pRoot - uDryerPos.xyz;
    float dist = length(toH);
    float cone = (1.0 - smoothstep(0.04, 0.32, dist)) * smoothstep(0.15, 0.85, dot(normalize(toH + vec3(1e-6)), uDryerDir.xyz));
    float flutter = 0.65 + 0.35 * sin(uCamUp.w * 28.0 + seed * 40.0 + pRoot.x * 65.0);
    float bendLen = length(aTipOff.xyz) * cone * flutter * (tur == 1 ? 0.35 : 0.9);
    pTip += uDryerDir.xyz * bendLen * 1.15;
  }

  vec3 wp = mix(pRoot, pTip, aHairInfo.x);
  vec3 tang = normalize(pTip - pRoot + vec3(1e-7, 0.0, 0.0));

  float grayness = 0.0;
  float baseGray58 = isGray58 == 1 ? 1.0 : 0.0;
  if (tur == 0) {
    float midGray = baseGray58 * smoothstep(32.0, 56.0, ageApprox);
    float oldGray = smoothstep(0.08, 0.82, uAgeWeights.w * 1.15 + (seed - 0.5) * 0.35);
    grayness = max(midGray * 0.78, oldGray * uAgeWeights.w);
  } else if (tur == 1) {
    float midBeard = baseGray58 * smoothstep(36.0, 58.0, ageApprox) * 0.72;
    grayness = mix(midBeard, 0.88, uAgeWeights.w);
  } else if (tur == 2) {
    float midBrow = (seed < 0.24 && ageApprox > 48.0) ? 0.55 : 0.0;
    grayness = mix(midBrow, 0.78, uAgeWeights.w);
  } else {
    grayness = uAgeWeights.w * 0.25;
  }

  vWorldPos = wp;
  vTangent = tang;
  vHairProps = vec4(melanin, grayness, seed, float(tur));
  vHairMeta = vec2(aHairInfo.x, keep);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

export const WEBGL_HAIR_FS = `
precision highp float;
in vec3 vWorldPos;
in vec3 vTangent;
in vec4 vHairProps;
in vec2 vHairMeta;
out vec4 fragColor;

uniform vec4 uCameraPos;
uniform vec4 uAgeWeights;
uniform vec4 uKeyCenter;
uniform vec4 uKeyRad;
uniform vec4 uRimCenter;
uniform vec4 uRimRad;
uniform vec4 uFlashPos;
uniform vec4 uFlashDir;
uniform vec4 uEnvParams;
uniform vec4 uRenderParams;

${FILM_GLSL}

void main() {
  if (vHairMeta.y < 0.5) discard;
  vec3 T = normalize(vTangent);
  vec3 V = normalize(uCameraPos.xyz - vWorldPos);
  vec3 lKey = normalize(uKeyCenter.xyz - vWorldPos);
  vec3 lRim = normalize(uRimCenter.xyz - vWorldPos);

  float melanin = vHairProps.x;
  float gray = vHairProps.y;
  float seed = vHairProps.z;
  int tur = int(vHairProps.w + 0.5);
  float t = vHairMeta.x;

  vec3 darkBrown = vec3(0.028, 0.020, 0.014) * (0.72 + 0.55 * (1.0 - clamp(melanin / 2.2, 0.0, 1.0)));
  vec3 youthWarm = mix(darkBrown, vec3(0.052, 0.035, 0.021), uAgeWeights.x * 0.72);
  vec3 silverMid = mix(vec3(0.19, 0.182, 0.172), vec3(0.38, 0.37, 0.35), uAgeWeights.w);
  vec3 silverCol = silverMid * (0.72 + 0.48 * seed);
  vec3 baseCol = mix(youthWarm, silverCol, gray);

  if (tur == 3 || tur == 4) {
    baseCol *= 0.42;
  } else if (tur == 2) {
    baseCol = mix(baseCol * 0.80, silverCol * 0.65, gray * 0.72);
  }
  baseCol *= mix(1.0, 0.52, uEnvParams.x);

  float sinK = dot(T, lKey);
  float sinV = dot(T, V);
  float cosK = sqrt(max(1.0 - sinK * sinK, 0.001));
  float hK = sinK + sinV + 0.08;
  float specK = exp(-(hK * hK) / 0.07) * cosK;

  float sinR = dot(T, lRim);
  float cosR = sqrt(max(1.0 - sinR * sinR, 0.001));
  vec3 col = baseCol * (uKeyRad.rgb * (0.18 * cosK + 0.10) + uRimRad.rgb * (0.20 * cosR) + vec3(0.022) * (1.0 - 0.78 * uFlashPos.w))
    + vec3(0.042 + 0.035 * gray) * specK * uKeyRad.rgb;

  if (uFlashPos.w > 0.5) {
    vec3 toF = uFlashPos.xyz - vWorldPos;
    float fDist2 = dot(toF, toF) + 0.048;
    vec3 fL = toF / sqrt(fDist2);
    float spot = smoothstep(0.52, 0.92, dot(-fL, uFlashDir.xyz));
    float sinF = dot(T, fL);
    float cosF = sqrt(max(1.0 - sinF * sinF, 0.001));
    col += vec3(1.22, 1.12, 0.98) * spot * baseCol * (0.45 * cosF + 0.15) * 0.068 / fDist2;
  }

  vec3 rootShadow = mix(vec3(0.32, 0.28, 0.25), vec3(1.0), smoothstep(0.0, 0.78, t));
  col *= rootShadow * (0.68 + 0.62 * seed);

  float alpha = mix(0.86, 0.52, t * t) * (tur == 1 ? 0.68 : 1.0);
  fragColor = vec4(filmTone(col, uRenderParams.y), alpha);
}
`;

export const WEBGL_PARTICLE_VS = `
in float aSize;
in vec2 aInfo;
uniform vec4 uCameraPos;
uniform float uViewportH;
out float vKind;
out float vFade;

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
  float depth = max(-mvPos.z, 0.08);
  gl_PointSize = clamp((aSize / max(depth * uCameraPos.w, 0.04)) * uViewportH, 2.0, 140.0);
  vKind = aInfo.x;
  vFade = aInfo.y;
}
`;

export const WEBGL_PARTICLE_FS = `
precision highp float;
in float vKind;
in float vFade;
out vec4 fragColor;

uniform vec4 uRenderParams;
uniform float uFlashOn;

${FILM_GLSL}

void main() {
  vec2 uv = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0);
  float r = length(uv);
  if (r > 1.0 || vFade < 0.005) discard;

  float flashDim = 1.0 - 0.55 * uFlashOn;
  if (vKind < 0.5) {
    float sphereMask = 1.0 - smoothstep(0.25, 0.92, r);
    float spec = pow(clamp(1.0 - length(uv - vec2(-0.28, 0.32)), 0.0, 1.0), 6.0);
    float rim = smoothstep(0.35, 0.85, r) * sphereMask;
    vec3 col = (vec3(0.38, 0.43, 0.48) * rim * 0.55 + vec3(1.5, 1.52, 1.58) * spec) * flashDim;
    fragColor = vec4(filmTone(col, uRenderParams.y), (0.28 * sphereMask + 0.65 * spec) * vFade);
    return;
  }
  if (vKind < 1.5) {
    float flake = 1.0 - smoothstep(0.15, 1.0, r);
    fragColor = vec4(filmTone(vec3(0.88, 0.92, 0.98) * flashDim, uRenderParams.y), flake * vFade * 0.85);
    return;
  }
  float edge0 = max(1.0 - r * r, 0.0);
  float puff = edge0 * edge0 * exp(-r * r * 2.2);
  fragColor = vec4(filmTone(vec3(0.36, 0.40, 0.45) * flashDim, uRenderParams.y), puff * vFade * 0.14);
}
`;
