import { BOARD_DIMS, KEYS_82 } from "./data";
import type { LightingEffectId } from "./types";

export interface KeyRipple {
  x: number;
  z: number;
  atSec: number;
  hue: number;
}

export interface KeyLightingContext {
  readonly effect: LightingEffectId;
  readonly timeSec: number;
  readonly intensity: number;
  readonly speed: number;
  readonly reducedMotion: boolean;
  readonly ripples: readonly KeyRipple[];
  readonly heat: Float32Array;
  readonly press: Float32Array;
  readonly hoverIndex: number;
}

const RIPPLE_LIFE_SEC = 1.15;

function hsvToRgb(
  h: number,
  s: number,
  v: number,
  out: [number, number, number],
): void {
  const wrapped = ((h % 1) + 1) % 1;
  const sector = wrapped * 6;
  const i = Math.floor(sector);
  const f = sector - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0:
      out[0] = v;
      out[1] = t;
      out[2] = p;
      break;
    case 1:
      out[0] = q;
      out[1] = v;
      out[2] = p;
      break;
    case 2:
      out[0] = p;
      out[1] = v;
      out[2] = t;
      break;
    case 3:
      out[0] = p;
      out[1] = q;
      out[2] = v;
      break;
    case 4:
      out[0] = t;
      out[1] = p;
      out[2] = v;
      break;
    default:
      out[0] = v;
      out[1] = p;
      out[2] = q;
      break;
  }
}

const scratchRgb: [number, number, number] = [0, 0, 0];

export function writeKeyStatesBuffer(
  out: Float32Array,
  ctx: KeyLightingContext,
  deskRgbOut: [number, number, number],
): void {
  const t = ctx.reducedMotion ? 1.4 : ctx.timeSec * ctx.speed;
  const intensity = ctx.effect === "off" ? 0 : ctx.intensity;
  const invW = 1 / BOARD_DIMS.widthWorld;
  const invD = 1 / BOARD_DIMS.depthWorld;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (let i = 0; i < KEYS_82.length; i++) {
    const key = KEYS_82[i];
    const press = ctx.press[i] ?? 0;
    const heat = ctx.heat[i] ?? 0;
    const hover = i === ctx.hoverIndex ? 1 : 0;

    let r = 0;
    let g = 0;
    let b = 0;

    if (intensity > 0.001) {
      const nx = key.worldX * invW + 0.5;
      const nz = key.worldZ * invD + 0.5;

      switch (ctx.effect) {
        case "rainbow-wave": {
          const hue = nx * 0.85 + nz * 0.25 - t * 0.22;
          hsvToRgb(hue, 0.86, 1, scratchRgb);
          const boost = 0.85 + press * 0.55;
          r = scratchRgb[0] * boost;
          g = scratchRgb[1] * boost;
          b = scratchRgb[2] * boost;
          break;
        }
        case "keystroke-ripple": {
          r = 0.08;
          g = 0.22;
          b = 0.34;
          for (let j = 0; j < ctx.ripples.length; j++) {
            const rip = ctx.ripples[j];
            const age = ctx.timeSec - rip.atSec;
            if (age < 0 || age > RIPPLE_LIFE_SEC) continue;
            const dist = Math.hypot(key.worldX - rip.x, key.worldZ - rip.z);
            const radius = age * 2.55;
            const ring = Math.exp(-Math.pow((dist - radius) * 3.8, 2));
            const fade = Math.pow(1 - age / RIPPLE_LIFE_SEC, 1.45);
            hsvToRgb(rip.hue + dist * 0.14, 0.78, 1, scratchRgb);
            const amt = ring * fade * 1.45;
            r += scratchRgb[0] * amt;
            g += scratchRgb[1] * amt;
            b += scratchRgb[2] * amt;
          }
          r += press * 0.45;
          g += press * 0.78;
          b += press * 0.95;
          break;
        }
        case "matcha-breathe": {
          const wave = 0.5 + 0.5 * Math.sin(t * 1.7 + nx * 1.4);
          const amp = 0.32 + wave * 0.68 + press * 0.45;
          r = 0.36 * amp;
          g = 0.94 * amp;
          b = 0.52 * amp;
          break;
        }
        case "glacier-frost": {
          const shimmer = 0.5 + 0.5 * Math.sin(t * 2.1 - nx * 4.2 + nz * 2.4);
          const amp = 0.55 + shimmer * 0.45 + press * 0.4;
          r = (0.28 + shimmer * 0.24) * amp;
          g = (0.74 + shimmer * 0.18) * amp;
          b = 1.0 * amp;
          break;
        }
        case "reactive-glow": {
          const base = 0.08;
          const level = Math.min(1.4, press * 1.15 + heat * 1.05);
          hsvToRgb(0.84 - nx * 0.36, 0.72, 1, scratchRgb);
          r = base * 0.5 + scratchRgb[0] * level;
          g = base * 0.4 + scratchRgb[1] * level;
          b = base * 0.8 + scratchRgb[2] * level;
          break;
        }
        case "heatmap": {
          const hVal = Math.min(1, heat * 1.15 + press * 0.45);
          const hue = 0.56 - hVal * 0.54;
          hsvToRgb(hue, 0.88, 0.22 + hVal * 0.98, scratchRgb);
          r = scratchRgb[0];
          g = scratchRgb[1];
          b = scratchRgb[2];
          break;
        }
        default:
          break;
      }

      r = Math.min(1.5, r * intensity);
      g = Math.min(1.5, g * intensity);
      b = Math.min(1.5, b * intensity);
    }

    const packedPress = Math.max(0, Math.min(1, press)) + hover * 2;
    const baseIdx = i * 4;
    out[baseIdx] = packedPress;
    out[baseIdx + 1] = r;
    out[baseIdx + 2] = g;
    out[baseIdx + 3] = b;

    sumR += r;
    sumG += g;
    sumB += b;
  }

  const invCount = 1 / KEYS_82.length;
  deskRgbOut[0] = sumR * invCount;
  deskRgbOut[1] = sumG * invCount;
  deskRgbOut[2] = sumB * invCount;
}

export function pruneRipples(ripples: KeyRipple[], nowSec: number): void {
  let write = 0;
  for (let i = 0; i < ripples.length; i++) {
    if (nowSec - ripples[i].atSec <= RIPPLE_LIFE_SEC) {
      ripples[write++] = ripples[i];
    }
  }
  ripples.length = write;
}
