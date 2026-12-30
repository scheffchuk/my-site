struct PostUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> u: PostUniforms;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  let p = vec2f(f32((vid << 1u) & 2u), f32(vid & 2u)) * 2.0 - 1.0;
  var out: VsOut;
  out.clipPos = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

fn shoulder(x: f32) -> f32 {
  let t = (x - 0.45) / 0.55;
  return select(0.45 + 0.55 * t * (1.0 + t / 41.6) / (1.0 + t), x, x <= 0.45);
}

fn toe(y: f32) -> f32 {
  return y / (y + 0.006);
}

fn filmTone(c0: vec3f) -> vec3f {
  let W = vec3f(0.2126, 0.7152, 0.0722);
  let c = max(c0, vec3f(1e-6));
  let lum = dot(c, W);
  let u4 = 0.18 * pow(vec4f(c, lum) / 0.18, vec4f(1.35));
  var k = 0.5 * u4.rgb + 0.5 * c * (u4.a / max(lum, 1e-6));
  let y = max(dot(k, W), 1e-6);
  k = max(mix(vec3f(y), k, 1.1), vec3f(0.0));
  return toe(y) * (
    0.35 * vec3f(shoulder(k.x), shoulder(k.y), shoulder(k.z))
    + 0.65 * k * (shoulder(y) / y)
  );
}

fn linearToSrgb(c: vec3f) -> vec3f {
  let k = clamp(c, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(k, vec3f(1.0 / 2.4)) - 0.055, 12.92 * k, k <= vec3f(0.0031308));
}

fn grainHash(p: vec2f, t: f32) -> f32 {
  let q = fract(p * 0.1031 + t * 0.07);
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(hdrTex));
  let texel = 1.0 / max(dim, vec2f(1.0));
  let base = textureSampleLevel(hdrTex, linSamp, in.uv, 0.0).rgb;

  let displayMode = u32(u.params.y);
  if (displayMode == 2u) {
    return vec4f(linearToSrgb(base), 1.0);
  }

  var bloom = vec3f(0.0);
  let offs = array<vec2f, 8>(
    vec2f(2.5, 0.0), vec2f(-2.5, 0.0), vec2f(0.0, 2.5), vec2f(0.0, -2.5),
    vec2f(6.0, 6.0), vec2f(-6.0, 6.0), vec2f(6.0, -6.0), vec2f(-6.0, -6.0)
  );
  for (var i = 0u; i < 8u; i++) {
    bloom += textureSampleLevel(hdrTex, linSamp, clamp(in.uv + offs[i] * texel, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
  }
  bloom *= 0.125;

  let exposed = u.params.x * mix(base, bloom, 0.028);
  var outCol = linearToSrgb(filmTone(exposed));

  let g = (grainHash(in.clipPos.xy, u.params.z) - 0.5) * (1.2 / 255.0);
  outCol = clamp(outCol + vec3f(g), vec3f(0.0), vec3f(1.0));
  return vec4f(outCol, 1.0);
}
