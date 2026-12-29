import { BOARD_DIMS, DEFAULT_KEYBOARD_KNOBS } from "./data";
import type { KeyDef, SwitchId } from "./types";

export interface AcousticConfig {
  switchType: SwitchId;
  volume: number;
  thock: number;
  pitch: number;
}

export const METER_RESTING_HEIGHT_PX = 3;

interface BankConfig {
  readonly url: string;
  readonly gain: number;
}

const BANK_CONFIGS: Record<SwitchId, BankConfig> = {
  "matcha-latte-v2": {
    url: "/prototypes/mchose-g75-pro/audio/matcha-latte-v2.wav",
    gain: 0.96,
  },
  "cabbage-tofu-v2": {
    url: "/prototypes/mchose-g75-pro/audio/cabbage-tofu-v2.wav",
    gain: 0.855,
  },
};

const SLOT_DURATION_SEC = 0.14;
const PLAY_WINDOW_SEC = 0.136;

export class KeyboardAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private lowShelf: BiquadFilterNode | null = null;
  private highCut: BiquadFilterNode | null = null;
  private rawBytes = new Map<SwitchId, Promise<ArrayBuffer>>();
  private decodedBuffers = new Map<SwitchId, AudioBuffer>();
  private decoding = new Map<SwitchId, Promise<AudioBuffer | null>>();
  private bins = new Uint8Array(128);
  private lastHitMs = -Infinity;
  private lastAlphaSlot = -1;
  private config: AcousticConfig = {
    switchType: DEFAULT_KEYBOARD_KNOBS.switchType,
    volume: DEFAULT_KEYBOARD_KNOBS.volume,
    thock: DEFAULT_KEYBOARD_KNOBS.thock,
    pitch: DEFAULT_KEYBOARD_KNOBS.pitch,
  };

  constructor() {
    if (typeof window !== "undefined") {
      this.preload("matcha-latte-v2");
      this.preload("cabbage-tofu-v2");
    }
  }

  private preload(id: SwitchId): Promise<ArrayBuffer> {
    const existing = this.rawBytes.get(id);
    if (existing) return existing;
    const req = fetch(BANK_CONFIGS[id].url).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    });
    req.catch(() => {
      this.rawBytes.delete(id);
    });
    this.rawBytes.set(id, req);
    return req;
  }

  private ensureDecoded(
    id: SwitchId,
    ctx: AudioContext,
  ): Promise<AudioBuffer | null> {
    const ready = this.decodedBuffers.get(id);
    if (ready) return Promise.resolve(ready);
    const pending = this.decoding.get(id);
    if (pending) return pending;

    const job = this.preload(id)
      .then((buf) => ctx.decodeAudioData(buf.slice(0)))
      .then((decoded) => {
        if (this.ctx === ctx) {
          this.decodedBuffers.set(id, decoded);
        }
        return decoded;
      })
      .catch(() => {
        if (this.ctx === ctx) {
          this.rawBytes.delete(id);
          this.decoding.delete(id);
        }
        return null;
      });
    this.decoding.set(id, job);
    return job;
  }

  start(): void {
    this.ensureContext();
  }

  setConfig(next: AcousticConfig): void {
    this.config = next;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(next.volume, now, 0.008);
      }
      this.syncToneFilters(now);
      void this.ensureDecoded(next.switchType, this.ctx);
    }
  }

  private syncToneFilters(now: number): void {
    const thock = Math.max(0, Math.min(1, this.config.thock));
    const delta = thock - 0.5;
    if (this.lowShelf) {
      const shelfGain = delta * 8;
      this.lowShelf.gain.setTargetAtTime(shelfGain, now, 0.015);
    }
    if (this.highCut) {
      const cutoff =
        delta <= 0 ? 20000 : 20000 * Math.pow(5200 / 20000, delta * 2);
      this.highCut.frequency.setTargetAtTime(cutoff, now, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return null;
      const ctx = new AudioCtor({ latencyHint: "interactive" });
      const master = ctx.createGain();
      master.gain.value = this.config.volume;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = "lowshelf";
      lowShelf.frequency.value = 240;

      const highCut = ctx.createBiquadFilter();
      highCut.type = "lowpass";
      highCut.Q.value = 0.707;
      highCut.frequency.value = 20000;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.08;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.48;

      master.connect(lowShelf);
      lowShelf.connect(highCut);
      highCut.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.lowShelf = lowShelf;
      this.highCut = highCut;
      this.analyser = analyser;
      this.syncToneFilters(ctx.currentTime);
      void this.ensureDecoded("matcha-latte-v2", ctx);
      void this.ensureDecoded("cabbage-tofu-v2", ctx);
    }
    if (this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private triggerFromBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    key: KeyDef,
    isRelease: boolean,
    switchId: SwitchId,
  ): void {
    if (!this.masterGain || this.ctx !== ctx) return;

    const bank = BANK_CONFIGS[switchId];
    let hash = 0;
    for (let i = 0; i < key.code.length; i++) {
      hash = (hash * 31 + key.code.charCodeAt(i)) >>> 0;
    }

    const isSpace = key.code === "Space";
    const isWide = key.widthU >= 1.75;

    let slot: number;
    let hitAmp: number;
    if (isRelease) {
      slot = isSpace
        ? 20 + Math.floor(Math.random() * 2)
        : isWide
          ? 22 + Math.floor(Math.random() * 2)
          : 8 + ((hash + Math.floor(Math.random() * 4)) % 4);
      hitAmp = isSpace ? 0.24 : isWide ? 0.28 : 0.3;
    } else if (isSpace) {
      slot = 16 + Math.floor(Math.random() * 4);
      hitAmp = 1.06;
    } else if (isWide) {
      slot =
        key.code === "Backspace"
          ? 12
          : key.code === "Enter"
            ? 13 + Math.floor(Math.random() * 2)
            : 15;
      hitAmp = 0.96;
    } else {
      let candidate = (hash + Math.floor(Math.random() * 5)) % 8;
      if (candidate === this.lastAlphaSlot) {
        candidate = (candidate + 1 + Math.floor(Math.random() * 3)) % 8;
      }
      this.lastAlphaSlot = candidate;
      slot = candidate;
      hitAmp = 0.92;
    }

    const rowPitch = (2 - key.row) * 0.008;
    const baseRate =
      1 +
      rowPitch +
      ((hash % 13) - 6) * 0.003 +
      (Math.random() - 0.5) * 0.034;
    const rate = Math.max(0.6, Math.min(1.5, baseRate * this.config.pitch));

    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rate;

    const gain = ctx.createGain();
    gain.gain.value = bank.gain * hitAmp * (0.93 + Math.random() * 0.13);

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(
      -0.5,
      Math.min(0.5, (key.worldX / BOARD_DIMS.widthWorld) * 0.8),
    );

    node.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);

    node.start(0, slot * SLOT_DURATION_SEC, PLAY_WINDOW_SEC / rate);
    this.lastHitMs = performance.now();
  }

  playKey(key: KeyDef, isRelease = false): void {
    if (this.config.volume <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const switchId = this.config.switchType;
    const ready = this.decodedBuffers.get(switchId);
    if (ready) {
      this.triggerFromBuffer(ctx, ready, key, isRelease, switchId);
      return;
    }

    void this.ensureDecoded(switchId, ctx).then((buf) => {
      if (buf && this.ctx === ctx) {
        this.triggerFromBuffer(ctx, buf, key, isRelease, switchId);
      }
    });
  }

  sampleSpectrum(
    outHeights: Float32Array,
    baseWeights: readonly number[],
  ): boolean {
    const age = performance.now() - this.lastHitMs;
    if (!this.analyser || age > 310) {
      for (let i = 0; i < outHeights.length; i++) {
        outHeights[i] = METER_RESTING_HEIGHT_PX;
      }
      return false;
    }
    this.analyser.getByteFrequencyData(this.bins);
    const decay = Math.max(0, 1 - age / 420);
    for (let i = 0; i < outHeights.length; i++) {
      const binVal = this.bins[1 + i * 2] ?? 0;
      const weight = baseWeights[i] ?? 8;
      outHeights[i] = Math.min(
        34,
        METER_RESTING_HEIGHT_PX + (binVal * 0.15 + weight * 0.38) * decay,
      );
    }
    return true;
  }

  dispose(): void {
    this.decodedBuffers.clear();
    this.decoding.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.lowShelf = null;
      this.highCut = null;
      this.analyser = null;
    }
  }
}
