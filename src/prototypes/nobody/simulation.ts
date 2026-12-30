import {
  CAMERA_DEFAULTS,
  clamp,
  computeAgeMetrics,
  computePupilRadiusMm,
  ROOM_TEMP_C,
  smoothstep,
  STUDIO_FLUX_DEFAULT,
} from "./data";
import { LEFT_EYE_CENTER_M, RIGHT_EYE_CENTER_M } from "./geometry";
import type { AgeMetrics, NobodyKnobs, NobodyToolId } from "./types";

export const MAX_PARTICLES = 384;
export const PARTICLE_FLOATS = 8;

interface SimParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 0 | 1 | 2;
  seed: number;
}

export interface SimulationSnapshot {
  timeSec: number;
  yaw: number;
  pitch: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  gazeYaw: number;
  gazePitch: number;
  blink: number;
  squint: number;
  pupilRadiusM: number;
  pullActive: number;
  pullAnchor: readonly [number, number, number];
  pullDelta: readonly [number, number, number];
  pullFlush: number;
  flashlightOn: number;
  flashlightPos: readonly [number, number, number];
  flashlightDir: readonly [number, number, number];
  dryerOn: number;
  dryerPos: readonly [number, number, number];
  dryerDir: readonly [number, number, number];
  wetness: number;
  sweat: number;
  coldFactor: number;
  heatFactor: number;
  shiverPhase: number;
  ageMetrics: AgeMetrics;
  activeParticles: number;
  particleData: Float32Array<ArrayBuffer>;
}

function expApproach(
  current: number,
  target: number,
  tau: number,
  dt: number,
): number {
  const k = 1 - Math.exp(-dt / Math.max(0.001, tau));
  return current + (target - current) * k;
}

export class NobodySimulation {
  yaw: number = CAMERA_DEFAULTS.yaw;
  pitch: number = CAMERA_DEFAULTS.pitch;
  distance: number = CAMERA_DEFAULTS.distance;
  private targetYaw: number = CAMERA_DEFAULTS.yaw;
  private targetPitch: number = CAMERA_DEFAULTS.pitch;
  private targetDistance: number = CAMERA_DEFAULTS.distance;

  private timeSec = 0;
  private headYaw = 0;
  private headPitch = 0;
  private headRoll = 0;
  private gazeYaw = 0;
  private gazePitch = 0;
  private desiredGazeYaw = 0;
  private desiredGazePitch = 0;
  private pointerWorld: [number, number, number] | null = null;
  private lastPointerMoveSec = -10;
  private idleTargetTimer = 1.6;
  private idleGazeOffset: [number, number] = [0, 0];

  private blinkTimer = 2.8;
  private blinkElapsed = -1;
  private blinkValue = 0;
  private winceValue = 0;
  private squintValue = 0;
  private pupilRadiusMm = 1.62;

  private grabActive = false;
  private grabAnchor: [number, number, number] = [0.038, -0.028, 0.088];
  private grabDelta: [number, number, number] = [0, 0, 0];
  private grabTargetDelta: [number, number, number] = [0, 0, 0];
  private grabVel: [number, number, number] = [0, 0, 0];
  private grabFlush = 0;
  private grabStrength = 0;

  private toolPointerActive = false;
  private toolCursorNdc: [number, number] = [0, 0];
  private flashlightPos: [number, number, number] = [0.16, 0.04, 0.24];
  private flashlightDir: [number, number, number] = [-0.5, -0.1, -0.85];
  private dryerPos: [number, number, number] = [0.18, 0.0, 0.22];
  private dryerDir: [number, number, number] = [-0.6, 0.0, -0.8];

  private dynamicWetness = 0;
  private dynamicSweat = 0;
  private splashAccumulator = 0;
  private snowAccumulator = 0;
  private breathPhase = 0;

  private rngState = 0x51a7f31d;
  private particles: SimParticle[] = [];
  private particleData = new Float32Array(MAX_PARTICLES * PARTICLE_FLOATS);

  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) % 100_000) / 100_000;
  }

  resetCamera() {
    this.targetYaw = CAMERA_DEFAULTS.yaw;
    this.targetPitch = CAMERA_DEFAULTS.pitch;
    this.targetDistance = CAMERA_DEFAULTS.distance;
  }

  orbitBy(deltaYaw: number, deltaPitch: number) {
    this.targetYaw = clamp(this.targetYaw + deltaYaw, -0.92, 0.92);
    this.targetPitch = clamp(this.targetPitch + deltaPitch, -0.34, 0.42);
  }

  zoomBy(factor: number) {
    this.targetDistance = clamp(
      this.targetDistance * factor,
      CAMERA_DEFAULTS.minDistance,
      CAMERA_DEFAULTS.maxDistance,
    );
  }

  setPointerLookTarget(
    worldPoint: [number, number, number] | null,
    ndcX: number,
    ndcY: number,
  ) {
    this.pointerWorld = worldPoint;
    this.toolCursorNdc = [clamp(ndcX, -1.2, 1.2), clamp(ndcY, -1.2, 1.2)];
    if (worldPoint) {
      this.lastPointerMoveSec = this.timeSec;
    }
  }

  setToolActive(active: boolean) {
    this.toolPointerActive = active;
  }

  beginFaceGrab(anchor: [number, number, number]) {
    this.grabActive = true;
    this.grabAnchor = [anchor[0], anchor[1], anchor[2]];
    this.grabTargetDelta = [0, 0, 0];
    this.grabStrength = 1;
  }

  updateFaceGrab(delta: [number, number, number], stiffness: number) {
    if (!this.grabActive) return;
    const maxPull = 0.022 / clamp(stiffness, 0.4, 2.0);
    const len = Math.hypot(delta[0], delta[1], delta[2]);
    const scale = len > maxPull ? maxPull / len : 1;
    this.grabTargetDelta = [
      delta[0] * scale,
      delta[1] * scale,
      delta[2] * scale,
    ];
  }

  endFaceGrab() {
    if (!this.grabActive) return;
    const pullMag = Math.hypot(...this.grabDelta);
    if (pullMag > 0.002) {
      this.grabFlush = Math.min(1, this.grabFlush + pullMag * 42);
    }
    this.grabActive = false;
    this.grabTargetDelta = [0, 0, 0];
  }

  triggerSplashBurst(targetPoint?: [number, number, number]) {
    const aim = targetPoint ?? [0, 0.005, 0.095];
    const side = this.rand() < 0.5 ? -1 : 1;
    const origin: [number, number, number] = [
      aim[0] + side * (0.14 + this.rand() * 0.06),
      aim[1] + 0.06 + this.rand() * 0.05,
      0.34,
    ];
    for (let i = 0; i < 42; i++) {
      this.spawnWaterParticle(origin, aim, 0.032);
    }
    this.dynamicWetness = clamp(this.dynamicWetness + 0.34, 0, 1);
    this.winceValue = 1.0;
  }

  private spawnWaterParticle(
    origin: [number, number, number],
    aim: [number, number, number],
    spread: number,
  ) {
    if (this.particles.length >= MAX_PARTICLES) return;
    const dx = aim[0] - origin[0] + (this.rand() - 0.5) * spread;
    const dy = aim[1] - origin[1] + (this.rand() - 0.5) * spread;
    const dz = aim[2] - origin[2] + (this.rand() - 0.5) * spread;
    const speed = 1.35 + this.rand() * 0.75;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.particles.push({
      x: origin[0] + (this.rand() - 0.5) * 0.014,
      y: origin[1] + (this.rand() - 0.5) * 0.014,
      z: origin[2] + (this.rand() - 0.5) * 0.014,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed + 0.14,
      vz: (dz / len) * speed,
      size: 0.0022 + this.rand() * 0.0034,
      life: 0,
      maxLife: 0.45 + this.rand() * 0.45,
      kind: 0,
      seed: this.rand(),
    });
  }

  private spawnSnowflake(initialSpread = false) {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push({
      x: (this.rand() - 0.5) * 0.48,
      y: initialSpread ? -0.14 + this.rand() * 0.34 : 0.18 + this.rand() * 0.05,
      z: -0.06 + this.rand() * 0.32,
      vx: (this.rand() - 0.5) * 0.032,
      vy: -(0.075 + this.rand() * 0.055),
      vz: (this.rand() - 0.5) * 0.018,
      size: 0.0014 + this.rand() * 0.0018,
      life: 0,
      maxLife: 3.6 + this.rand() * 1.8,
      kind: 1,
      seed: this.rand(),
    });
  }

  private spawnBreathPuff() {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push({
      x: (this.rand() - 0.5) * 0.014,
      y: -0.048 + (this.rand() - 0.5) * 0.008,
      z: 0.114,
      vx: (this.rand() - 0.5) * 0.032,
      vy: 0.012 + this.rand() * 0.024,
      vz: 0.095 + this.rand() * 0.055,
      size: 0.014 + this.rand() * 0.012,
      life: 0,
      maxLife: 1.2 + this.rand() * 0.7,
      kind: 2,
      seed: this.rand(),
    });
  }

  step(
    dt: number,
    knobs: NobodyKnobs,
    reducedMotion: boolean,
  ): SimulationSnapshot {
    const safeDt = clamp(dt, 0.001, 0.05);
    if (!reducedMotion) {
      this.timeSec += safeDt;
    }

    this.yaw = expApproach(this.yaw, this.targetYaw, 0.085, safeDt);
    this.pitch = expApproach(this.pitch, this.targetPitch, 0.085, safeDt);
    this.distance = expApproach(
      this.distance,
      this.targetDistance,
      0.09,
      safeDt,
    );

    const ageMetrics = computeAgeMetrics(knobs.age);
    const coldFactor = smoothstep(8, -12, knobs.temperature);
    const heatFactor = smoothstep(26, 43, knobs.temperature);

    const activeTool: NobodyToolId = knobs.tool;
    const isFlashlight = activeTool === "flashlight";
    const isDryer = activeTool === "dryer" && this.toolPointerActive;
    const isWater = activeTool === "water" && this.toolPointerActive;

    const toolX = this.toolCursorNdc[0] * 0.21;
    const toolY = this.toolCursorNdc[1] * 0.19 - 0.01;
    const edgeDepth = smoothstep(0.11, 0.19, Math.abs(toolX));
    const toolZ = 0.24 - edgeDepth * 0.31;

    this.flashlightPos[0] = expApproach(
      this.flashlightPos[0],
      toolX,
      0.06,
      safeDt,
    );
    this.flashlightPos[1] = expApproach(
      this.flashlightPos[1],
      toolY,
      0.06,
      safeDt,
    );
    this.flashlightPos[2] = expApproach(
      this.flashlightPos[2],
      toolZ,
      0.06,
      safeDt,
    );

    const fdx = -this.flashlightPos[0];
    const fdy = 0.005 - this.flashlightPos[1];
    const fdz = 0.02 - this.flashlightPos[2];
    const fLen = Math.hypot(fdx, fdy, fdz) || 1;
    this.flashlightDir = [fdx / fLen, fdy / fLen, fdz / fLen];

    this.dryerPos[0] = expApproach(
      this.dryerPos[0],
      toolX * 1.15,
      0.07,
      safeDt,
    );
    this.dryerPos[1] = expApproach(this.dryerPos[1], toolY, 0.07, safeDt);
    this.dryerPos[2] = expApproach(this.dryerPos[2], 0.24, 0.07, safeDt);
    const ddx = -this.dryerPos[0];
    const ddy = -0.01 - this.dryerPos[1];
    const ddz = 0.05 - this.dryerPos[2];
    const dLen = Math.hypot(ddx, ddy, ddz) || 1;
    this.dryerDir = [ddx / dLen, ddy / dLen, ddz / dLen];

    const trackingLive =
      knobs.gazeTracking &&
      !reducedMotion &&
      this.pointerWorld !== null &&
      this.timeSec - this.lastPointerMoveSec < 2.6;

    if (trackingLive && this.pointerWorld) {
      const eyeMidX = (LEFT_EYE_CENTER_M[0] + RIGHT_EYE_CENTER_M[0]) * 0.5;
      const eyeMidY = (LEFT_EYE_CENTER_M[1] + RIGHT_EYE_CENTER_M[1]) * 0.5;
      const eyeMidZ = (LEFT_EYE_CENTER_M[2] + RIGHT_EYE_CENTER_M[2]) * 0.5;
      const gx = this.pointerWorld[0] - eyeMidX;
      const gy = this.pointerWorld[1] - eyeMidY;
      const gz = Math.max(0.2, this.pointerWorld[2] - eyeMidZ);
      this.desiredGazeYaw = clamp(Math.atan2(gx, gz), -0.46, 0.46);
      this.desiredGazePitch = clamp(
        Math.atan2(gy, Math.hypot(gx, gz)),
        -0.32,
        0.3,
      );
    } else if (!reducedMotion) {
      this.idleTargetTimer -= safeDt;
      if (this.idleTargetTimer <= 0) {
        this.idleTargetTimer = 1.2 + this.rand() * 2.1;
        this.idleGazeOffset = [
          (this.rand() - 0.5) * 0.09,
          (this.rand() - 0.5) * 0.06,
        ];
      }
      this.desiredGazeYaw = clamp(
        this.yaw * 0.55 + this.idleGazeOffset[0],
        -0.35,
        0.35,
      );
      this.desiredGazePitch = clamp(
        this.pitch * 0.45 + this.idleGazeOffset[1],
        -0.22,
        0.22,
      );
    } else {
      this.desiredGazeYaw = 0;
      this.desiredGazePitch = 0;
    }

    this.gazeYaw = expApproach(
      this.gazeYaw,
      this.desiredGazeYaw,
      0.055,
      safeDt,
    );
    this.gazePitch = expApproach(
      this.gazePitch,
      this.desiredGazePitch,
      0.055,
      safeDt,
    );

    const breathePitch = reducedMotion
      ? 0
      : Math.sin(this.timeSec * 0.24 * Math.PI * 2) * 0.0055;
    const breatheRoll = reducedMotion
      ? 0
      : Math.sin(this.timeSec * 0.11 * Math.PI * 2 + 0.7) * 0.004;
    const shiverYaw =
      !reducedMotion && coldFactor > 0.1
        ? Math.sin(this.timeSec * 42) * 0.0035 * coldFactor
        : 0;
    const shiverPitch =
      !reducedMotion && coldFactor > 0.1
        ? Math.cos(this.timeSec * 37) * 0.0022 * coldFactor
        : 0;

    this.headYaw = expApproach(
      this.headYaw,
      this.desiredGazeYaw * 0.28 + shiverYaw,
      0.24,
      safeDt,
    );
    this.headPitch = expApproach(
      this.headPitch,
      this.desiredGazePitch * 0.22 + breathePitch + shiverPitch,
      0.24,
      safeDt,
    );
    this.headRoll = expApproach(this.headRoll, breatheRoll, 0.35, safeDt);

    if (!reducedMotion) {
      this.blinkTimer -= safeDt;
      if (this.blinkTimer <= 0 && this.blinkElapsed < 0) {
        this.blinkElapsed = 0;
        this.blinkTimer = 3.2 + this.rand() * 4.2;
      }
      if (this.blinkElapsed >= 0) {
        this.blinkElapsed += safeDt;
        const closeDur = 0.115;
        const openDur = 0.22;
        if (this.blinkElapsed < closeDur) {
          const u = this.blinkElapsed / closeDur;
          this.blinkValue = u * u * (2 - u);
        } else if (this.blinkElapsed < closeDur + openDur) {
          const u = (this.blinkElapsed - closeDur) / openDur;
          this.blinkValue = (1 - u) * (1 - u);
        } else {
          this.blinkValue = 0;
          this.blinkElapsed = -1;
        }
      }
    } else {
      this.blinkValue = 0;
    }

    const eyeFlashDist = Math.hypot(
      this.flashlightPos[0],
      this.flashlightPos[1] - 0.016,
      this.flashlightPos[2] - 0.085,
    );
    const flashlightInFront =
      isFlashlight && this.flashlightPos[2] > 0.09
        ? clamp(1 - eyeFlashDist / 0.36, 0, 1)
        : 0;

    const targetWince = isWater ? 0.92 : 0;
    this.winceValue = expApproach(
      this.winceValue,
      targetWince,
      isWater ? 0.05 : 0.28,
      safeDt,
    );
    const targetSquint = clamp(
      flashlightInFront * 0.45 + (isDryer ? 0.42 : 0) + coldFactor * 0.16,
      0,
      0.7,
    );
    this.squintValue = expApproach(
      this.squintValue,
      targetSquint,
      0.14,
      safeDt,
    );

    const flux =
      STUDIO_FLUX_DEFAULT * (0.4 + 0.6 * knobs.keyIntensity) +
      flashlightInFront * 1_400_000;
    const targetPupilMm = computePupilRadiusMm(flux, knobs.age);
    const pupilTau = targetPupilMm < this.pupilRadiusMm ? 0.22 : 0.85;
    this.pupilRadiusMm = expApproach(
      this.pupilRadiusMm,
      targetPupilMm,
      pupilTau,
      safeDt,
    );

    const springOmega =
      (this.grabActive ? 18 : 13 / Math.sqrt(ageMetrics.reboundScale)) *
      Math.sqrt(clamp(knobs.softTissueStiffness, 0.4, 2.0));
    const zeta = this.grabActive ? 0.96 : 0.68;
    const subSteps = 4;
    const subDt = safeDt / subSteps;
    for (let step = 0; step < subSteps; step++) {
      for (let axis = 0; axis < 3; axis++) {
        const disp = this.grabDelta[axis] - this.grabTargetDelta[axis];
        const acc =
          -springOmega * springOmega * disp -
          2 * zeta * springOmega * this.grabVel[axis];
        this.grabVel[axis] += acc * subDt;
        this.grabDelta[axis] += this.grabVel[axis] * subDt;
      }
    }

    const maxStretch = 0.024 / clamp(knobs.softTissueStiffness, 0.4, 2.0);
    const pullLen = Math.hypot(...this.grabDelta);
    if (pullLen > maxStretch) {
      const s = maxStretch / pullLen;
      this.grabDelta[0] *= s;
      this.grabDelta[1] *= s;
      this.grabDelta[2] *= s;
      this.grabVel[0] *= 0.5;
      this.grabVel[1] *= 0.5;
      this.grabVel[2] *= 0.5;
    }
    this.grabStrength = this.grabActive || pullLen > 0.00025 ? 1 : 0;
    this.grabFlush = expApproach(this.grabFlush, 0, 1.8, safeDt);

    if (isWater && !reducedMotion) {
      this.splashAccumulator += safeDt * 120;
      const aim: [number, number, number] = [
        clamp(toolX * 0.55, -0.08, 0.08),
        clamp(toolY * 0.65, -0.09, 0.09),
        0.095,
      ];
      const origin: [number, number, number] = [
        aim[0] + (toolX >= 0 ? 0.14 : -0.14),
        aim[1] + 0.06,
        0.34,
      ];
      while (this.splashAccumulator >= 1) {
        this.splashAccumulator -= 1;
        this.spawnWaterParticle(origin, aim, 0.024);
      }
      this.dynamicWetness = clamp(this.dynamicWetness + safeDt * 0.45, 0, 1);
    }

    if (isDryer) {
      this.dynamicWetness = Math.max(0, this.dynamicWetness - safeDt * 0.55);
      this.dynamicSweat = Math.max(0, this.dynamicSweat - safeDt * 0.35);
    } else {
      const ambientDry = 0.012 + heatFactor * 0.02;
      this.dynamicWetness = Math.max(
        0,
        this.dynamicWetness - safeDt * ambientDry,
      );
    }

    const targetSweat = heatFactor * 0.85;
    this.dynamicSweat = expApproach(
      this.dynamicSweat,
      targetSweat,
      heatFactor > 0.05 ? 2.4 : 3.5,
      safeDt,
    );

    if (!reducedMotion && coldFactor > 0.08) {
      if (this.snowAccumulator === 0) {
        for (let s = 0; s < 14; s++) {
          this.spawnSnowflake(true);
        }
      }
      this.snowAccumulator += safeDt * (9 + 18 * coldFactor);
      while (this.snowAccumulator >= 1) {
        this.snowAccumulator -= 1;
        this.spawnSnowflake(false);
      }
      this.breathPhase = (this.breathPhase + safeDt * 0.32) % 1;
      if (
        this.breathPhase > 0.45 &&
        this.breathPhase < 0.85 &&
        this.rand() < 0.6
      ) {
        this.spawnBreathPuff();
      }
    } else {
      this.snowAccumulator = 0;
    }

    let writeIdx = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += p.kind === 1 && coldFactor < 0.05 ? safeDt * 5.0 : safeDt;
      if (p.life >= p.maxLife) continue;

      if (p.kind === 0) {
        p.vy -= 1.85 * safeDt;
        const headDist = Math.hypot(
          p.x / 0.078,
          (p.y - 0.01) / 0.105,
          p.z / 0.098,
        );
        if (headDist < 1.02 && p.vz < 0) {
          p.vz = -p.vz * 0.22;
          p.vx += (p.x > 0 ? 1 : -1) * 0.14;
          p.vy *= 0.35;
        }
      } else if (p.kind === 1) {
        p.x += Math.sin(this.timeSec * 1.9 + p.seed * 12) * 0.025 * safeDt;
        if (isDryer) {
          p.vx += this.dryerDir[0] * 0.65 * safeDt;
          p.vy += this.dryerDir[1] * 0.65 * safeDt;
        }
      } else {
        p.size += 0.022 * safeDt;
        p.vy += 0.028 * safeDt;
        p.vx *= 1 - safeDt * 0.8;
        p.vz *= 1 - safeDt * 1.1;
      }

      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      this.particles[writeIdx] = p;
      const base = writeIdx * PARTICLE_FLOATS;
      const lifeRatio = p.life / p.maxLife;
      const fade =
        p.kind === 2
          ? Math.sin(lifeRatio * Math.PI) * 0.44 * coldFactor
          : p.kind === 1
            ? Math.sin(lifeRatio * Math.PI) * 0.92
            : (1 - lifeRatio) * 0.92;
      this.particleData[base] = p.x;
      this.particleData[base + 1] = p.y;
      this.particleData[base + 2] = p.z;
      this.particleData[base + 3] = p.size;
      this.particleData[base + 4] = p.kind;
      this.particleData[base + 5] = fade;
      this.particleData[base + 6] = p.seed;
      this.particleData[base + 7] = lifeRatio;
      writeIdx += 1;
    }
    this.particles.length = writeIdx;

    return {
      timeSec: this.timeSec,
      yaw: this.yaw,
      pitch: this.pitch,
      distance: this.distance,
      targetX: CAMERA_DEFAULTS.targetX,
      targetY: CAMERA_DEFAULTS.targetY,
      targetZ: CAMERA_DEFAULTS.targetZ,
      headYaw: this.headYaw,
      headPitch: this.headPitch,
      headRoll: this.headRoll,
      gazeYaw: this.gazeYaw,
      gazePitch: this.gazePitch,
      blink: clamp(Math.max(this.blinkValue, this.winceValue), 0, 1),
      squint: this.squintValue,
      pupilRadiusM: this.pupilRadiusMm * 0.001,
      pullActive: this.grabStrength,
      pullAnchor: this.grabAnchor,
      pullDelta: this.grabDelta,
      pullFlush: this.grabFlush,
      flashlightOn: isFlashlight ? 1 : 0,
      flashlightPos: this.flashlightPos,
      flashlightDir: this.flashlightDir,
      dryerOn: isDryer ? 1 : 0,
      dryerPos: this.dryerPos,
      dryerDir: this.dryerDir,
      wetness: clamp(Math.max(knobs.wetness, this.dynamicWetness), 0, 1),
      sweat: this.dynamicSweat,
      coldFactor,
      heatFactor,
      shiverPhase: this.timeSec * 36,
      ageMetrics,
      activeParticles: writeIdx,
      particleData: this.particleData,
    };
  }

  static roomTemperatureDefault(): number {
    return ROOM_TEMP_C;
  }
}
