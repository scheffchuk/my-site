struct ParticleUniforms {
  viewProj: mat4x4<f32>,
  camRight: vec4<f32>,
  camUp: vec4<f32>,
  params: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: ParticleUniforms;
@group(0) @binding(1) var<storage, read> particles: array<vec4<f32>>;

struct VertexOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) quadUv: vec2<f32>,
  @location(1) kind: f32,
  @location(2) alpha: f32,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VertexOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(1.0, 1.0),
    vec2<f32>(-1.0, 1.0),
  );

  let p0 = particles[iid * 2u];
  let p1 = particles[iid * 2u + 1u];
  let corner = corners[vid];

  let worldPos =
    p0.xyz +
    (u.camRight.xyz * corner.x + u.camUp.xyz * corner.y) * p0.w;

  var out: VertexOut;
  out.clipPos = u.viewProj * vec4<f32>(worldPos, 1.0);
  out.quadUv = corner;
  out.kind = p1.x;
  out.alpha = p1.y;
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
  let r = length(in.quadUv);
  if (r > 1.0 || in.alpha <= 0.004) {
    discard;
  }

  var col = vec3<f32>(0.92, 0.96, 1.0);
  var a = 0.0;

  if (in.kind < 0.5) {
    let rim = 1.0 - smoothstep(0.55, 1.0, r);
    let glint = exp(-dot(in.quadUv - vec2<f32>(-0.28, 0.3), in.quadUv - vec2<f32>(-0.28, 0.3)) * 18.0);
    col = mix(vec3<f32>(0.68, 0.80, 0.92), vec3<f32>(1.0, 1.0, 1.0), glint);
    a = rim * (0.45 + glint * 0.55) * in.alpha;
  } else if (in.kind < 1.5) {
    let soft = 1.0 - smoothstep(0.25, 1.0, r);
    col = vec3<f32>(0.92, 0.95, 1.0);
    a = soft * in.alpha;
  } else {
    let puff = pow(max(0.0, 1.0 - r * r), 2.2);
    col = vec3<f32>(0.86, 0.90, 0.96);
    a = puff * in.alpha;
  }

  return vec4<f32>(col * a, a);
}
