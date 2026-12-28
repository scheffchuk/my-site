import { BOARD_DIMS, SWITCHES } from "./data";
import type { KeyDef, SwitchId } from "./types";

export interface AcousticConfig {
  switchType: SwitchId;
  volume: number;
  thock: number;
  pitch: number;
}

export class KeyboardAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bins = new Uint8Array(128);
  private lastHitMs = 0;
  private config: AcousticConfig = {
    switchType: "matcha-latte-v2",
    volume: 0.76,
    thock: 0.65,
    pitch: 1,
  };

  setConfig(next: AcousticConfig): void {
    this.config = next;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        next.volume,
        this.ctx.currentTime,
        0.01,
      );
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

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.08;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.52;

      master.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      const len = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.45 + white * 0.55;
        data[i] = prev;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.analyser = analyser;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playKey(key: KeyDef, isRelease = false): void {
    if (this.config.volume <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const spec = SWITCHES[this.config.switchType];
    const isSpace = key.code === "Space";
    const isWide = key.widthU >= 1.75;

    let hash = 0;
    for (let i = 0; i < key.code.length; i++) {
      hash = (hash * 31 + key.code.charCodeAt(i)) >>> 0;
    }
    const keySpread = ((hash % 17) - 8) * 0.006;
    const jitter = (Math.random() - 0.5) * 0.032;
    const sizePitch = isSpace ? 0.74 : isWide ? 0.88 : 1.0;
    const pitchMul = sizePitch * (1 + keySpread + jitter) * this.config.pitch;

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(
      -0.72,
      Math.min(0.72, (key.worldX / (BOARD_DIMS.widthWorld * 0.5)) * 0.65),
    );
    panner.connect(this.masterGain);

    const thockBias = 0.65 + this.config.thock * 0.7;

    if (!isRelease) {
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "triangle";
      const baseHz =
        spec.bodyFreqHz * pitchMul * (1.15 - this.config.thock * 0.3);
      bodyOsc.frequency.setValueAtTime(baseHz * 1.85, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(
        Math.max(65, baseHz * 0.62),
        now + 0.042,
      );
      const bodyAmp = (isSpace ? 0.52 : isWide ? 0.42 : 0.34) * thockBias;
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(bodyAmp, now + 0.0025);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.056);
      bodyOsc.connect(bodyGain).connect(panner);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.06);

      const marbleOsc = ctx.createOscillator();
      const marbleGain = ctx.createGain();
      marbleOsc.type = "sine";
      const marbleHz =
        (spec.warmth > 0.7 ? 740 : 1080) *
        pitchMul *
        (1.12 - this.config.thock * 0.22);
      marbleOsc.frequency.setValueAtTime(marbleHz * 1.35, now);
      marbleOsc.frequency.exponentialRampToValueAtTime(
        marbleHz * 0.78,
        now + 0.022,
      );
      marbleGain.gain.setValueAtTime(0.0001, now);
      marbleGain.gain.linearRampToValueAtTime(
        isSpace ? 0.22 : 0.18,
        now + 0.0018,
      );
      marbleGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
      marbleOsc.connect(marbleGain).connect(panner);
      marbleOsc.start(now);
      marbleOsc.stop(now + 0.032);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value =
        spec.clickFreqHz * pitchMul * (1.18 - this.config.thock * 0.35);
      filter.Q.value = spec.warmth > 0.7 ? 1.8 : 2.6;
      const noiseGain = ctx.createGain();
      const clickAmp = (isSpace ? 0.44 : 0.34) * (1.22 - spec.warmth * 0.25);
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(clickAmp, now + 0.0012);
      noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);
      noise.connect(filter).connect(noiseGain).connect(panner);
      noise.start(now);
      noise.stop(now + 0.03);

      if (key.stabilized) {
        const stabNoise = ctx.createBufferSource();
        stabNoise.buffer = this.noiseBuffer;
        const stabFilter = ctx.createBiquadFilter();
        stabFilter.type = "bandpass";
        stabFilter.frequency.value = 3400 * pitchMul;
        stabFilter.Q.value = 3.2;
        const stabGain = ctx.createGain();
        stabGain.gain.setValueAtTime(0.0001, now + 0.003);
        stabGain.gain.linearRampToValueAtTime(0.075, now + 0.005);
        stabGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);
        stabNoise.connect(stabFilter).connect(stabGain).connect(panner);
        stabNoise.start(now + 0.003);
        stabNoise.stop(now + 0.022);
      }
    } else {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = spec.releaseFreqHz * pitchMul;
      filter.Q.value = 2.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(isSpace ? 0.14 : 0.1, now + 0.0015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);
      noise.connect(filter).connect(gain).connect(panner);
      noise.start(now);
      noise.stop(now + 0.024);
    }

    this.lastHitMs = performance.now();
  }

  sampleSpectrum(
    outHeights: Float32Array,
    baseWeights: readonly number[],
  ): boolean {
    const age = performance.now() - this.lastHitMs;
    if (!this.analyser || age > 340) {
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
      outHeights[i] = Math.min(34, 4 + (binVal * 0.12 + weight * 0.36) * decay);
    }
    return true;
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.analyser = null;
      this.noiseBuffer = null;
    }
  }
}
