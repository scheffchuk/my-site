struct TaaUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> T: TaaUniforms;
@group(0) @binding(1) var currTex: texture_2d<f32>;
@group(0) @binding(2) var histTex: texture_2d<f32>;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var outTex: texture_storage_2d<rgba16float, write>;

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
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(outTex);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }
  let p = vec2i(id.xy);
  let b = vec2i(dim);
  let cur = textureLoad(currTex, p, 0);

  if (T.params.x >= 0.99) {
    textureStore(outTex, id.xy, cur);
    return;
  }

  var m1 = vec3f(0.0);
  var m2 = vec3f(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let q = clamp(p + vec2i(dx, dy), vec2i(0), b - vec2i(1));
      let s = rgbToYCoCg(textureLoad(currTex, q, 0).rgb);
      m1 += s;
      m2 += s * s;
    }
  }
  m1 /= 9.0;
  let sigma = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0))) * T.params.y;

  let uv = (vec2f(p) + 0.5) / vec2f(dim);
  let hist = textureSampleLevel(histTex, linSamp, uv, 0.0);
  var hY = rgbToYCoCg(hist.rgb) - m1;
  let ratio = abs(hY) / max(sigma, vec3f(1e-4));
  let maxR = max(ratio.x, max(ratio.y, ratio.z));
  if (maxR > 1.0) {
    hY /= maxR;
  }
  let clampedHist = m1 + hY;
  let curY = rgbToYCoCg(cur.rgb);

  let a = T.params.x;
  let wCur = a / (1.0 + max(curY.x, 0.0));
  let wHist = (1.0 - a) / (1.0 + max(clampedHist.x, 0.0));
  let blendedRgb = yCoCgToRgb((wCur * curY + wHist * clampedHist) / max(wCur + wHist, 1e-5));
  let blendedCoc = mix(hist.a, cur.a, max(a, 0.35));

  textureStore(outTex, id.xy, vec4f(blendedRgb, blendedCoc));
}
