// Centered 1024px high-resolution lunar disc with radial limb bleed so mipmaps
// stay crisp and gap-free around the entire rim.
export const moon = {
  x: 0.5,
  y: 0.5,
  radius: 476 / 1024,
  aspect: 1,
  inset: 0,
  // True 3D lunar disc center, tangent basis, and world radius in horizon.glb (world_511).
  center: [-67.608, 363.782, -650.28] as const,
  dirU: [-0.99969, -0.02366, -0.0077] as const,
  dirV: [0.02549, -0.9073, -0.41972] as const,
  worldRadius: 82.172,
} as const;

// Project the lunar quad as an isotropic screen-space circle centered on its
// true 3D sky position so wide first-person FOV never stretches the Moon into
// an oval near the frame corners. Also pre-compensates the subtle walking lens
// barrel warp (0.065 in effects.ts) so the final displayed disc stays 1:1 round.
export const projectMoon = /* glsl */ `
vec2 moonBarrel(vec2 ndc, vec2 lens) {
  float sum = lens.x + lens.y;
  if (sum <= 0.) return ndc;
  float r2 = dot(ndc * ndc, lens);
  return ndc * (1. + .13 * (r2 - sum));
}
vec4 projectMoon(vec4 worldPos, vec2 uv, vec2 lens) {
  const vec3 mCenter = vec3(${moon.center[0]}, ${moon.center[1]}, ${moon.center[2]});
  const vec3 mDirU = vec3(${moon.dirU[0]}, ${moon.dirU[1]}, ${moon.dirU[2]});
  const vec3 mDirV = vec3(${moon.dirV[0]}, ${moon.dirV[1]}, ${moon.dirV[2]});
  vec4 cClip = projectionMatrix * viewMatrix * vec4(mCenter, 1.);
  if (cClip.w <= .001) return projectionMatrix * viewMatrix * worldPos;
  vec2 cNdc = cClip.xy / cClip.w;
  float p00 = projectionMatrix[0][0];
  float p11 = projectionMatrix[1][1];
  float invAspect = p00 / max(.0001, p11);
  // Invert the post-process barrel remap to find the moon center on the final screen.
  vec2 cScr = cNdc;
  if (lens.x + lens.y > 0.) {
    for (int i = 0; i < 4; ++i) {
      cScr += cNdc - moonBarrel(cScr, lens);
    }
  }
  vec4 uClip = projectionMatrix * viewMatrix * vec4(mCenter + mDirU, 1.);
  vec4 vClip = projectionMatrix * viewMatrix * vec4(mCenter + mDirV, 1.);
  vec2 uNdc = uClip.xy / max(.001, uClip.w) - cNdc;
  vec2 vNdc = vClip.xy / max(.001, vClip.w) - cNdc;
  vec2 sU = vec2(uNdc.x / max(.0001, invAspect), uNdc.y);
  float sULen = length(sU);
  sU = sULen > 1.e-6 ? sU / sULen : vec2(-1., 0.);
  vec2 rawSV = vec2(vNdc.x / max(.0001, invAspect), vNdc.y);
  vec2 sV = vec2(-sU.y, sU.x);
  if (dot(sV, rawSV) < 0.) sV = -sV;
  float dist = length(mCenter - cameraPosition);
  // Scale by tangential perspective (1 / cClip.w) and barrel-warp magnification
  // so the Moon's apparent size stays locked to surrounding trees and clouds at
  // every look angle while remaining a 1:1 circle.
  float barrelF = 1. + .13 * (dot(cScr * cScr, lens) - (lens.x + lens.y));
  float depth = max(dist * .45, cClip.w);
  float rY = (${moon.worldRadius * 1.38} / max(1., depth)) * p11 / max(.5, barrelF);
  vec2 offsetUV = (uv - vec2(${moon.x}, ${moon.y})) * vec2(float(${moon.aspect}), 1.) / ${moon.radius};
  vec2 pxOffset = (sU * offsetUV.x + sV * offsetUV.y) * rY;
  vec2 scrNdc = cScr + vec2(pxOffset.x * invAspect, pxOffset.y);
  vec2 frameNdc = moonBarrel(scrNdc, lens);
  return vec4(frameNdc * cClip.w, cClip.z, cClip.w);
}`;

export const sampleSky = /* glsl */ `
vec4 sampleSky(vec2 uv) {
  if (kind == 1) {
    // The Skybox dome UVs in horizon.glb are inset to [0.00977, 1.99023],
    // slicing ~40 px out across the east seam (az ≈ 82.7°). Rescale back to
    // [0, 2] and softly feather across the wrap boundary to hide WebP edge diffs.
    float su = (uv.x - 0.009765625) * 1.00986193;
    vec4 base = texture2D(albedo, vec2(su, uv.y));
    float s = fract(su);
    float dist = min(s, 1. - s);
    if (dist < .01) {
      float mirrorU = su + (s < .5 ? -2. * s : 2. * (1. - s));
      base = mix(base, texture2D(albedo, vec2(mirrorU, uv.y)), .5 * smoothstep(.01, 0., dist));
    }
    return base;
  }
  if (kind != 2) return texture2D(albedo, uv);
  const vec2 center = vec2(${moon.x}, ${moon.y});
  vec2 offset = uv - center;
  float radius = length(offset * vec2(float(${moon.aspect}), 1.)) / ${moon.radius};
  float aa = max(.8 * fwidth(radius), .00001);
  float coverage = 1. - smoothstep(1. - aa, 1. + aa, radius);
  float scale = 1. - float(${moon.inset}) * smoothstep(.67, 1., radius);
  return vec4(texture2D(albedo, center + offset * scale).rgb, coverage);
}`;
