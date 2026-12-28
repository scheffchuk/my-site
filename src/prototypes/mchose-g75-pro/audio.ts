import { BOARD_DIMS } from "./data";
import type { KeyDef, SwitchId } from "./types";

export interface AcousticConfig {
  switchType: SwitchId;
  volume: number;
  thock: number;
  pitch: number;
}

const BANK_URLS: Record<SwitchId, string> = {
  "matcha-latte-v2": "/prototypes/mchose-g75-pro/audio/matcha-latte-v2.wav",
  "cabbage-tofu-v2": "/prototypes/mchose-g75-pro/audio/cabbage-tofu-v2.wav",
};

const BANK_GAIN: Record<SwitchId, number> = {
  "matcha-latte-v2": 0.94,
  "cabbage-tofu-v2": 0.92,
};

const SLOT_DURATION_SEC = 0.18;
const PLAY_WINDOW_SEC = 0.172;

export class KeyboardAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private lowShelf: BiquadFilterNode | null = null;
  private midPeak: BiquadFilterNode | null = null;
  private highCut: BiquadFilterNode | null = null;
  private rawBytes = new Map<SwitchId, Promise<ArrayBuffer>>();
  private decodedBuffers = new Map<SwitchId, AudioBuffer>();
  private decoding = new Map<SwitchId, Promise<AudioBuffer | null>>();
  private bins = new Uint8Array(128);
  private lastHitMs = 0;
  private config: AcousticConfig = {
    switchType: "matcha-latte-v2",
    volume: 0.76,
    thock: 0.65,
    pitch: 1,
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
    const req = fetch(BANK_URLS[id]).then((res) => {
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
          this.decoding.delete(id);
        }
        return null;
      });
    this.decoding.set(id, job);
    return job;
  }

  setConfig(next: AcousticConfig): void {
    this.config = next;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(next.volume, now, 0.01);
      }
      this.syncToneFilters(now);
      void this.ensureDecoded(next.switchType, this.ctx);
    }
  }

  private syncToneFilters(now: number): void {
    const thock = Math.max(0, Math.min(1, this.config.thock));
    const isMatcha = this.config.switchType === "matcha-latte-v2";
    if (this.lowShelf) {
      const shelfGain = (thock - 0.5) * 6.0 + (isMatcha ? 2.4 : 0.6);
      this.lowShelf.gain.setTargetAtTime(shelfGain, now, 0.015);
    }
    if (this.midPeak) {
      const peakFreq = isMatcha ? 1050 : 1750;
      const peakQ = isMatcha ? 1.15 : 1.35;
      const peakGain = isMatcha ? 2.2 : 3.6;
      this.midPeak.frequency.setTargetAtTime(peakFreq, now, 0.015);
      this.midPeak.Q.setTargetAtTime(peakQ, now, 0.015);
      this.midPeak.gain.setTargetAtTime(peakGain, now, 0.015);
    }
    if (this.highCut) {
      const minCut = isMatcha ? 3400 : 6200;
      const maxCut = isMatcha ? 10800 : 14800;
      const cutoff = maxCut - thock * (maxCut - minCut);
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
      lowShelf.frequency.value = 320;

      const midPeak = ctx.createBiquadFilter();
      midPeak.type = "peaking";
      midPeak.frequency.value = 1750;
      midPeak.Q.value = 1.35;
      midPeak.gain.value = 3.2;

      const highCut = ctx.createBiquadFilter();
      highCut.type = "lowpass";
      highCut.Q.value = 0.65;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -9;
      compressor.ratio.value = 5.5;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.08;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.48;

      master.connect(lowShelf);
      lowShelf.connect(midPeak);
      midPeak.connect(highCut);
      highCut.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.lowShelf = lowShelf;
      this.midPeak = midPeak;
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

    let hash = 0;
    for (let i = 0; i < key.code.length; i++) {
      hash = (hash * 31 + key.code.charCodeAt(i)) >>> 0;
    }

    const isSpace = key.code === "Space";
    const isWide = key.widthU >= 1.75;
    const slot = isRelease
      ? 8 + ((hash + Math.floor(Math.random() * 4)) % 4)
      : isSpace
        ? 14 + Math.floor(Math.random() * 2)
        : isWide
          ? 12 + (hash % 2)
          : (hash + Math.floor(Math.random() * 3)) % 8;

    const sizePitch = isSpace ? 0.94 : isWide ? 0.97 : 1.0;
    const rowPitch = (2.5 - key.row) * 0.008;
    const releaseBoost = isRelease ? 1.09 : 1.0;
    const switchPitch = switchId === "cabbage-tofu-v2" ? 1.04 : 0.98;
    const keySpread = ((hash % 19) - 9) * 0.0038;
    const jitter = (Math.random() - 0.5) * 0.032;
    const rate = Math.max(
      0.6,
      Math.min(
        1.5,
        (sizePitch + rowPitch + keySpread + jitter) *
          releaseBoost *
          switchPitch *
          this.config.pitch,
      ),
    );

    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rate;

    const gain = ctx.createGain();
    const baseAmp = BANK_GAIN[switchId];
    const hitAmp = isRelease ? 0.38 : isSpace ? 1.08 : isWide ? 0.98 : 0.92;
    gain.gain.value = baseAmp * hitAmp * (0.94 + Math.random() * 0.11);

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(
      -0.75,
      Math.min(0.75, (key.worldX / (BOARD_DIMS.widthWorld * 0.5)) * 0.68),
    );

    node.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);

    node.start(0, slot * SLOT_DURATION_SEC, PLAY_WINDOW_SEC);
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
    if (!this.analyser || age > 320) {
      for (let i = 0; i < outHeights.length; i++) {
        outHeights[i] = 4;
      }
      return false;
    }
    this.analyser.getByteFrequencyData(this.bins);
    const decay = Math.max(0, 1 - age / 340);
    for (let i = 0; i < outHeights.length; i++) {
      const binVal = this.bins[1 + i * 2] ?? 0;
      const weight = baseWeights[i] ?? 8;
      outHeights[i] = Math.min(34, 4 + (binVal * 0.15 + weight * 0.36) * decay);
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
      this.midPeak = null;
      this.highCut = null;
      this.analyser = null;
    }
  }
}
