struct PostUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> u: PostUniforms;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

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

fn toneLuma(r: f32) -> f32 {
  var y = clamp(shoulder(0.18 * pow(max(r * r, 1e-6) / 0.18, 1.35)), 1e-6, 1.0);
  y = max(y * toe(y), 0.0031308);
  return 1.055 * pow(y, 1.0 / 2.4) - 0.055;
}

fn linearToSrgb(c: vec3f) -> vec3f {
  let k = clamp(c, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(k, vec3f(1.0 / 2.4)) - 0.055, 12.92 * k, k <= vec3f(0.0031308));
}

fn hash3(p: vec2f, seed: f32) -> vec3f {
  var q = vec3f(p.x, p.y, seed) * vec3f(0.1031, 0.1030, 0.0973);
  q = fract(q);
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

fn organicSpeckle(p: vec2f, seed: f32) -> vec3f {
  let i = floor(p);
  let f = p - i;
  let c00 = hash3(i, seed) - 0.5;
  let c10 = hash3(i + vec2f(1.0, 0.0), seed) - 0.5;
  let c01 = hash3(i + vec2f(0.0, 1.0), seed) - 0.5;
  let c11 = hash3(i + vec2f(1.0, 1.0), seed) - 0.5;
  let mx0 = mix(c00, c10, f.x);
  let mx1 = mix(c01, c11, f.x);
  return mix(mx0, mx1, f.y) * 2.1;
}

fn sampleRootLuma(p: vec2i, dim: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), dim - vec2i(1));
  let h = textureLoad(hdrTex, q, 0).rgb;
  return sqrt(max(u.params.x * dot(h, vec3f(0.2126, 0.7152, 0.0722)), 1e-6));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let dim = vec2i(textureDimensions(hdrTex));
  let p = clamp(vec2i(in.uv * vec2f(dim)), vec2i(0), dim - vec2i(1));
  let sample4 = textureLoad(hdrTex, p, 0);
  let base = sample4.rgb;
  let coc = sample4.a;

  let displayMode = u32(u.params.y);
  if (displayMode == 2u) {
    return vec4f(linearToSrgb(base), 1.0);
  }

  let bloom = textureSampleLevel(bloomTex, linSamp, in.uv, 0.0).rgb;
  let exposed = u.params.x * mix(base, bloom, 0.028);
  var outCol = linearToSrgb(filmTone(exposed));

  if (abs(coc) > 1e-4 && u.params.w > 0.01) {
    let k = exp(-0.5 / 0.81);
    let k2 = k * k;
    let r0 = sampleRootLuma(p, dim);
    let blurLuma = (
      r0
      + k * (
        sampleRootLuma(p + vec2i(1, 0), dim) + sampleRootLuma(p - vec2i(1, 0), dim)
        + sampleRootLuma(p + vec2i(0, 1), dim) + sampleRootLuma(p - vec2i(0, 1), dim)
      )
      + k2 * (
        sampleRootLuma(p + vec2i(1, 1), dim) + sampleRootLuma(p + vec2i(1, -1), dim)
        + sampleRootLuma(p + vec2i(-1, 1), dim) + sampleRootLuma(p + vec2i(-1, -1), dim)
      )
    ) / (1.0 + 4.0 * k + 4.0 * k2);
    var sharpDelta = u.params.w * (1.0 - smoothstep(1.2, 3.0, abs(coc))) * (toneLuma(r0) - toneLuma(blurLuma));
    if (sharpDelta < -0.015) {
      let n1 = abs(textureLoad(hdrTex, clamp(p + vec2i(2, 0), vec2i(0), dim - vec2i(1)), 0).a);
      let n2 = abs(textureLoad(hdrTex, clamp(p - vec2i(2, 0), vec2i(0), dim - vec2i(1)), 0).a);
      let n3 = abs(textureLoad(hdrTex, clamp(p + vec2i(0, 2), vec2i(0), dim - vec2i(1)), 0).a);
      let n4 = abs(textureLoad(hdrTex, clamp(p - vec2i(0, 2), vec2i(0), dim - vec2i(1)), 0).a);
      if (min(min(n1, n2), min(n3, n4)) < 1e-4) {
        sharpDelta = -0.015;
      }
    }
    outCol += vec3f(sharpDelta);
  }

  let scale = min(1.0, 1152.0 / max(f32(dim.y), 1.0));
  let q = (in.clipPos.xy + 0.4) * scale;
  let gLuma = organicSpeckle(q * 0.9, u.params.z * 0.13 + 7.0).x;
  let gChroma = organicSpeckle(q * 0.5, u.params.z * 0.17 + 11.0);
  let grain = ((0.8 - 0.25 * outCol.g) * gLuma + 0.35 * vec3f(gChroma.y, -0.3 * (gChroma.y + gChroma.z), gChroma.z)) / 255.0;
  outCol = clamp(outCol + grain, vec3f(0.0), vec3f(1.0));
  return vec4f(outCol, 1.0);
}
