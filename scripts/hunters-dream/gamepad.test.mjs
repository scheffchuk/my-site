import assert from "node:assert/strict";
import test from "node:test";
import {
  createGamepadTracker,
  detectGamepadFamily,
  gamepadGlyphs,
  pickPrimaryGamepad,
  shapeStick,
} from "../../src/prototypes/hunters-dream/gamepad.ts";

function pad(overrides = {}) {
  const buttons = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
  }));
  return {
    id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
    connected: true,
    mapping: "standard",
    axes: [0, 0, 0, 0],
    buttons,
    ...overrides,
  };
}

function press(p, ...indices) {
  for (const i of indices) p.buttons[i] = { pressed: true, value: 1 };
  return p;
}

test("detectGamepadFamily identifies PlayStation, Nintendo, and Xbox controllers", () => {
  assert.equal(
    detectGamepadFamily("Sony DualSense Wireless Controller (054c)"),
    "playstation",
  );
  assert.equal(
    detectGamepadFamily("Wireless Controller (STANDARD GAMEPAD)"),
    "playstation",
  );
  assert.equal(
    detectGamepadFamily("Nintendo Switch Pro Controller (057e)"),
    "nintendo",
  );
  assert.equal(
    detectGamepadFamily("Xbox Wireless Controller (STANDARD GAMEPAD)"),
    "xbox",
  );
  assert.equal(gamepadGlyphs("playstation").confirm, "×");
  assert.equal(gamepadGlyphs("xbox").confirm, "A");
  assert.equal(gamepadGlyphs("nintendo").fly, "X");
});

test("shapeStick applies radial deadzone and monotonic smooth curve", () => {
  assert.deepEqual(shapeStick(0.1, -0.1, 0.15), { x: 0, y: 0, magnitude: 0 });
  const half = shapeStick(0.575, 0, 0.15, 0.45);
  assert.ok(half.x > 0.3 && half.x < 0.5);
  assert.equal(half.y, 0);
  const full = shapeStick(1, 0, 0.15, 0.45);
  assert.ok(Math.abs(full.x - 1) < 1e-6);
  const diag = shapeStick(1, 1, 0.15, 0.45);
  assert.ok(Math.abs(diag.magnitude - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);
});

test("pickPrimaryGamepad prefers connected standard-mapped pads", () => {
  const nonStd = pad({ id: "Generic", mapping: "" });
  const std = pad({ id: "Xbox", mapping: "standard" });
  const disconnected = pad({ id: "Off", connected: false });
  assert.equal(pickPrimaryGamepad([disconnected, nonStd, std]), std);
  assert.equal(pickPrimaryGamepad([disconnected, nonStd]), nonStd);
  assert.equal(pickPrimaryGamepad([disconnected]), null);
});

test("createGamepadTracker edge-triggers face/shoulder/dpad actions and separates sprint from cancel", () => {
  const tracker = createGamepadTracker();

  // Idle connected controller
  const idle = tracker.poll([pad()]);
  assert.equal(idle.connected, true);
  assert.equal(idle.active, false);
  assert.equal(idle.family, "playstation");

  // Confirm (Cross/A) fires only on rising edge
  const pConfirm = press(pad(), 0);
  assert.equal(tracker.poll([pConfirm]).confirm, true);
  assert.equal(tracker.poll([pConfirm]).confirm, false);
  assert.equal(tracker.poll([pad()]).confirm, false);

  // Hold Circle/B while moving -> sprint without firing cancel
  const pSprint = press(pad({ axes: [0, -0.9, 0, 0] }), 1);
  const s1 = tracker.poll([pSprint]);
  assert.equal(s1.sprint, true);
  assert.equal(s1.cancel, false);
  assert.ok(s1.moveY < -0.7);

  // Release, then tap Circle/B while stationary -> fires cancel
  tracker.poll([pad()]);
  const sCancel = tracker.poll([press(pad(), 1)]);
  assert.equal(sCancel.cancel, true);
  assert.equal(sCancel.sprint, false);

  // L3 also sprints while moving
  const sL3 = tracker.poll([press(pad({ axes: [0.8, 0, 0, 0] }), 10)]);
  assert.equal(sL3.sprint, true);

  // Fly toggle, view switch, triggers, and HUD toggles
  const pControls = press(pad(), 3, 5, 8, 9, 12);
  pControls.buttons[6] = { pressed: false, value: 0.25 };
  pControls.buttons[7] = { pressed: true, value: 1.0 };
  const sCtrl = tracker.poll([pControls]);
  assert.equal(sCtrl.toggleFly, true);
  assert.equal(sCtrl.nextView, true);
  assert.equal(sCtrl.resetView, true);
  assert.equal(sCtrl.toggleHints, true);
  assert.equal(sCtrl.togglePanel, true);
  assert.ok(sCtrl.vertical > 0.7);

  // Menu horizontal navigation edge-triggers once per tilt
  const navRight = tracker.poll([pad({ axes: [0.85, 0, 0, 0] })]);
  assert.equal(navRight.navX, 1);
  assert.equal(tracker.poll([pad({ axes: [0.85, 0, 0, 0] })]).navX, 0);
  assert.equal(tracker.poll([pad({ axes: [0, 0, 0, 0] })]).navX, 0);
  assert.equal(tracker.poll([pad({ axes: [-0.85, 0, 0, 0] })]).navX, -1);

  // Disconnect resets cleanly
  const disc = tracker.poll([]);
  assert.equal(disc.connected, false);
  assert.equal(disc.active, false);
});
