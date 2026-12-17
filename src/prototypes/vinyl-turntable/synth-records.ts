import { TAU } from "./data";
import { createSeededRng } from "./dsp-math";
import type { SynthPresetId } from "./types";

export interface RawStereoTrack {
  L: Float32Array;
  R: Float32Array;
  title: string;
}

interface StereoBuffer {
  L: Float32Array;
  R: Float32Array;
  fs: number;
  length: number;
}

function midiToHz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

function createStereoBuffer(fs: number, durationSec: number): StereoBuffer {
  const length = Math.round(fs * durationSec);
  return {
    L: new Float32Array(length),
    R: new Float32Array(length),
    fs,
    length,
  };
}

function equalPowerPan(pan: number): [number, number] {
  const angle = ((pan + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

function mixVoice(
  buf: StereoBuffer,
  startSec: number,
  holdSec: number,
  releaseSec: number,
  pan: number,
  sampleAt: (t: number) => number,
): void {
  const startIdx = Math.round(startSec * buf.fs);
  const count = Math.round((holdSec + releaseSec) * buf.fs);
  const [gainL, gainR] = equalPowerPan(pan);
  for (let i = 0; i < count && startIdx + i < buf.length; i++) {
    const idx = startIdx + i;
    if (idx < 0) continue;
    const t = i / buf.fs;
    const release =
      t > holdSec ? Math.exp((-(t - holdSec) * 5) / releaseSec) : 1;
    const attack = Math.min(1, t * 380);
    const sample = sampleAt(t) * release * attack;
    buf.L[idx] = buf.L[idx]! + sample * gainL;
    buf.R[idx] = buf.R[idx]! + sample * gainR;
  }
}

function rhodesTone(
  buf: StereoBuffer,
  t0: number,
  midi: number,
  dur: number,
  amp: number,
  pan = 0,
): void {
  const f = midiToHz(midi);
  mixVoice(buf, t0, dur, 0.55, pan, (t) => {
    const body = Math.sin(
      TAU * f * t +
        (1.35 * Math.exp(-t * 4.8) + 0.25) * Math.sin(TAU * f * t) +
        0.42 * Math.exp(-t * 24) * Math.sin(TAU * f * 12 * t),
    );
    return amp * Math.exp(-t * 1.75) * body;
  });
}

function warmBass(
  buf: StereoBuffer,
  t0: number,
  midi: number,
  dur: number,
  amp: number,
): void {
  const f = midiToHz(midi);
  mixVoice(buf, t0, dur, 0.09, 0, (t) => {
    const tone = Math.sin(
      TAU * f * t + 0.55 * Math.exp(-t * 8.5) * Math.sin(TAU * 2 * f * t),
    );
    return amp * Math.exp(-t * 1.15) * tone;
  });
}

function kickDrum(buf: StereoBuffer, t0: number, amp: number): void {
  mixVoice(buf, t0, 0.34, 0.05, 0, (t) => {
    const phase = 46 * t - (108 / 27) * (Math.exp(-t * 27) - 1);
    return amp * Math.exp(-t * 8.2) * Math.sin(TAU * phase);
  });
}

function brushSnare(
  buf: StereoBuffer,
  t0: number,
  amp: number,
  rand: () => number,
): void {
  let lp = 0;
  mixVoice(buf, t0, 0.19, 0.05, 0.08, (t) => {
    const white = rand() * 2 - 1;
    lp += 0.34 * (white - lp);
    const snap = 0.78 * (white - lp) * Math.exp(-t * 21);
    const body = 0.55 * Math.sin(TAU * 188 * t) * Math.exp(-t * 29);
    return amp * (snap + body);
  });
}

function hiHat(
  buf: StereoBuffer,
  t0: number,
  amp: number,
  rand: () => number,
  pan: number,
): void {
  let prev = 0;
  mixVoice(buf, t0, 0.045, 0.03, pan, (t) => {
    const white = rand() * 2 - 1;
    const hp = white - prev;
    prev = white;
    return amp * hp * Math.exp(-t * 68);
  });
}

function bellPluck(
  buf: StereoBuffer,
  t0: number,
  midi: number,
  dur: number,
  amp: number,
  pan: number,
): void {
  const f = midiToHz(midi);
  mixVoice(buf, t0, dur, 0.42, pan, (t) => {
    let sum = 0;
    for (let h = 1; h <= 5; h++) {
      sum += (Math.sin(TAU * f * h * t) * Math.exp(-t * (1.9 + 2.1 * h))) / h;
    }
    return amp * sum;
  });
}

function analogPad(
  buf: StereoBuffer,
  t0: number,
  midi: number,
  dur: number,
  amp: number,
  pan: number,
): void {
  const f = midiToHz(midi);
  mixVoice(buf, t0, dur, 1.1, pan, (t) => {
    const swell = Math.min(1, t / 0.75);
    const voice =
      Math.sin(TAU * f * t) +
      0.48 * Math.sin(TAU * f * 1.004 * t + 0.9) +
      0.28 * Math.sin(TAU * f * 2.002 * t);
    return (amp * swell * voice) / 1.76;
  });
}

function normalizeTrack(buf: StereoBuffer, title: string): RawStereoTrack {
  let peak = 1e-9;
  for (let i = 0; i < buf.length; i++) {
    peak = Math.max(peak, Math.abs(buf.L[i]!), Math.abs(buf.R[i]!));
  }
  const scale = 0.88 / peak;
  const fadeSamples = Math.round(0.02 * buf.fs);
  for (let i = 0; i < buf.length; i++) {
    const win = Math.min(
      1,
      i / fadeSamples,
      (buf.length - 1 - i) / fadeSamples,
    );
    buf.L[i] = buf.L[i]! * scale * win;
    buf.R[i] = buf.R[i]! * scale * win;
  }
  return { L: buf.L, R: buf.R, title };
}

function buildWarmRhodesGroove(fs: number): RawStereoTrack {
  const bpm = 86;
  const beat = 60 / bpm;
  const bars = 12;
  const buf = createStereoBuffer(fs, bars * 4 * beat + 1.5);
  const rand = createSeededRng(17);

  // Warm jazz-tinted progression (Fmaj9 -> Em7 -> Dm9 -> G13)
  const chords: readonly [number, readonly number[]][] = [
    [53, [64, 67, 69, 72, 76]],
    [52, [62, 67, 71, 74]],
    [50, [60, 64, 69, 72, 76]],
    [55, [62, 65, 69, 71, 76]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat;
    const [root, notes] = chords[bar % chords.length]!;
    const swing = beat * 0.15;

    notes.forEach((n, idx) => {
      rhodesTone(buf, t + idx * 0.014, n, beat * 1.85, 0.15, (idx - 2) * 0.28);
    });
    notes.slice(1).forEach((n, idx) => {
      rhodesTone(
        buf,
        t + beat * 2.5 + swing + idx * 0.011,
        n,
        beat * 1.15,
        0.11,
        (1.5 - idx) * 0.35,
      );
    });

    if (bar >= 1) {
      warmBass(buf, t, root - 12, beat * 1.4, 0.48);
      warmBass(buf, t + beat * 1.5 + swing, root - 12, beat * 0.45, 0.34);
      warmBass(buf, t + beat * 2.5 + swing, root - 5, beat * 0.9, 0.38);
      warmBass(buf, t + beat * 3.5 + swing, root - 7, beat * 0.4, 0.28);
    }

    if (bar >= 2 && bar < bars - 1) {
      kickDrum(buf, t, 0.85);
      kickDrum(buf, t + beat * 2.5 + swing, 0.7);
      brushSnare(buf, t + beat, 0.48, rand);
      brushSnare(buf, t + beat * 3, 0.52, rand);
      for (let step = 0; step < 8; step++) {
        hiHat(
          buf,
          t + (step * beat) / 2 + (step % 2 ? swing : 0),
          step % 2 ? 0.22 : 0.36,
          rand,
          0.32,
        );
      }
    }

    if (bar >= 4 && bar % 2 === 0) {
      const motif = [79, 81, 84, 83];
      motif.forEach((n, i) => {
        bellPluck(
          buf,
          t + beat * (0.75 + i * 0.75),
          n - (bar % 4 ? 2 : 0),
          0.45,
          0.14,
          i % 2 ? 0.55 : -0.55,
        );
      });
    }
  }

  return normalizeTrack(buf, "Warm Rhodes Groove");
}

function buildCalibrationBand(fs: number): RawStereoTrack {
  const buf = createStereoBuffer(fs, 18);
  const addSegment = (
    t0: number,
    t1: number,
    gen: (t: number) => [number, number],
  ) => {
    const start = Math.round(t0 * fs);
    const end = Math.min(buf.length, Math.round(t1 * fs));
    for (let i = start; i < end; i++) {
      const t = i / fs - t0;
      const win = Math.min(1, t / 0.01, (t1 - t0 - t) / 0.01);
      const [l, r] = gen(t);
      buf.L[i] = buf.L[i]! + l * win;
      buf.R[i] = buf.R[i]! + r * win;
    }
  };

  // 1 kHz reference, L/R channel ID, log sweep (40 Hz - 16 kHz), vertical phase test, silent groove
  addSegment(0.4, 3.0, (t) => {
    const s = 0.32 * Math.sin(TAU * 1000 * t);
    return [s, s];
  });
  addSegment(3.4, 5.2, (t) => [0.32 * Math.sin(TAU * 1000 * t), 0]);
  addSegment(5.6, 7.4, (t) => [0, 0.32 * Math.sin(TAU * 1000 * t)]);
  addSegment(7.8, 13.8, (t) => {
    const k = Math.log(400) / 6;
    const s = 0.2 * Math.sin((TAU * 40 * (Math.exp(k * t) - 1)) / k);
    return [s, s];
  });
  addSegment(14.2, 16.0, (t) => {
    const s = 0.42 * Math.sin(TAU * 315 * t);
    return [s, -s];
  });
  return { L: buf.L, R: buf.R, title: "Calibration Band" };
}

function buildNocturnalArps(fs: number): RawStereoTrack {
  const bpm = 110;
  const beat = 60 / bpm;
  const bars = 14;
  const buf = createStereoBuffer(fs, bars * 4 * beat + 2);
  const rand = createSeededRng(31);

  const prog: readonly [number, readonly number[]][] = [
    [45, [57, 60, 64, 67, 71]],
    [41, [57, 60, 65, 69, 72]],
    [48, [55, 60, 64, 67, 74]],
    [43, [55, 59, 62, 67, 71]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat;
    const [root, chord] = prog[bar % prog.length]!;
    chord.slice(0, 4).forEach((n, idx) => {
      analogPad(buf, t, n, beat * 4, 0.075, (idx - 1.5) * 0.48);
    });
    for (let s = 0; s < 16; s++) {
      const idx = [0, 2, 4, 1, 3, 4, 2, 1][s % 8]!;
      const note = chord[idx]! + (s % 8 > 4 ? 12 : 0) + (bar >= 6 ? 12 : 0);
      bellPluck(
        buf,
        t + (s * beat) / 4,
        note,
        0.2,
        0.19,
        Math.sin(s * 1.2 + bar),
      );
    }
    if (bar >= 2) {
      warmBass(buf, t, root - 12, beat * 1.8, 0.48);
      warmBass(buf, t + beat * 2, root - 12, beat * 0.85, 0.38);
      warmBass(buf, t + beat * 3, root, beat * 0.85, 0.32);
    }
    if (bar >= 4 && bar < bars - 1) {
      for (let q = 0; q < 4; q++) {
        kickDrum(buf, t + q * beat, 0.78);
        hiHat(buf, t + (q + 0.5) * beat, 0.4, rand, -0.28);
      }
      brushSnare(buf, t + beat, 0.38, rand);
      brushSnare(buf, t + beat * 3, 0.42, rand);
    }
  }

  return normalizeTrack(buf, "Nocturnal Arps");
}

function buildRainOnShibuya(fs: number): RawStereoTrack {
  const bpm = 76;
  const beat = 60 / bpm;
  const bars = 12;
  const buf = createStereoBuffer(fs, bars * 4 * beat + 2);
  const rand = createSeededRng(53);

  const prog: readonly [number, readonly number[]][] = [
    [48, [60, 64, 67, 71, 74]],
    [45, [57, 60, 64, 69, 72]],
    [41, [57, 60, 65, 69, 74]],
    [43, [59, 62, 67, 71, 74]],
  ];

  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat;
    const [root, notes] = prog[bar % prog.length]!;
    notes.forEach((n, idx) => {
      analogPad(buf, t, n, beat * 3.8, 0.065, (idx - 2) * 0.36);
      rhodesTone(
        buf,
        t + idx * 0.06,
        n + 12,
        beat * 1.4,
        0.1,
        (2 - idx) * 0.35,
      );
    });
    warmBass(buf, t, root - 12, beat * 2.5, 0.44);
    warmBass(buf, t + beat * 2.75, root - 5, beat * 1.1, 0.32);
    if (bar >= 2 && bar < bars - 1) {
      kickDrum(buf, t, 0.7);
      kickDrum(buf, t + beat * 2.75, 0.55);
      brushSnare(buf, t + beat * 2, 0.36, rand);
      for (let i = 0; i < 8; i++) {
        hiHat(
          buf,
          t + (i * beat) / 2,
          i % 2 ? 0.16 : 0.24,
          rand,
          (i % 2 ? 1 : -1) * 0.4,
        );
      }
    }
  }
  return normalizeTrack(buf, "Rain on Shibuya");
}

function buildHarmonicEtude(fs: number): RawStereoTrack {
  const bpm = 98;
  const beat = 60 / bpm;
  const bars = 12;
  const buf = createStereoBuffer(fs, bars * 4 * beat + 2);
  const scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];

  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat;
    const baseIdx = (bar * 2) % 5;
    analogPad(buf, t, scale[baseIdx]! - 12, beat * 4, 0.12, -0.35);
    analogPad(buf, t, scale[baseIdx + 2]! - 12, beat * 4, 0.1, 0.35);
    for (let step = 0; step < 12; step++) {
      const note =
        scale[(baseIdx + [0, 2, 4, 3, 5, 2][step % 6]!) % scale.length]!;
      bellPluck(
        buf,
        t + (step * beat) / 3,
        note,
        0.38,
        0.18,
        Math.cos(step * 0.9 + bar) * 0.65,
      );
    }
    warmBass(buf, t, scale[baseIdx]! - 24, beat * 3.5, 0.45);
  }
  return normalizeTrack(buf, "Harmonic Etude");
}

export function synthesizePresetTracks(
  presetId: SynthPresetId,
  fs: number,
): RawStereoTrack[] {
  if (presetId === "glass-nocturne") {
    return [buildRainOnShibuya(fs), buildHarmonicEtude(fs)];
  }
  return [
    buildWarmRhodesGroove(fs),
    buildCalibrationBand(fs),
    buildNocturnalArps(fs),
  ];
}
