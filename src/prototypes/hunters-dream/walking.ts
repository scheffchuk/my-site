import * as T from "three";
import type { StepEvent } from "./audio";

const { clamp, damp, smoothstep } = T.MathUtils;
const eyeHeight = 1.86;
const maxStep = 0.42;
// Surface order matches the mesh labels in scripts/hunters-dream/nav.py.
// A boot on soft soil or a carpet takes some of the force out of each step.
const firmness = [1, 1, 0.65, 0.52, 0.86, 0.48, 1, 0.78];
const stairs = 6;
const strideVariation = [1, 0.977, 1.021, 1.008, 0.985, 1.015, 0.991];

function cell(x: number, z: number) {
  const i = Math.round((x + 38) * 10);
  const j = Math.round((z + 60) * 10);
  return i < 0 || i >= 1024 || j < 0 || j >= 1024 ? -1 : j * 1024 + i;
}

export function walkingFov(aspect: number) {
  // Keep the long side wide on a phone, without stretching the floor on ultrawides.
  return T.MathUtils.radToDeg(
    2 *
      Math.atan(
        Math.min(0.8 / Math.min(1, aspect ** 0.68), 1.5, 1.62 / aspect),
      ),
  );
}

export class Ground {
  heights: Uint16Array = new Uint16Array();
  surfaces: Uint8Array = new Uint8Array();

  height(x: number, z: number) {
    return (this.heights[cell(x, z)] || 0) / 1000;
  }

  material(x: number, z: number) {
    return this.surfaces[cell(x, z)] || 0;
  }

  block(center: T.Vector3, radius: number) {
    const cells = Math.ceil(radius * 10);
    for (let i = -cells; i <= cells; i++) {
      for (let j = -cells; j <= cells; j++) {
        if (i * i + j * j <= (radius * 10) ** 2)
          this.heights[cell(center.x + i / 10, center.z + j / 10)] = 0;
      }
    }
  }

  // Average only the support under the soles. Keep the full-resolution grid
  // for collision so neither a blocked cell nor a ledge becomes a ramp.
  support(x: number, z: number, center: number) {
    let total = 0,
      count = 0;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const h = this.height(x + 0.14 * i, z + 0.14 * j);
        if (Math.abs(h - center) <= 0.29) {
          total += h;
          count++;
        }
      }
    }
    return count ? total / count : center;
  }
}

// Walking starts on open ground, independent of the four authored shots used
// for the benchmark. The first two of those shots sit behind furniture or a curb.
export const trailheads = [
  { x: -0.3, z: -14.6, yaw: -0.49, pitch: -0.06 },
  { x: -15.5, z: 4.2, yaw: -0.635, pitch: 0.16 },
  { x: 48.8, z: 15.7, yaw: 0.56, pitch: 0.115 },
];

// The contact lasts one walking step. A runner spends less of each cycle
// in contact and passes through a brief interval with both soles airborne.
class Foot {
  readonly position = new T.Vector3();
  yaw = 0;
  pitch = 0;
  planted = false;
  private fromY = 0;
  side: number;

  constructor(side: number) {
    this.side = side;
  }

  update(
    ground: Ground,
    p: T.Vector3,
    velocity: T.Vector2,
    yaw: number,
    phase: number,
    stride: number,
    drive: number,
    run: number,
    dt: number,
  ) {
    const t = (phase + (this.side < 0 ? 1 : 0)) % 2;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const speed = Math.max(0.1, velocity.length());
    const across = (velocity.x * cos - velocity.y * sin) / speed;
    const stance = 1 - run * 0.42 - 0.14 * across ** 2;
    const swing = clamp((t - stance) / (2 - stance), 0, 1);
    const arc = Math.sin(swing * Math.PI) * drive;
    const travel = stride * (stance / 2 - t + 2 * smoothstep(swing, 0, 1));
    const step = (drive * clamp(travel, -0.43, 0.43)) / speed;
    // On a sidestep the leading foot opens the stance and the trailing
    // foot closes it. Leave room for both boots at the transfer of weight.
    const width =
      0.122 - 0.033 * drive + drive * Math.abs(across) * stride * stance * 0.5;
    const back = 0.155 + this.side * 0.03 * (1 - drive);
    const x = p.x + back * sin + this.side * width * cos + velocity.x * step;
    const z = p.z + back * cos - this.side * width * sin + velocity.y * step;
    const foot = this.position;
    const down = t <= stance && drive > 0.4;
    const error = Math.hypot(foot.x - x, foot.z - z);
    const hold = this.planted && down && error < 0.115;
    if (this.planted && !down) this.fromY = foot.y;
    this.planted = down;
    const alpha = dt ? 1 - Math.exp(-dt * 49) : 1;
    if (!hold) {
      const reach = dt
        ? Math.min(alpha, ((4.64 + 6 * run) * dt) / Math.max(error, 0.001))
        : 1;
      foot.x += (x - foot.x) * reach;
      foot.z += (z - foot.z) * reach;
      this.yaw = yaw - this.side * (0.14 - drive * 0.07);
    }
    // Pivot the feet when the player changes heading mid-step.
    const room = this.side * ((foot.x - p.x) * cos - (foot.z - p.z) * sin);
    if (room < 0.074) {
      foot.x += this.side * (0.074 - room) * cos;
      foot.z -= this.side * (0.074 - room) * sin;
    }
    // Look ahead to the next tread while the foot is in the air. A riser
    // crossed by the swinging foot must not be treated as a new landing.
    const predict =
      swing > 0
        ? (Math.max(0, stride * (stance * 0.5 + 2 - t) - travel) * drive) /
          speed
        : 0;
    const landX = down ? foot.x : x + velocity.x * predict;
    const landZ = down ? foot.z : z + velocity.y * predict;
    const h = ground.height(landX, landZ);
    const sole = h && Math.abs(h - p.y) < 0.6 ? h : p.y;
    const toe = ground.height(landX - sin * 0.16, landZ - cos * 0.16);
    const slope =
      Math.abs(toe - sole) < 0.24 ? clamp(toe - sole, -0.045, 0.17) : 0;
    const lift = arc * (0.105 + 0.15 * run) * (1 - 0.44 * across ** 2);
    const angle =
      clamp(slope * 5.4, -0.22, 0.3) -
      arc * (0.37 + run * 0.35) * Math.cos(swing * Math.PI);
    this.pitch += (angle - this.pitch) * alpha;
    const landing = sole + Math.max(0, slope - 0.05) + 0.004;
    if (!dt || drive < 0.1) this.fromY = landing;
    const progress =
      swing > 0 ? smoothstep(swing, 0, landing > this.fromY ? 0.74 : 1) : 1;
    const height = this.fromY + (landing - this.fromY) * progress + lift;
    const limit = dt ? (2.35 + 1.3 * run) * dt : Infinity;
    foot.y += clamp((height - foot.y) * alpha, -limit, limit);
  }
}

export class Walker {
  readonly feet = new T.Vector3();
  readonly soles = [new Foot(-1), new Foot(1)];
  private velocity = new T.Vector2();
  private target = new T.Vector2();
  private ground: Ground;
  private floor = 0;
  private floorVelocity = 0;
  private yaw = 0;
  private pitch = 0;
  private turn = 0;
  private lean = 0;
  private tilt = 0;
  private grade = 0;
  private clock = 0;
  private drive = 0;
  private armAxis = 1;
  private run = 0;
  private compression = 0;
  private impact = 0;
  private phase = 0.58;
  private previousSpeed = 0;
  speed = 0;
  onStep?: (event: StepEvent) => void;

  get swing() {
    return Math.cos(this.phase * Math.PI - 0.19) * this.drive * this.armAxis;
  }

  get running() {
    return this.run;
  }

  constructor(ground: Ground) {
    this.ground = ground;
  }

  place(x: number, z: number, yaw: number, pitch: number) {
    let best = Infinity;
    for (let i = -16; i <= 16; i++) {
      for (let j = -16; j <= 16; j++) {
        const d = i * i + j * j;
        if (d >= best) continue;
        const h = this.ground.height(x + i / 10, z + j / 10);
        if (!h) continue;
        best = d;
        this.feet.set(x + i / 10, h, z + j / 10);
      }
    }
    if (!Number.isFinite(best)) return false;
    this.floor = this.ground.support(this.feet.x, this.feet.z, this.feet.y);
    this.floorVelocity = this.turn = this.lean = this.tilt = this.grade = 0;
    this.drive = this.run = this.compression = this.impact = this.clock = 0;
    this.armAxis = 1;
    this.phase = 0.58;
    this.stop();
    this.yaw = yaw;
    this.pitch = pitch;
    for (const foot of this.soles)
      foot.update(
        this.ground,
        this.feet,
        this.velocity,
        yaw,
        this.phase,
        0,
        0,
        0,
        0,
      );
    return true;
  }

  stop() {
    this.velocity.set(0, 0);
    this.speed = this.previousSpeed = 0;
  }

  private advance(dt: number, move: T.Vector2, yaw: number, sprint: boolean) {
    const p = this.feet;
    const x = p.x,
      z = p.z;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const tread = this.ground.material(x, z) === stairs;
    const pace = tread ? (sprint ? 1.94 : 1.02) : sprint ? 3.86 : 1.52;
    const side = move.x * (sprint ? 0.48 : 0.67);
    const back = move.y * (move.y > 0 ? (sprint ? 0.52 : 0.72) : 1);
    const v = this.velocity;
    this.target
      .set(side * cos + back * sin, back * cos - side * sin)
      .multiplyScalar(pace)
      .sub(v)
      .clampLength(0, dt * (move.lengthSq() ? 10 : 14));
    v.add(this.target);

    // Resolve axes separately so the body slides along walls. The camera's
    // lateral motion never feeds back into positioning or distance travelled.
    for (const axis of ["x", "z"] as const) {
      const a = axis === "x" ? "x" : "y";
      const before = p[axis];
      p[axis] += v[a] * dt;
      const h = this.ground.height(p.x, p.z);
      if (!h || Math.abs(h - p.y) > maxStep) {
        p[axis] = before;
        v[a] = 0;
      } else p.y = h;
    }

    const distance = Math.hypot(p.x - x, p.z - z);
    this.speed = distance / dt;
    const lateralSpeed = Math.abs(v.x * cos - v.y * sin);
    const rush = Math.max(
      smoothstep(this.speed, 1.56, 3.7),
      smoothstep(lateralSpeed, 1.17, 1.86),
    );
    this.run = damp(this.run, rush, 8, dt);
    this.drive = damp(this.drive, smoothstep(this.speed, 0.035, 1.25), 14, dt);
    // An impulse filtered by a short critically damped spring. Peak travel
    // occurs 33 ms after contact. Landing never teleports the camera.
    const release = Math.exp(-dt * 30);
    this.impact = (this.impact + this.compression * dt) * release;
    this.compression *= release;
    const step = Math.floor(this.phase);
    const length = tread
      ? 0.42 + 0.2 * smoothstep(this.speed, 1.04, 1.94)
      : 0.43 + 0.32 * Math.min(1, this.speed / 1.52) + 0.56 * rush;
    const sideways = lateralSpeed / Math.max(0.1, this.speed);
    const stride =
      Math.min(length, (0.318 + 0.16 * rush) / Math.max(0.1, sideways)) *
      strideVariation[step % strideVariation.length];
    this.phase += distance / stride;
    for (const foot of this.soles) {
      foot.update(
        this.ground,
        p,
        v,
        this.yaw,
        this.phase,
        stride,
        this.drive,
        this.run,
        dt,
      );
    }
    if (Math.floor(this.phase) > step) {
      const foot = this.soles[step % 2];
      const material = this.ground.material(foot.position.x, foot.position.z);
      const resolved = material || this.ground.material(p.x, p.z);
      const support = firmness[resolved] ?? 1;
      const intensity = Math.min(1, this.speed / 1.1);
      this.compression = 30 * Math.E * support * intensity * (1 + 0.55 * rush);
      this.onStep?.({
        surface: resolved,
        intensity,
        run: rush,
        side: foot.side,
      });
    }
    const desired = this.ground.support(
      p.x + v.x * 0.07,
      p.z + v.y * 0.07,
      p.y,
    );
    // Critically damped suspension follows the slope without copying every
    // 10 cm cell boundary into the image.
    const k = 17;
    const delta = this.floor - desired;
    const change = (this.floorVelocity + k * delta) * dt;
    const decay = Math.exp(-k * dt);
    this.floor = desired + (delta + change) * decay;
    this.floorVelocity = (this.floorVelocity - k * change) * decay;
    this.grade = damp(this.grade, clamp(this.floorVelocity, -0.9, 0.9), 5, dt);
    const forward = -sin * v.x - cos * v.y;
    if (this.speed > 0.03) {
      this.armAxis = damp(this.armAxis, forward / this.speed, 12, dt);
    }
    const acceleration = (forward - this.previousSpeed) / dt;
    this.previousSpeed = forward;
    this.tilt = damp(this.tilt, clamp(acceleration, -13, 13) * 0.0019, 11, dt);
    this.lean = damp(
      this.lean,
      clamp(v.x * cos - v.y * sin, -2, 2) * -0.012,
      7,
      dt,
    );
  }

  update(
    camera: T.PerspectiveCamera,
    dt: number,
    move: T.Vector2,
    yaw: number,
    pitch: number,
    sprint: boolean,
    motion: boolean,
    breathe: boolean,
  ) {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const substep = dt / steps;
    const follow = 1 - Math.exp(-substep * 32);
    const turn = clamp((yaw - this.yaw) * 0.23, -0.026, 0.026);
    this.turn = damp(this.turn, turn, 10, dt);
    if (!motion) this.yaw = yaw;
    for (let i = 0; i < steps && substep > 0; i++) {
      // A fast mouse flick pivots both legs with the mount. Bound the
      // turn rate during a large reversal so the rear boot can swing clear.
      this.yaw += clamp((yaw - this.yaw) * follow, -14 * substep, 14 * substep);
      this.advance(substep, move, yaw, sprint);
    }
    if (breathe) this.clock += dt;
    this.pitch = motion ? damp(this.pitch, pitch, 32, dt) : pitch;
    const phase = Math.PI * this.phase;
    const sway = Math.sin(phase - 0.28);
    const lift = -Math.cos(2 * phase - 0.55);
    const drive = this.drive,
      run = this.run;
    const idle = breathe ? (1 - drive) * Math.sin(this.clock * 1.44) : 0;
    // A heel strike compresses the mount briefly. Transfer weight onto that
    // foot over the next half step, with quieter movement across the shoulders.
    const lateral = drive * (0.036 - run * 0.011) * sway + this.lean * -0.85;
    const vertical =
      drive * (0.024 + run * 0.023) * lift - 0.012 * this.impact + idle * 0.003;
    const ahead = drive * 0.014 * Math.sin(2 * phase) + 0.036 * run;
    const bank = drive * (0.012 + 0.009 * run) * sway + this.lean + this.turn;
    const nod =
      drive * (0.005 + run * 0.005) * Math.sin(2 * phase - 0.6) -
      this.impact * 0.006 +
      this.tilt +
      0.046 * this.grade +
      idle * 0.0014;
    const twist = drive * (0.007 + 0.006 * run) * Math.cos(phase + 0.27);
    camera.position.set(this.feet.x, this.floor + eyeHeight, this.feet.z);
    if (motion) {
      const sin = Math.sin(this.yaw),
        cos = Math.cos(this.yaw);
      camera.position.x += lateral * cos - ahead * sin;
      camera.position.z -= lateral * sin + ahead * cos;
      camera.position.y += vertical;
    }
    camera.rotation.set(
      this.pitch + (motion ? nod : 0),
      this.yaw + (motion ? twist : 0),
      motion ? bank : 0,
      "YXZ",
    );
  }
}
