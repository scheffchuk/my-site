struct BackdropUniforms {
  params: vec4<f32>,
  flash: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: BackdropUniforms;

struct VertexOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VertexOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  let p = positions[vid];
  var out: VertexOut;
  out.pos = vec4<f32>(p, 0.9999, 1.0);
  out.uv = p * 0.5 + 0.5;
  return out;
}

fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(vec3<f32>(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let isDark = u.params.x;
  let cold = u.params.y;
  let heat = u.params.z;
  let timeSec = u.params.w;

  let centered = (in.uv - vec2<f32>(0.5, 0.48)) * vec2<f32>(1.25, 1.0);
  let dist = length(centered);
  let vignette = smoothstep(0.05, 1.05, dist);

  let darkCenter = vec3<f32>(0.052, 0.054, 0.060);
  let darkEdge = vec3<f32>(0.011, 0.012, 0.015);
  let lightCenter = vec3<f32>(0.78, 0.77, 0.75);
  let lightEdge = vec3<f32>(0.58, 0.57, 0.55);

  let darkBg = mix(darkCenter, darkEdge, vignette);
  let lightBg = mix(lightCenter, lightEdge, vignette);
  var col = mix(lightBg, darkBg, isDark);

  let coldTint = mix(vec3<f32>(0.0, 0.012, 0.028), vec3<f32>(0.0, 0.008, 0.018), isDark);
  let heatTint = mix(vec3<f32>(0.022, 0.010, 0.0), vec3<f32>(0.016, 0.007, 0.0), isDark);
  col += coldTint * cold * (1.0 - vignette * 0.5);
  col += heatTint * heat * (1.0 - vignette * 0.5);

  let flashOn = u.flash.w;
  if (flashOn > 0.01) {
    let flashUv = vec2<f32>(u.flash.x * 0.5 + 0.5, 0.5 - u.flash.y * 0.5);
    let fd = length((in.uv - flashUv) * vec2<f32>(1.4, 1.0));
    let glow = exp(-fd * fd * 9.0) * 0.14 * flashOn;
    col += vec3<f32>(1.0, 0.84, 0.64) * glow;
  }

  let grain = (hash21(in.pos.xy + fract(timeSec * 13.7)) - 0.5) * 0.008;
  col = max(col + grain, vec3<f32>(0.0));
  return vec4<f32>(col, 1.0);
}
