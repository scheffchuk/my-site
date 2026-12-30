import { SceneUniforms } from "./common.wgsl";

struct Particle {
  posSize: vec4f,
  kindAlpha: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

struct VsOut {
  @builtin(position) clipPos: vec4f,
  @location(0) uv: vec2f,
  @location(1) kindAlpha: vec4f,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) inst: u32,
) -> VsOut {
  let corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
  );
  let c = corners[vid];
  let pt = particles[inst];
  let isWater = pt.kindAlpha.x < 0.5;
  let stretch = select(vec2f(1.0, 1.0), vec2f(0.85, 1.55), isWater);
  let wp = pt.posSize.xyz
    + S.camRight.xyz * (c.x * pt.posSize.w * stretch.x)
    + S.camUp.xyz * (c.y * pt.posSize.w * stretch.y);
  var out: VsOut;
  out.clipPos = S.viewProj * vec4f(wp, 1.0);
  out.uv = c;
  out.kindAlpha = pt.kindAlpha;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4f {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) {
    discard;
  }
  let kind = u32(in.kindAlpha.x + 0.5);
  let alpha = in.kindAlpha.y;
  let r = sqrt(r2);

  if (kind == 0u) {
    let edge = 1.0 - smoothstep(0.62, 1.0, r);
    let hl = smoothstep(0.32, 0.0, length(in.uv - vec2f(-0.28, 0.30)));
    let rim = smoothstep(0.45, 0.92, r) * edge;
    let col = vec3f(0.55, 0.62, 0.70) * (0.35 + 0.65 * rim) + vec3f(2.6, 2.75, 2.95) * hl;
    return vec4f(col, edge * alpha * 0.85);
  }
  if (kind == 1u) {
    let soft = exp(-r2 * 3.0) * (1.0 - smoothstep(0.75, 1.0, r));
    return vec4f(vec3f(0.88, 0.92, 0.98) * 1.25, soft * alpha * 0.88);
  }
  let puff = exp(-r2 * 2.2) * (1.0 - smoothstep(0.65, 1.0, r));
  return vec4f(vec3f(0.78, 0.84, 0.92) * 0.65, puff * alpha * 0.36);
}
