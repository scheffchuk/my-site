import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { PerspectiveCamera, Vector2 } from "three";
import {
  Ground,
  Walker,
  trailheads,
  walkingFov,
} from "../../src/prototypes/hunters-dream/walking.ts";
import { footstepProfile } from "../../src/prototypes/hunters-dream/audio.ts";
import {
  createDoll,
  dollPosition,
} from "../../src/prototypes/hunters-dream/doll.ts";

const still = new Vector2();
const forward = new Vector2(0, -1);
const data = new URL("../../public/prototypes/hunters-dream/", import.meta.url);
const load = (name) => gunzipSync(readFileSync(new URL(name, data)));
const scene = new Ground();
scene.heights = new Uint16Array(Uint8Array.from(load("ground.bin")).buffer);
scene.surfaces = load("surface.bin");

function floor(material = 1) {
  const ground = new Ground();
  ground.heights = new Uint16Array(1024 ** 2).fill(40000);
  ground.surfaces = new Uint8Array(1024 ** 2).fill(material);
  return ground;
}

function rig(ground, start = { x: 0, z: 0, yaw: 0, pitch: 0 }, fps = 60) {
  const walker = new Walker(ground);
  const camera = new PerspectiveCamera();
  assert.ok(walker.place(start.x, start.z, start.yaw, start.pitch));
  function step(
    move = forward,
    yaw = start.yaw,
    sprint = false,
    motion = true,
  ) {
    walker.update(
      camera,
      1 / fps,
      move,
      yaw,
      start.pitch,
      sprint,
      motion,
      false,
    );
  }
  return { walker, camera, step };
}

test("the walking lens preserves vertical framing on desktop and widens on phones", () => {
  const landscape = walkingFov(16 / 9);
  assert.ok(landscape > 75 && landscape < 80);
  assert.ok(walkingFov(375 / 812) > landscape);
  assert.ok(walkingFov(32 / 9) < landscape);
});

test("walking up to the Doll reveals Talk and leaves room for both bodies", (t) => {
  const ground = new Ground();
  ground.heights = scene.heights.slice();
  ground.surfaces = scene.surfaces;
  ground.block(dollPosition, 0.68);
  const { camera, step } = rig(ground, {
    ...trailheads[1],
    yaw: -0.96,
    pitch: 0.04,
  });
  const states = [];
  const doll = createDoll(t.mock.fn(), (state) => states.push(state));
  for (let i = 0; i < 540; i++) {
    step();
    doll.update(camera);
    if (i === 120) assert.deepEqual(states, []);
  }
  const distance = camera.position.distanceTo(dollPosition);
  assert.ok(distance > 0.58 && distance < 0.95, String(distance));
  assert.deepEqual(states, ["talk"]);
  camera.rotateY(Math.PI);
  doll.update(camera);
  assert.deepEqual(states, ["talk", null]);
});

test("Talk respects the portrait field of view, the hedge and the edge of the stairs", () => {
  const aspect = 375 / 812;
  const camera = new PerspectiveCamera(walkingFov(aspect), aspect);
  const states = [];
  const doll = createDoll(
    async () => new ArrayBuffer(0),
    (state) => states.push(state),
  );
  camera.position.copy(dollPosition).z -= 1.5;
  camera.lookAt(dollPosition);
  doll.update(camera);
  camera.position.copy(dollPosition).z += 2.4;
  camera.lookAt(dollPosition);
  camera.rotateY(0.8);
  doll.update(camera);
  assert.deepEqual(states, []);
  camera.lookAt(dollPosition);
  doll.update(camera);
  camera.position.z += 0.3;
  doll.update(camera);
  assert.deepEqual(states, ["talk"]);
  camera.position.z += 0.3;
  doll.update(camera);
  assert.deepEqual(states, ["talk", null]);
});

test("contact transfers between stationary boots at a walking pace", () => {
  const { walker, camera, step } = rig(floor());
  const planted = [];
  let previous;
  for (let i = 0; i < 240; i++) {
    step();
    if (i < 60) continue;
    const foot = walker.soles.find((s) => s.planted);
    assert.ok(foot);
    if (foot.side !== previous?.side) planted.push(foot.side);
    else {
      assert.ok(Math.abs(foot.position.z - previous.z) < 1e-6);
      assert.ok(Math.abs(foot.position.x - previous.x) < 1e-6);
    }
    assert.ok(foot.position.y - 40 < 0.025);
    assert.ok(Math.abs(camera.position.y - 41.86) < 0.04);
    assert.ok(Math.abs(camera.rotation.z) < 0.018);
    previous = { ...foot.position, side: foot.side };
  }
  assert.ok(planted.length >= 6 && planted.length <= 8);
  assert.ok(Math.abs(walker.speed - 1.52) < 0.001);
  for (let i = 0; i < 65; i++) step(still);
  assert.equal(walker.speed, 0);
  assert.ok(Math.abs(camera.position.y - 41.86) < 1e-5);
  for (const foot of walker.soles)
    assert.ok(Math.abs(foot.position.y - 40) < 0.005);
});

test("arm swing follows the opposite boot in both directions and quiets during a sidestep", () => {
  const ground = floor();
  for (const move of [forward, new Vector2(0, 1), new Vector2(1, 0)]) {
    const { walker, step } = rig(ground);
    let peaks = 0;
    for (let frame = 0; frame < 180; frame++) {
      step(move);
      if (frame < 60) continue;
      const [left, right] = walker.soles;
      if (move.x) assert.ok(Math.abs(walker.swing) < 0.01);
      if (Math.abs(walker.swing) > 0.78) {
        peaks++;
        assert.ok((left.position.z - right.position.z) * walker.swing > 0);
      }
    }
    if (!move.x) assert.ok(peaks > 0);
  }
});

test("sidesteps, diagonals and quick pivots leave room for both boots", () => {
  const { walker, camera, step } = rig(floor());
  for (const move of [
    new Vector2(-1, 0),
    new Vector2(1, 0),
    new Vector2(1, -1).normalize(),
    forward,
  ]) {
    for (let i = 0; i < 180; i++) {
      step(move, i < 90 ? 0 : 1.45, i > 50);
      const [left, right] = walker.soles;
      const yaw = camera.rotation.y;
      const delta = right.position.clone().sub(left.position);
      assert.ok(delta.x * Math.cos(yaw) - delta.z * Math.sin(yaw) > 0.13);
    }
  }
});

test("a blocked cell or an excessive drop stops the walk and its motion", () => {
  for (const drop of [0, 39500]) {
    const ground = floor();
    ground.heights.fill(drop, 0, 596 * 1024);
    const { walker, camera, step } = rig(ground);
    for (let i = 0; i < 100; i++) step(forward, 0, true);
    assert.ok(walker.feet.z > -0.45 && walker.feet.z < -0.4);
    assert.equal(walker.feet.y, 40);
    const position = camera.position.clone();
    for (let i = 0; i < 60; i++) step(forward, 0, true);
    assert.ok(camera.position.distanceTo(position) < 1e-5);
    assert.ok(!walker.place(999, 999, 0, 0));
    assert.equal(walker.feet.y, 40);
  }
});

test("steady mode removes bob, bank, breathing and turn lag without changing the route", () => {
  const ground = floor();
  const normal = rig(ground),
    steady = rig(ground);
  for (let i = 0; i < 210; i++) {
    const yaw = i / 240;
    normal.step(forward, yaw);
    steady.walker.update(
      steady.camera,
      1 / 60,
      forward,
      yaw,
      -0.19,
      false,
      false,
      true,
    );
    assert.deepEqual(steady.walker.feet, normal.walker.feet);
    assert.equal(steady.camera.position.x, steady.walker.feet.x);
    assert.equal(steady.camera.position.z, steady.walker.feet.z);
    assert.ok(Math.abs(steady.camera.position.y - 41.86) < 1e-6);
    assert.deepEqual(steady.camera.rotation.toArray(), [-0.19, yaw, 0, "YXZ"]);
  }
});

test("soft ground absorbs more of a landing than stone", () => {
  function low(material) {
    const { step, camera } = rig(floor(material));
    let y = Infinity;
    for (let i = 0; i < 150; i++) {
      step();
      y = Math.min(y, camera.position.y);
    }
    return y;
  }
  assert.ok(low(3) > low(1) + 0.003);
});

test("all three first-person starts have clear ground ahead in the exported map", () => {
  for (const start of trailheads) {
    const { walker, step } = rig(scene, start);
    const origin = walker.feet.clone();
    assert.equal(origin.x, start.x);
    assert.equal(origin.z, start.z);
    for (let i = 0; i < 180; i++) step();
    assert.ok(origin.distanceTo(walker.feet) > 4);
  }
});

test("garden stairs lead through the workshop door at different refresh rates", () => {
  let reference;
  for (const hz of [30, 60, 90, 120]) {
    const { walker, camera, step } = rig(
      scene,
      { ...trailheads[1], yaw: -1.115 },
      hz,
    );
    const visited = new Set();
    let lastY;
    for (let i = 0; i < hz * 21.8; i++) {
      const turn = Math.max(0, Math.min(1, (i / hz - 14.6) / 0.69));
      step(forward, -1.115 * (1 - turn));
      const { x, z } = walker.feet;
      visited.add(scene.material(x, z));
      if (lastY) assert.ok(Math.abs(camera.position.y - lastY) * hz < 2.4);
      lastY = camera.position.y;
    }
    assert.ok(
      visited.has(1) && visited.has(6) && visited.has(4) && visited.has(5),
    );
    assert.ok(walker.feet.z < -13 && walker.feet.y > 43);
    reference ??= walker.feet;
    assert.ok(reference.distanceTo(walker.feet) < 0.04);
  }
});

test("gate traversal never drops a swinging boot by a whole stair", () => {
  const { walker, step } = rig(scene, {
    x: -5,
    z: 27.1,
    yaw: -Math.PI / 2,
    pitch: 0,
  });
  for (let i = 0; i < 600; i++) {
    const before = walker.soles.map((s) => s.position.y);
    step();
    walker.soles.forEach((s, j) =>
      assert.ok(Math.abs(s.position.y - before[j]) < 0.041),
    );
  }
  assert.ok(walker.feet.x > 10);
});

test("walking emits alternating surface-aware step events matching audio profiles", () => {
  const { walker, step } = rig(floor(4));
  const events = [];
  walker.onStep = (event) => events.push(event);
  for (let i = 0; i < 120; i++) step();
  assert.ok(events.length >= 3);
  assert.ok(events.every((e) => e.surface === 4 && e.intensity > 0));
  for (let i = 1; i < events.length; i++) {
    assert.equal(events[i].side, -events[i - 1].side);
  }
  const names = [1, 2, 3, 4, 5, 6, 7].map((id) => footstepProfile(id).name);
  assert.deepEqual(names, [
    "stone",
    "earth",
    "grass",
    "wood",
    "carpet",
    "stairs",
    "gravel",
  ]);
  assert.equal(footstepProfile(0).name, "stone");
});
