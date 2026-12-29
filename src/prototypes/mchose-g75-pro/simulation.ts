import type { KeyboardAudioEngine } from "./audio";
import {
  ANATOMY_LAYERS,
  BOARD_DIMS,
  DEMO_SCRIPT,
  KEY_BY_CODE,
  KEYS_82,
  planTypingStrokes,
  VIEW_PRESETS,
} from "./data";
import { KEYCAP_BASE_Y, KEYCAP_ROW_HEIGHTS } from "./geometry";
import { pruneRipples, writeKeyStatesBuffer, type KeyRipple } from "./lighting";
import type {
  KeyboardKnobs,
  KeyboardViewId,
  KeyDef,
  TypingStroke,
} from "./types";

export const KEY_STATE_COUNT = 84;
export const LAYER_STATE_COUNT = 12;
const MIN_RELEASE_DELAY_MS = 42;

export function hexToLinearRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const num = Number.parseInt(clean, 16);
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [
    toLin((num >> 16) & 255),
    toLin((num >> 8) & 255),
    toLin(num & 255),
    1,
  ];
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export interface KeyboardSimCallbacks {
  onPlayingChange?: (playing: boolean) => void;
  onActiveKeyChange?: (code: string | null) => void;
  onLayerPick?: (layerId: number) => void;
}

export class KeyboardSimulation {
  readonly motion = new Float32Array(KEYS_82.length);
  readonly velocity = new Float32Array(KEYS_82.length);
  readonly heat = new Float32Array(KEYS_82.length);
  readonly hitTimeMs = new Float64Array(KEYS_82.length);
  readonly heldCount = new Uint8Array(KEYS_82.length);
  private readonly pendingReleaseAtMs = new Float64Array(KEYS_82.length);
  readonly keyStates = new Float32Array(KEY_STATE_COUNT * 4);
  readonly layerStates = new Float32Array(LAYER_STATE_COUNT * 4);
  readonly deskRgb: [number, number, number] = [0, 0, 0];
  readonly ripples: KeyRipple[] = [];

  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;

  goalYaw: number;
  goalPitch: number;
  goalDistance: number;
  goalTargetY: number;

  velYaw = 0;
  velPitch = 0;
  camMode: "spring" | "drag" | "coast" = "spring";

  explode = 0;
  explodeVel = 0;
  hoverKeyIndex = -1;
  hoverLayerIndex = -1;

  private demoStrokes: TypingStroke[] = [];
  private demoCursor = 0;
  private demoStartMs = 0;
  private demoRunning = false;
  private demoHeldCodes = new Set<string>();
  private strokeHueIndex = 0;
  private audio: KeyboardAudioEngine;
  private callbacks: KeyboardSimCallbacks;

  constructor(
    initialView: KeyboardViewId,
    initialExplode: number,
    audio: KeyboardAudioEngine,
    callbacks: KeyboardSimCallbacks = {},
  ) {
    const preset = VIEW_PRESETS[initialView];
    this.yaw = preset.yaw;
    this.pitch = preset.pitch;
    this.distance = preset.distance;
    this.targetY = preset.targetY;
    this.goalYaw = preset.yaw;
    this.goalPitch = preset.pitch;
    this.goalDistance = preset.distance;
    this.goalTargetY = preset.targetY;
    this.explode = initialExplode;
    this.audio = audio;
    this.callbacks = callbacks;
  }

  applyViewPreset(view: KeyboardViewId, immediate = false): void {
    const preset = VIEW_PRESETS[view];
    this.goalYaw = this.yaw + shortestAngleDelta(this.yaw, preset.yaw);
    this.goalPitch = preset.pitch;
    this.goalDistance = preset.distance;
    this.goalTargetY = preset.targetY;
    this.camMode = "spring";
    if (immediate) {
      this.yaw = preset.yaw;
      this.pitch = preset.pitch;
      this.distance = preset.distance;
      this.targetY = preset.targetY;
      this.velYaw = 0;
      this.velPitch = 0;
    }
  }

  pressKey(code: string, nowMs: number, playAudio = true): KeyDef | null {
    const key = KEY_BY_CODE.get(code);
    if (!key) return null;
    const idx = key.index;
    const wasDown = this.heldCount[idx] > 0;
    this.heldCount[idx] = Math.min(8, this.heldCount[idx] + 1);
    this.pendingReleaseAtMs[idx] = 0;
    if (wasDown) return key;

    this.hitTimeMs[idx] = nowMs;
    this.heat[idx] = Math.min(1.2, this.heat[idx] + 0.55);
    this.strokeHueIndex += 1;
    this.ripples.push({
      x: key.worldX,
      z: key.worldZ,
      atSec: nowMs * 0.001,
      hue: (this.strokeHueIndex * 0.13) % 1,
    });
    if (this.ripples.length > 18) {
      this.ripples.shift();
    }
    if (playAudio) {
      this.audio.playKey(key, false);
    }
    this.callbacks.onActiveKeyChange?.(key.code);
    return key;
  }

  releaseKey(code: string, playAudio = true, nowMs = performance.now()): void {
    const key = KEY_BY_CODE.get(code);
    if (!key) return;
    const idx = key.index;
    if (this.heldCount[idx] === 0) return;
    this.heldCount[idx] -= 1;
    if (this.heldCount[idx] === 0 && playAudio) {
      const remaining = MIN_RELEASE_DELAY_MS - (nowMs - this.hitTimeMs[idx]);
      if (remaining > 0) {
        this.pendingReleaseAtMs[idx] =
          this.hitTimeMs[idx] + MIN_RELEASE_DELAY_MS;
      } else {
        this.pendingReleaseAtMs[idx] = 0;
        this.audio.playKey(key, true);
      }
    }
  }

  releaseAllKeys(): void {
    this.heldCount.fill(0);
    this.pendingReleaseAtMs.fill(0);
    this.demoHeldCodes.clear();
  }

  startDemo(nowMs: number, customText?: string): void {
    this.stopDemo();
    const text =
      customText && customText.trim().length > 0 ? customText : DEMO_SCRIPT;
    this.demoStrokes = planTypingStrokes(text);
    this.demoCursor = 0;
    this.demoStartMs = nowMs;
    this.demoRunning = this.demoStrokes.length > 0;
    this.callbacks.onPlayingChange?.(this.demoRunning);
  }

  stopDemo(): void {
    if (!this.demoRunning && this.demoHeldCodes.size === 0) return;
    for (const code of this.demoHeldCodes) {
      this.releaseKey(code, false);
    }
    this.demoHeldCodes.clear();
    this.demoStrokes = [];
    this.demoCursor = 0;
    this.demoRunning = false;
    this.callbacks.onPlayingChange?.(false);
  }

  isDemoRunning(): boolean {
    return this.demoRunning;
  }

  step(
    dt: number,
    nowMs: number,
    knobs: KeyboardKnobs,
    reducedMotion: boolean,
  ): void {
    if (this.demoRunning) {
      const elapsed = nowMs - this.demoStartMs;
      while (
        this.demoCursor < this.demoStrokes.length &&
        this.demoStrokes[this.demoCursor].atMs <= elapsed
      ) {
        const stroke = this.demoStrokes[this.demoCursor++];
        if (stroke.down) {
          this.demoHeldCodes.add(stroke.code);
          this.pressKey(stroke.code, nowMs, true);
        } else {
          this.demoHeldCodes.delete(stroke.code);
          this.releaseKey(stroke.code, true, nowMs);
        }
      }
      if (this.demoCursor >= this.demoStrokes.length) {
        this.stopDemo();
      }
    }

    for (let i = 0; i < KEYS_82.length; i++) {
      const dueAt = this.pendingReleaseAtMs[i];
      if (dueAt > 0 && nowMs >= dueAt) {
        this.pendingReleaseAtMs[i] = 0;
        if (this.heldCount[i] === 0) {
          this.audio.playKey(KEYS_82[i], true);
        }
      }
    }

    if (this.camMode === "spring") {
      if (reducedMotion) {
        this.yaw = this.goalYaw;
        this.pitch = this.goalPitch;
        this.distance = this.goalDistance;
        this.targetY = this.goalTargetY;
        this.velYaw = 0;
        this.velPitch = 0;
      } else {
        const k = 110;
        const c = 18;
        this.velYaw += ((this.goalYaw - this.yaw) * k - this.velYaw * c) * dt;
        this.velPitch +=
          ((this.goalPitch - this.pitch) * k - this.velPitch * c) * dt;
        this.yaw += this.velYaw * dt;
        this.pitch = Math.max(
          0.16,
          Math.min(1.55, this.pitch + this.velPitch * dt),
        );
        const blend = 1 - Math.exp(-9 * dt);
        this.distance += (this.goalDistance - this.distance) * blend;
        this.targetY += (this.goalTargetY - this.targetY) * blend;
      }
    } else if (this.camMode === "coast") {
      const damp = Math.exp(-5.6 * dt);
      this.yaw += this.velYaw * dt;
      this.pitch = Math.max(
        0.16,
        Math.min(1.55, this.pitch + this.velPitch * dt),
      );
      this.velYaw *= damp;
      this.velPitch *= damp;
      this.goalYaw = this.yaw;
      this.goalPitch = this.pitch;
      const blend = 1 - Math.exp(-10 * dt);
      this.distance += (this.goalDistance - this.distance) * blend;
      this.targetY += (this.goalTargetY - this.targetY) * blend;
    } else {
      const blend = 1 - Math.exp(-12 * dt);
      this.distance += (this.goalDistance - this.distance) * blend;
      this.targetY += (this.goalTargetY - this.targetY) * blend;
    }

    const desiredExplode = knobs.explode;
    if (reducedMotion) {
      this.explode = desiredExplode;
      this.explodeVel = 0;
    } else {
      const subDt = dt / 4;
      for (let s = 0; s < 4; s++) {
        this.explodeVel +=
          ((desiredExplode - this.explode) * 145 - this.explodeVel * 21) *
          subDt;
        this.explode = Math.max(
          0,
          Math.min(1.15, this.explode + this.explodeVel * subDt),
        );
      }
      if (
        Math.abs(desiredExplode - this.explode) < 0.0006 &&
        Math.abs(this.explodeVel) < 0.002
      ) {
        this.explode = desiredExplode;
        this.explodeVel = 0;
      }
    }

    const sub = dt / 6;
    for (let i = 0; i < KEYS_82.length; i++) {
      const down =
        this.heldCount[i] > 0 || nowMs - this.hitTimeMs[i] < 78 ? 1 : 0;
      if (reducedMotion) {
        this.motion[i] = down;
        this.velocity[i] = 0;
      } else if (
        Math.abs(this.motion[i] - down) > 0.001 ||
        Math.abs(this.velocity[i]) > 0.01
      ) {
        const stiffness = down ? 8200 : 2950;
        const damping = down ? 153 : 74;
        let m = this.motion[i];
        let v = this.velocity[i];
        for (let s = 0; s < 6; s++) {
          v += ((down - m) * stiffness - v * damping) * sub;
          m = Math.max(-0.06, Math.min(1, m + v * sub));
        }
        if (Math.abs(v) < 0.01 && Math.abs(m - down) < 0.001) {
          m = down;
          v = 0;
        }
        this.motion[i] = m;
        this.velocity[i] = v;
      }

      if (this.heat[i] > 0) {
        this.heat[i] = Math.max(0, this.heat[i] - dt * 0.42);
      }
    }

    const nowSec = nowMs * 0.001;
    pruneRipples(this.ripples, nowSec);
    writeKeyStatesBuffer(
      this.keyStates,
      {
        effect: knobs.lightingEffect,
        timeSec: nowSec,
        intensity: knobs.lightingIntensity,
        speed: knobs.lightingSpeed,
        reducedMotion,
        ripples: this.ripples,
        heat: this.heat,
        press: this.motion,
        hoverIndex: this.hoverKeyIndex,
      },
      this.deskRgb,
    );

    const hasIsolation =
      knobs.activeLayer >= 0 && knobs.activeLayer < ANATOMY_LAYERS.length;
    const hideUpper = hasIsolation && this.explode > 0.05;
    for (let i = 0; i < ANATOMY_LAYERS.length; i++) {
      const layer = ANATOMY_LAYERS[i];
      const offsetY = layer.explodeUnits * this.explode * knobs.layerSpacing;
      let highlight = 1.0;
      if (hasIsolation) {
        if (hideUpper && i < knobs.activeLayer) {
          highlight = 0.0;
        } else {
          highlight = i === knobs.activeLayer ? 1.2 : 0.48;
        }
      } else if (this.hoverLayerIndex === i && this.explode > 0.15) {
        highlight = 1.12;
      }
      const base = i * 4;
      this.layerStates[base] = offsetY;
      this.layerStates[base + 1] = highlight;
      this.layerStates[base + 2] = this.explode;
      this.layerStates[base + 3] = 0;
    }
  }

  raycastKeyInLocalSpace(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
  ): KeyDef | null {
    if (this.layerStates[1] < 0.05) return null;
    const keycapOffsetY = this.layerStates[0];
    let bestT = Infinity;
    let bestKey: KeyDef | null = null;

    for (let i = 0; i < KEYS_82.length; i++) {
      const key = KEYS_82[i];
      const hw = key.widthWorld * 0.5;
      const hd = key.depthWorld * 0.5;
      const minX = key.worldX - hw;
      const maxX = key.worldX + hw;
      const minZ = key.worldZ - hd;
      const maxZ = key.worldZ + hd;
      const minY = KEYCAP_BASE_Y + keycapOffsetY;
      const maxY = minY + (KEYCAP_ROW_HEIGHTS[key.row] ?? 0.085);

      const t = intersectAabb(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        minX,
        maxX,
        minY,
        maxY,
        minZ,
        maxZ,
      );
      if (t !== null && t < bestT) {
        bestT = t;
        bestKey = key;
      }
    }

    return bestKey;
  }

  raycastAnatomyLayerInLocalSpace(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
  ): number {
    if (this.explode < 0.18) return -1;
    const hw = BOARD_DIMS.widthWorld * 0.5;
    const hd = BOARD_DIMS.depthWorld * 0.5;
    let bestT = Infinity;
    let bestLayer = -1;

    const baseYs = [0.24, 0.18, 0.16, 0.128, 0.112, 0.09, 0.074, 0.048, 0.05];
    const halfHs = [0.05, 0.045, 0.045, 0.02, 0.02, 0.018, 0.022, 0.024, 0.06];

    for (let i = 0; i < ANATOMY_LAYERS.length; i++) {
      if (this.layerStates[i * 4 + 1] < 0.05) continue;
      const cy = baseYs[i] + this.layerStates[i * 4];
      const t = intersectAabb(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        -hw,
        hw,
        cy - halfHs[i],
        cy + halfHs[i],
        -hd,
        hd,
      );
      if (t !== null && t < bestT) {
        bestT = t;
        bestLayer = i;
      }
    }

    return bestLayer;
  }
}

function intersectAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): number | null {
  let tMin = 0;
  let tMax = 100;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return null;
  } else {
    let t1 = (minX - ox) / dx;
    let t2 = (maxX - ox) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < minY || oy > maxY) return null;
  } else {
    let t1 = (minY - oy) / dy;
    let t2 = (maxY - oy) / dy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    let t1 = (minZ - oz) / dz;
    let t2 = (maxZ - oz) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 ? tMin : tMax >= 0 ? tMax : null;
}
