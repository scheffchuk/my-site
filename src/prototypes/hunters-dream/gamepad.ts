export type GamepadFamily = "playstation" | "xbox" | "nintendo";

export type GamepadLike = {
  readonly id?: string;
  readonly connected?: boolean;
  readonly mapping?: string;
  readonly axes?: readonly number[];
  readonly buttons?: readonly { readonly pressed: boolean; readonly value: number }[];
};

export type GamepadSample = {
  connected: boolean;
  active: boolean;
  family: GamepadFamily;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  vertical: number;
  sprint: boolean;
  confirm: boolean;
  cancel: boolean;
  toggleFly: boolean;
  prevView: boolean;
  nextView: boolean;
  resetView: boolean;
  toggleHints: boolean;
  togglePanel: boolean;
  navX: -1 | 0 | 1;
};

const EMPTY_SAMPLE: GamepadSample = {
  connected: false,
  active: false,
  family: "xbox",
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  vertical: 0,
  sprint: false,
  confirm: false,
  cancel: false,
  toggleFly: false,
  prevView: false,
  nextView: false,
  resetView: false,
  toggleHints: false,
  togglePanel: false,
  navX: 0,
};

export function detectGamepadFamily(id = ""): GamepadFamily {
  const lower = id.toLowerCase();
  if (
    lower.includes("xbox") ||
    lower.includes("xinput") ||
    lower.includes("microsoft") ||
    lower.includes("045e")
  ) {
    return "xbox";
  }
  if (
    lower.includes("dualsense") ||
    lower.includes("dualshock") ||
    lower.includes("playstation") ||
    lower.includes("sony") ||
    lower.includes("054c") ||
    lower.includes("wireless controller")
  ) {
    return "playstation";
  }
  if (
    lower.includes("nintendo") ||
    lower.includes("joy-con") ||
    lower.includes("pro controller") ||
    lower.includes("057e")
  ) {
    return "nintendo";
  }
  return "xbox";
}

export function shapeStick(
  rawX: number,
  rawY: number,
  deadzone = 0.15,
  curve = 0.45,
): { x: number; y: number; magnitude: number } {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const rawMag = Math.hypot(x, y);
  if (rawMag <= deadzone) return { x: 0, y: 0, magnitude: 0 };
  const clamped = Math.min(1, rawMag);
  const t = (clamped - deadzone) / (1 - deadzone);
  const shaped = t * (1 - curve) + t * t * curve;
  const scale = shaped / rawMag;
  return { x: x * scale, y: y * scale, magnitude: shaped };
}

function triggerValue(
  buttons: GamepadLike["buttons"],
  index: number,
  deadzone = 0.08,
) {
  const raw = buttons?.[index]?.value ?? 0;
  if (!Number.isFinite(raw) || raw <= deadzone) return 0;
  return Math.min(1, (raw - deadzone) / (1 - deadzone));
}

function buttonPressed(buttons: GamepadLike["buttons"], index: number) {
  const btn = buttons?.[index];
  return Boolean(btn && (btn.pressed || btn.value > 0.5));
}

export function pickPrimaryGamepad(
  pads: Iterable<GamepadLike | null | undefined>,
): GamepadLike | null {
  let fallback: GamepadLike | null = null;
  for (const pad of pads) {
    if (!pad || pad.connected === false) continue;
    if (pad.mapping === "standard") return pad;
    if (!fallback) fallback = pad;
  }
  return fallback;
}

export function readBrowserGamepads(): readonly (GamepadLike | null)[] {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.getGamepads !== "function"
  ) {
    return [];
  }
  try {
    return navigator.getGamepads() ?? [];
  } catch {
    return [];
  }
}

export function createGamepadTracker() {
  const prevButtons = Array.from({ length: 18 }, () => false);
  let prevNavX: -1 | 0 | 1 = 0;

  function reset() {
    prevButtons.fill(false);
    prevNavX = 0;
  }

  function poll(
    pads: Iterable<GamepadLike | null | undefined> = readBrowserGamepads(),
  ): GamepadSample {
    const pad = pickPrimaryGamepad(pads);
    if (!pad) {
      reset();
      return EMPTY_SAMPLE;
    }

    const axes = pad.axes ?? [];
    const buttons = pad.buttons ?? [];
    const family = detectGamepadFamily(pad.id);

    const left = shapeStick(axes[0] ?? 0, axes[1] ?? 0, 0.15, 0.45);
    const right = shapeStick(axes[2] ?? 0, axes[3] ?? 0, 0.15, 0.65);

    const l2 = triggerValue(buttons, 6);
    const r2 = triggerValue(buttons, 7);
    const vertical = r2 - l2;

    const rising = (index: number) => {
      const now = buttonPressed(buttons, index);
      const fired = now && !prevButtons[index];
      prevButtons[index] = now;
      return fired;
    };

    const confirm = rising(0);
    const cancelEdge = rising(1);
    const toggleFly = rising(3);
    const l1 = rising(4);
    const r1 = rising(5);
    const toggleHints = rising(8);
    const togglePanel = rising(9);
    const l3Held = buttonPressed(buttons, 10);
    prevButtons[10] = l3Held;
    const dpadUp = rising(12);
    const dpadDown = rising(13);
    const dpadLeft = rising(14);
    const dpadRight = rising(15);
    void dpadDown;

    // Bloodborne-style hold Circle/B (or L3) to sprint; tapping Circle/B while
    // stationary (or on a dialog) triggers cancel.
    const circleHeld = prevButtons[1];
    const sprint = (circleHeld || l3Held) && left.magnitude > 0.1;
    const cancel = cancelEdge && !sprint;

    const rawNavX: -1 | 0 | 1 =
      buttonPressed(buttons, 14) || left.x < -0.55
        ? -1
        : buttonPressed(buttons, 15) || left.x > 0.55
          ? 1
          : 0;
    const navX: -1 | 0 | 1 = rawNavX !== prevNavX ? rawNavX : 0;
    prevNavX = rawNavX;

    const anyButton = prevButtons.some(Boolean);
    const active =
      left.magnitude > 0 ||
      right.magnitude > 0 ||
      Math.abs(vertical) > 0 ||
      anyButton;

    return {
      connected: true,
      active,
      family,
      moveX: left.x,
      moveY: left.y,
      lookX: right.x,
      lookY: right.y,
      vertical,
      sprint,
      confirm,
      cancel,
      toggleFly,
      prevView: dpadLeft || l1,
      nextView: dpadRight || r1,
      resetView: dpadUp,
      toggleHints,
      togglePanel,
      navX,
    };
  }

  return { poll, reset };
}

export type GamepadGlyphs = {
  move: string;
  run: string;
  views: string;
  fly: string;
  height: string;
  hide: string;
  look: string;
  confirm: string;
};

export function gamepadGlyphs(family: GamepadFamily): GamepadGlyphs {
  if (family === "playstation") {
    return {
      move: "L",
      run: "○ / L3",
      views: "L1 R1",
      fly: "△",
      height: "L2 R2",
      hide: "Share",
      look: "R",
      confirm: "×",
    };
  }
  if (family === "nintendo") {
    return {
      move: "L",
      run: "A / L3",
      views: "L R",
      fly: "X",
      height: "ZL ZR",
      hide: "−",
      look: "R",
      confirm: "B",
    };
  }
  return {
    move: "L",
    run: "B / L3",
    views: "LB RB",
    fly: "Y",
    height: "LT RT",
    hide: "View",
    look: "R",
    confirm: "A",
  };
}
