struct TaaUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> T: TaaUniforms;
@group(0) @binding(1) var currTex: texture_2d<f32>;
@group(0) @binding(2) var histTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var outTex: texture_storage_2d<rgba16float, write>;

var<workgroup> tileData: array<vec4f, 100>;
var<workgroup> wgHasFg: atomic<u32>;
var<workgroup> wgFlag: u32;

fn rgbToYCoCg(c: vec3f) -> vec3f {
  let y = 0.25 * c.r + 0.5 * c.g + 0.25 * c.b;
  let co = 0.5 * c.r - 0.5 * c.b;
  let cg = -0.25 * c.r + 0.5 * c.g - 0.25 * c.b;
  return vec3f(y, co, cg);
}

fn yCoCgToRgb(c: vec3f) -> vec3f {
  let tmp = c.x - c.z;
  return max(vec3f(tmp + c.y, c.x + c.z, tmp - c.y), vec3f(0.0));
}

@compute @workgroup_size(8, 8)
fn cs_main(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let dim = textureDimensions(outTex);
  let maxP = vec2i(dim) - vec2i(1);
  let flatIdx = lid.y * 8u + lid.x;

  if (flatIdx == 0u) {
    atomicStore(&wgHasFg, 0u);
  }
  workgroupBarrier();

  let inBounds = id.x < dim.x && id.y < dim.y;
  let p = clamp(vec2i(id.xy), vec2i(0), maxP);
  let selfVal = textureLoad(currTex, p, 0);

  if (T.params.x >= 0.99) {
    if (inBounds) {
      textureStore(outTex, id.xy, selfVal);
    }
    return;
  }

  if (abs(selfVal.a) > 1e-4) {
    atomicStore(&wgHasFg, 1u);
  }
  workgroupBarrier();
  if (flatIdx == 0u) {
    wgFlag = atomicLoad(&wgHasFg);
  }

  if (workgroupUniformLoad(&wgFlag) == 0u) {
    if (inBounds) {
      textureStore(outTex, id.xy, selfVal);
    }
    return;
  }

  let base = vec2i(wid.xy * 8u) - vec2i(1);
  let t0 = flatIdx;
  let c0 = clamp(base + vec2i(i32(t0 % 10u), i32(t0 / 10u)), vec2i(0), maxP);
  tileData[t0] = textureLoad(currTex, c0, 0);

  let t1 = flatIdx + 64u;
  if (t1 < 100u) {
    let c1 = clamp(base + vec2i(i32(t1 % 10u), i32(t1 / 10u)), vec2i(0), maxP);
    tileData[t1] = textureLoad(currTex, c1, 0);
  }
  workgroupBarrier();

  if (!inBounds) {
    return;
  }

  let cx = lid.x + 1u;
  let cy = lid.y + 1u;
  let r0 = (cy - 1u) * 10u + (cx - 1u);
  let r1 = cy * 10u + (cx - 1u);
  let r2 = (cy + 1u) * 10u + (cx - 1u);

  let d1 = tileData[r0 + 1u];
  let d3 = tileData[r1];
  let d4 = selfVal;
  let d5 = tileData[r1 + 2u];
  let d7 = tileData[r2 + 1u];

  let maxCoc = max(abs(d4.a), max(max(abs(d1.a), abs(d7.a)), max(abs(d3.a), abs(d5.a))));
  if (maxCoc < 1e-4) {
    textureStore(outTex, id.xy, d4);
    return;
  }

  let s0 = rgbToYCoCg(tileData[r0].rgb);
  let s1 = rgbToYCoCg(d1.rgb);
  let s2 = rgbToYCoCg(tileData[r0 + 2u].rgb);
  let s3 = rgbToYCoCg(d3.rgb);
  let curY = rgbToYCoCg(d4.rgb);
  let s5 = rgbToYCoCg(d5.rgb);
  let s6 = rgbToYCoCg(tileData[r2].rgb);
  let s7 = rgbToYCoCg(d7.rgb);
  let s8 = rgbToYCoCg(tileData[r2 + 2u].rgb);

  let m1 = (s0 + s1 + s2 + s3 + curY + s5 + s6 + s7 + s8) * (1.0 / 9.0);
  let m2 = (s0 * s0 + s1 * s1 + s2 * s2 + s3 * s3 + curY * curY + s5 * s5 + s6 * s6 + s7 * s7 + s8 * s8) * (1.0 / 9.0);
  let sigma = sqrt(max(m2 - m1 * m1, vec3f(0.0))) * T.params.y;

  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  let hist = textureSampleLevel(histTex, linSamp, uv, 0.0);
  var hY = rgbToYCoCg(hist.rgb) - m1;
  let ratio = abs(hY) / max(sigma, vec3f(1e-4));
  let maxR = max(ratio.x, max(ratio.y, ratio.z));
  if (maxR > 1.0) {
    hY /= maxR;
  }
  let clampedHist = m1 + hY;

  let a = T.params.x;
  let wCur = a / (1.0 + max(curY.x, 0.0));
  let wHist = (1.0 - a) / (1.0 + max(clampedHist.x, 0.0));
  let blendedRgb = yCoCgToRgb((wCur * curY + wHist * clampedHist) / max(wCur + wHist, 1e-5));
  let blendedCoc = mix(hist.a, d4.a, max(a, 0.35));

  textureStore(outTex, id.xy, vec4f(blendedRgb, blendedCoc));
}
