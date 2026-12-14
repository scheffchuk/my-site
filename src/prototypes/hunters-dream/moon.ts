// The 512px moon has an off-centre, one-bit alpha mask with gaps in its rim.
// Fit the disc to the opaque area and compensate for the non-square sky plane.
export const moon = {
  x: 261 / 512,
  y: 255 / 512,
  radius: 242 / 512,
  aspect: 175.007 / 173.851,
  // Ease only the outer third inward so filtering stays on solid lunar texels.
  inset: 1 - 216 / 242,
} as const;

export const sampleSky = /* glsl */ `
vec4 sampleSky(vec2 uv) {
  if (kind != 2) return texture2D(albedo, uv);
  const vec2 center = vec2(${moon.x}, ${moon.y});
  vec2 offset = uv - center;
  float radius = length(offset * vec2(${moon.aspect}, 1.)) / ${moon.radius};
  float aa = max(.8 * fwidth(radius), .00001);
  float coverage = 1. - smoothstep(1. - aa, 1. + aa, radius);
  float scale = 1. - ${moon.inset} * smoothstep(.67, 1., radius);
  return vec4(texture2D(albedo, center + offset * scale).rgb, coverage);
}`;
