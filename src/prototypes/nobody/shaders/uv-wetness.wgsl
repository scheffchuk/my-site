import { SceneUniforms, noise2 } from "./common.wgsl";

struct WetUniforms {
  params: vec4f,
};

@group(0) @binding(0) var<uniform> S: SceneUniforms;
@group(0) @binding(1) var<uniform> W: WetUniforms;
@group(0) @binding(2) var uvPosTex: texture_2d<f32>;
@group(0) @binding(3) var uvNormTex: texture_2d<f32>;
@group(0) @binding(4) var prevWetTex: texture_2d<f32>;
@group(0) @binding(5) var nextWetTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var linSamp: sampler;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(nextWetTex);
  if (id.x >= dim.x || id.y >= dim.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  let posData = textureSampleLevel(uvPosTex, linSamp, uv, 0.0);
  if (posData.w <= 0.001) {
    textureStore(nextWetTex, id.xy, vec4f(0.0));
    return;
  }

  let worldPos = posData.xyz;
  let worldNorm = normalize(textureSampleLevel(uvNormTex, linSamp, uv, 0.0).xyz);
  let headRot = mat3x3f(S.headMatrix[0].xyz, S.headMatrix[1].xyz, S.headMatrix[2].xyz);
  let localPos = transpose(headRot) * worldPos;
  let dt = clamp(W.params.x, 0.001, 0.05);
  let timeSec = S.camUp.w;

  let gravSpeed = (0.012 + 0.032 * S.envParams.x) * dt;
  let prev = textureSampleLevel(prevWetTex, linSamp, uv, 0.0);
  let above = textureSampleLevel(
    prevWetTex,
    linSamp,
    clamp(uv + vec2f(0.0, gravSpeed * (0.4 + 1.6 * prev.g)), vec2f(0.002), vec2f(0.998)),
    0.0,
  );

  var film = mix(prev.r, max(prev.r, above.r * 0.992), 0.35);
  var pool = mix(prev.g, above.g * 0.985, 0.42);
  var sweat = prev.a;

  let targetWet = S.envParams.x;
  let splashMask = smoothstep(-0.02, 0.06, localPos.z) * smoothstep(-0.18, -0.02, localPos.y);
  let frontNoise = noise2(uv * vec2f(18.0, 26.0) + vec2f(0.0, timeSec * 0.08));
  if (targetWet > film) {
    let depositRate = select(1.8, 5.5, W.params.y > 0.05);
    let splashBias = mix(1.0, 0.55 + 0.9 * frontNoise, 0.55) * mix(0.45, 1.0, splashMask);
    film = min(1.0, film + (targetWet - film) * min(1.0, dt * depositRate) * splashBias);
    let rivNoise = noise2(vec2f(uv.x * 58.0, uv.y * 14.0 + timeSec * 0.45));
    let rivMask = smoothstep(0.54, 0.84, rivNoise) * splashMask;
    pool = min(1.0, pool + targetWet * rivMask * dt * 2.4);
  } else {
    let evap = (0.08 + 0.06 * S.envParams.w) * dt;
    film = max(targetWet, film - evap);
    pool = max(0.0, pool - evap * 1.45);
  }

  let heat = S.envParams.w;
  let sweatZone = smoothstep(0.45, 0.78, uv.y) * smoothstep(-0.02, 0.07, localPos.z);
  let targetSweat = S.envParams.y * mix(0.38, 1.0, sweatZone);
  sweat = mix(sweat, targetSweat, min(1.0, dt * (0.8 + 1.2 * heat)));

  if (S.dryerPos.w > 0.5) {
    let toP = worldPos - S.dryerPos.xyz;
    let dist = length(toP);
    let cone = smoothstep(0.30, 0.04, dist) * smoothstep(0.25, 0.90, dot(toP / max(dist, 1e-4), S.dryerDir.xyz));
    let facing = smoothstep(-0.1, 0.5, dot(worldNorm, -S.dryerDir.xyz));
    let dryPower = cone * facing * dt * 1.65;
    film = max(0.0, film - dryPower);
    pool = max(0.0, pool - dryPower * 2.2);
    sweat = max(0.0, sweat - dryPower * 1.4);
  }

  let beadFieldA = noise2(vec2f(uv.x * 135.0, uv.y * 92.0 + timeSec * (0.24 * film + 0.06 * sweat)));
  let beadFieldB = noise2(vec2f(uv.x * 290.0 + 13.7, uv.y * 210.0 + timeSec * 0.14));
  let beads = smoothstep(0.56, 0.86, beadFieldA * 0.62 + beadFieldB * 0.38) * clamp(film + sweat * 0.75, 0.0, 1.0);

  textureStore(nextWetTex, id.xy, vec4f(clamp(film, 0.0, 1.0), clamp(pool, 0.0, 1.0), beads, clamp(sweat, 0.0, 1.0)));
}
