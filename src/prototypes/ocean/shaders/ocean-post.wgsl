struct PostUniforms {
  // x: postExposure (1.0 when pre-exposed), y: bloomStrength, z: frameIndex, w: vignette
  p: vec4<f32>,
  // x: saturation, y: contrastPower, z: warmth, w: bloomLevels
  q: vec4<f32>,
};

@group(0) @binding(0) var<uniform> post: PostUniforms;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

// Logarithmic highlight compression knee above 1.2 preserves tonal separation
// inside intense solar/lunar glitter paths instead of clipping to a flat white plateau.
const HIGHLIGHT_KNEE: f32 = 1.2;

fn agxContrast(x: vec3<f32>) -> vec3<f32> {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn agx(v: vec3<f32>) -> vec3<f32> {
  let m = mat3x3<f32>(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104,
  );
  let minEv = -12.47393;
  let maxEv = 4.026069;
  var x = m * max(v, vec3<f32>(1e-10));
  x = clamp(log2(x), vec3<f32>(minEv), vec3<f32>(maxEv));
  x = (x - minEv) / (maxEv - minEv);
  return agxContrast(x);
}

fn agxEotf(v: vec3<f32>) -> vec3<f32> {
  let mi = mat3x3<f32>(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116,
  );
  return mi * v;
}

fn agxLook(v: vec3<f32>, sat: f32, power: f32) -> vec3<f32> {
  let l = dot(v, vec3<f32>(0.2126, 0.7152, 0.0722));
  let p = pow(max(v, vec3<f32>(0.0)), vec3<f32>(power));
  return l + sat * (p - l);
}

fn ign(p: vec2<f32>) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2<f32>(0.06711056, 0.00583715))));
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
  let dims = vec2<f32>(textureDimensions(hdrTex));
  let uv = fragPos.xy / max(dims, vec2<f32>(1.0));
  let pc = clamp(vec2<i32>(fragPos.xy), vec2<i32>(0), vec2<i32>(dims) - vec2<i32>(1));
  var c = textureLoad(hdrTex, pc, 0).rgb;

  let b = textureSampleLevel(bloomTex, linearSampler, uv, 0.0).rgb * (1.0 / max(post.q.w, 1.0));
  c = mix(c, b, post.p.y);
  c *= post.p.x;

  // White balance before highlight compression
  c *= vec3<f32>(1.0 + post.q.z, 1.0, 1.0 - post.q.z);

  // Pre-tonemap logarithmic highlight knee keeps glints differentiated above white
  let rawLum = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  if (rawLum > HIGHLIGHT_KNEE) {
    c *= (HIGHLIGHT_KNEE * (1.0 + log(rawLum / HIGHLIGHT_KNEE))) / rawLum;
  }

  // Saturate mid-tones while letting intense highlights roll off naturally toward white
  let lum = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  let midSat = mix(post.q.x, 1.0, smoothstep(0.6, 3.0, lum));
  c = max(mix(vec3<f32>(lum), c, midSat), vec3<f32>(0.0));

  // Subtle photographic vignette
  let d = (uv - 0.5) * vec2<f32>(dims.x / max(dims.y, 1.0), 1.0);
  c *= 1.0 - post.p.w * dot(d, d);

  var o = agx(c);
  o = agxLook(o, 1.0, post.q.y);
  o = agxEotf(o);

  // Triangular IGN dither prevents banding in dark sky gradients
  let n =
    ign(fragPos.xy + post.p.z * 5.588238) +
    ign(fragPos.xy * 1.37 + 17.0 + post.p.z * 3.1) -
    1.0;
  o += n / 255.0;

  return vec4<f32>(clamp(o, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
