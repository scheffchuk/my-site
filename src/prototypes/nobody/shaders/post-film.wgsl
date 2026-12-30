import { hash21 } from "./common.wgsl";

struct PostUniforms {
  params: vec4f,
  dofParams: vec4f,
};

@group(0) @binding(0) var<uniform> u: PostUniforms;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) uv: vec2f,
};

const DOF_DISK: array<vec3f, 20> = array<vec3f, 20>(
  vec3f(0.158114, 0.000000, 0.158114),
  vec3f(-0.201944, 0.184980, 0.273861),
  vec3f(0.030970, -0.352194, 0.353553),
  vec3f(0.244294, 0.339589, 0.418330),
  vec3f(-0.464897, -0.094187, 0.474342),
  vec3f(0.391068, -0.349378, 0.524404),
  vec3f(-0.072816, 0.565418, 0.570088),
  vec3f(-0.347493, -0.504231, 0.612372),
  vec3f(0.625836, 0.182563, 0.651920),
  vec3f(-0.544434, 0.422599, 0.689202),
  vec3f(0.163628, -0.706198, 0.724569),
  vec3f(0.371225, 0.661205, 0.758288),
  vec3f(-0.742082, -0.272606, 0.790569),
  vec3f(0.677474, -0.464789, 0.821584),
  vec3f(-0.273861, 0.806226, 0.851469),
  vec3f(-0.345869, -0.809552, 0.880341),
  vec3f(0.818007, 0.394797, 0.908295),
  vec3f(-0.792919, 0.496265, 0.935414),
  vec3f(0.396472, -0.876248, 0.961769),
  vec3f(0.289919, 0.943899, 0.987421),
);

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
  let s1 = sqrt(y);
  let s2 = sqrt(s1);
  let s3 = sqrt(s2);
  return 0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3;
}

fn linearToSrgb(c: vec3f) -> vec3f {
  let k = clamp(c, vec3f(0.0), vec3f(1.0));
  let s1 = sqrt(k);
  let s2 = sqrt(s1);
  let s3 = sqrt(s2);
  let hi = 0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3;
  return select(hi, 12.92 * k, k <= vec3f(0.0031308));
}

fn hash3(p: vec2f, seed: f32) -> vec3f {
  var q = vec3f(p.x, p.y, seed) * vec3f(0.1031, 0.1030, 0.0973);
  q = fract(q);
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

fn rootLuma(rgb: vec3f) -> f32 {
  return sqrt(max(u.params.x * dot(rgb, vec3f(0.2126, 0.7152, 0.0722)), 1e-6));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let dim = vec2i(textureDimensions(hdrTex));
  let fDim = vec2f(dim);
  let p = clamp(vec2i(in.uv * fDim), vec2i(0), dim - vec2i(1));
  let sample4 = textureLoad(hdrTex, p, 0);
  var base = sample4.rgb;
  let coc = sample4.a;

  let displayMode = u32(u.params.y);
  if (displayMode == 2u) {
    return vec4f(linearToSrgb(base), 1.0);
  }

  let absCoc = abs(coc);
  let r0 = coc * u.dofParams.y;
  let absR0 = abs(r0);
  if (u.dofParams.x > 0.5 && absCoc > 1e-4 && absR0 >= 0.45) {
    let texel = 1.0 / fDim;
    let uv0 = (vec2f(p) + 0.5) * texel;
    let R = min(absR0, 12.0);
    let rot = hash21(vec2f(p) + vec2f(u.dofParams.z * 0.37, 1.7)) * 6.2831853;
    let cRot = cos(rot);
    let sRot = sin(rot);
    let isWide = R > 2.8;
    let tapCount = select(12, 20, isWide);
    let radScale = R * select(1.2909944, 1.0, isWide);

    var accum = base;
    var weightSum = 1.0;
    for (var i = 0; i < tapCount; i++) {
      let tap = DOF_DISK[i];
      let dir = vec2f(tap.x * cRot - tap.y * sRot, tap.x * sRot + tap.y * cRot);
      let rad = tap.z * radScale;
      let sampleUv = clamp(uv0 + dir * radScale * texel, vec2f(0.001), vec2f(0.999));
      let s = textureSampleLevel(hdrTex, linSamp, sampleUv, 0.0);
      let sBg = abs(s.a) < 1e-4;
      let sR = select(abs(s.a) * u.dofParams.y, R, sBg);
      let inFront = s.a < r0 - 0.5;
      let reach = select(min(sR, R), sR, inFront);
      let w = smoothstep(rad - 0.5, rad + 0.85, reach + 0.65);
      accum += s.rgb * w;
      weightSum += w;
    }
    base = accum / max(weightSum, 1e-4);
  }

  let bloom = textureSampleLevel(bloomTex, linSamp, in.uv, 0.0).rgb;
  let exposed = u.params.x * mix(base, bloom, 0.028);
  var outCol = linearToSrgb(filmTone(exposed));

  if (absCoc > 1e-4 && absCoc < 2.6 && u.params.w > 0.01) {
    let texel = 1.0 / fDim;
    let uv0 = (vec2f(p) + 0.5) * texel;
    let off = 0.62 * texel;
    let s0 = textureSampleLevel(hdrTex, linSamp, uv0 + vec2f(-off.x, -off.y), 0.0);
    let s1 = textureSampleLevel(hdrTex, linSamp, uv0 + vec2f(off.x, -off.y), 0.0);
    let s2 = textureSampleLevel(hdrTex, linSamp, uv0 + vec2f(-off.x, off.y), 0.0);
    let s3 = textureSampleLevel(hdrTex, linSamp, uv0 + vec2f(off.x, off.y), 0.0);
    let rl0 = rootLuma(base);
    let blurRgb = base * 0.25 + (s0.rgb + s1.rgb + s2.rgb + s3.rgb) * 0.1875;
    let blurLuma = rootLuma(blurRgb);
    var sharpDelta = u.params.w * (1.0 - smoothstep(1.2, 2.6, absCoc)) * (toneLuma(rl0) - toneLuma(blurLuma));
    if (sharpDelta < -0.015) {
      let minA = min(min(abs(s0.a), abs(s1.a)), min(abs(s2.a), abs(s3.a)));
      if (minA < 1e-3) {
        sharpDelta = -0.015;
      }
    }
    outCol += vec3f(sharpDelta);
  }

  let gChroma = (hash3(in.clipPos.xy, u.params.z * 0.15 + 7.0) - 0.5) * 1.45;
  let gLuma = gChroma.x;
  let grain = ((0.8 - 0.25 * outCol.g) * gLuma + 0.35 * vec3f(gChroma.y, -0.3 * (gChroma.y + gChroma.z), gChroma.z)) / 255.0;
  outCol = clamp(outCol + grain, vec3f(0.0), vec3f(1.0));
  return vec4f(outCol, 1.0);
}
