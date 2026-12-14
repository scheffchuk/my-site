export type StepEvent = {
  surface: number;
  intensity: number;
  run: number;
  side: number;
};

// Slots in the lossless Footsteps v2 bank, in seconds. See scripts/hunters-dream/footsteps.py.
type Clips = { start: number; count: number; slot: number };
const stone = { start: 0, count: 8, slot: 0.5 };
const path = { start: 4, count: 6, slot: 0.5 };
const timber = { start: 7, count: 6, slot: 0.5 };
const flowers = { start: 10, count: 6, slot: 0.5 };
const coat = { start: 13, count: 6, slot: 1 };
const leaves = { start: 19, count: 4, slot: 1.5 };
const scuff = { start: 25, count: 2, slot: 0.5 };
const movementVolume = 0.25;

type SurfaceProfile = {
  name: string;
  clips: Clips;
  gain: number;
  lowpass?: number;
};

// Same surface bytes as nav.py. Stairs share the paving boots. Rugs damp the
// same timber contact that plays on the floorboards underneath.
const profiles: Record<number, SurfaceProfile> = {
  1: { name: "stone", clips: stone, gain: 0.62 },
  2: { name: "earth", clips: path, gain: 0.42, lowpass: 3600 },
  3: { name: "grass", clips: flowers, gain: 0.25 },
  4: { name: "wood", clips: timber, gain: 0.49 },
  5: { name: "carpet", clips: timber, gain: 0.29, lowpass: 1450 },
  6: { name: "stairs", clips: stone, gain: 0.62 },
  7: { name: "gravel", clips: path, gain: 0.54 },
};

export function footstepProfile(surface: number): SurfaceProfile {
  return profiles[surface] ?? profiles[1];
}

// Recreate the preview's early reflections once per space. A short, diffuse
// stereo tail keeps individual heel strikes distinct, even on the stairs.
function reflections(
  ctx: AudioContext,
  master: GainNode,
  noise: Float32Array,
  indoors: boolean,
) {
  const rate = ctx.sampleRate;
  const decay = indoors ? 0.096 : 0.054;
  const start = Math.round(rate * (indoors ? 0.012 : 0.025));
  const impulse = ctx.createBuffer(
    2,
    Math.ceil(5 * decay * rate) + start,
    rate,
  );
  const low = 1 - Math.exp((-2 * Math.PI * (indoors ? 130 : 195)) / rate);
  const high = 1 - Math.exp((-2 * Math.PI * 4910) / rate);
  for (let channel = 0; channel < 2; channel++) {
    const out = impulse.getChannelData(channel);
    let bass = 0,
      treble = 0,
      energy = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate;
      const n = noise[i + channel * rate];
      bass += (n - bass) * low;
      treble += (n - treble) * high;
      out[i] =
        (treble - bass) * Math.exp(-t / decay) * (1 - Math.exp(-t / 0.005));
      energy += out[i] ** 2;
    }
    const scale = 1 / Math.sqrt(energy);
    for (let i = start; i < out.length; i++) out[i] *= scale;
    for (const [time, gain] of [
      [0.009, -0.24],
      [0.019, 0.38],
      [0.036, -0.31],
      [0.064, 0.23],
    ])
      out[Math.round(rate * time)] += gain;
  }
  const room = ctx.createConvolver();
  room.normalize = false;
  room.buffer = impulse;
  const send = ctx.createGain();
  send.gain.value = (indoors ? 0.251 : 0.178) * Math.SQRT1_2;
  send.connect(room).connect(master);
  return send;
}

export function createDreamAudio(
  loadFootsteps: () => Promise<ArrayBuffer>,
  attachMusic?: (track: HTMLAudioElement) => (() => void) | undefined,
) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let music: HTMLAudioElement | null = null;
  let releaseMusic: (() => void) | undefined;
  let windGain: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let hearthGain: GainNode | null = null;
  let garden: GainNode | null = null;
  let workshop: GainNode | null = null;
  let indoors = false;
  let pending: Promise<ArrayBuffer | null> | null = null;
  let bank: AudioBuffer | null = null;
  const heelPeaks = new Map<number, number>();
  let enabled = true;
  let active = false;
  let disposed = false;
  let stepIndex = 0;
  let brushIndex = 0;
  let stopIndex = 0;
  let nextBrush = 0;
  let lastStep = -Infinity;
  let lastSide = 1;
  const voices = new Map<AudioBufferSourceNode, GainNode>();

  // Preload the small movement bank alongside the scene.
  function preload() {
    return (pending ??= loadFootsteps().catch(() => null));
  }

  async function decode(audio: AudioContext) {
    try {
      const bytes = await preload();
      if (disposed || !bytes) return;
      const buffer = await audio.decodeAudioData(bytes);
      if (disposed || buffer.duration < 26 - 0.001) return;
      // Measure the first 40 ms once at the device rate. Knowing each peak
      // ahead of time avoids adding compressor latency to the foot plant.
      const samples = buffer.getChannelData(0);
      for (const { start, count, slot } of [stone, path, timber, flowers]) {
        for (let i = 0; i < count; i++) {
          const offset = start + i * slot;
          const end = Math.round((offset + 0.04) * buffer.sampleRate);
          let peak = 0;
          for (let j = Math.round(offset * buffer.sampleRate); j < end; j++)
            peak = Math.max(peak, Math.abs(samples[j]));
          heelPeaks.set(offset, peak);
        }
      }
      bank = buffer;
    } catch {
      // An unavailable optional recording must not interrupt navigation or ambience.
    } finally {
      pending = null;
    }
  }

  function syncVolume() {
    if (!ctx || !master) return;
    if (!enabled || !active) music?.pause();
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(enabled && active ? 0.65 : 0, now, 0.06);
  }

  function unlock() {
    if (disposed || !enabled) return;
    if (typeof window === "undefined") return;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return;
    if (!ctx) {
      try {
        ctx = new AudioCtor();
      } catch {
        return;
      }
      void decode(ctx);
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      syncVolume();

      // Stream the long track through the same mute control as the effects.
      // Keeping the media element alive preserves its position across views.
      if (attachMusic) {
        try {
          const track = new window.Audio();
          track.preload = "none";
          track.loop = true;
          const level = ctx.createGain();
          level.gain.value = 0.32;
          ctx.createMediaElementSource(track).connect(level).connect(master);
          releaseMusic = attachMusic(track);
          music = track;
        } catch {
          // An unavailable media source must leave the rest of the mix usable.
        }
      }

      const length = Math.floor(ctx.sampleRate * 2);
      const noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let seed = 0x5f3759df;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 0xffffffff) * 2 - 1;
      }
      garden = reflections(ctx, master, data, false);
      workshop = reflections(ctx, master, data, true);

      // Subtle night wind loop.
      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.value = 310;
      windFilter.Q.value = 1.9;
      windGain = ctx.createGain();
      windGain.gain.value = 0.028;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();

      // Workshop room & hearth crackle tone.
      const hearthSource = ctx.createBufferSource();
      hearthSource.buffer = noiseBuffer;
      hearthSource.loop = true;
      const hearthFilter = ctx.createBiquadFilter();
      hearthFilter.type = "bandpass";
      hearthFilter.frequency.value = 980;
      hearthFilter.Q.value = 0.9;
      hearthGain = ctx.createGain();
      hearthGain.gain.value = 0;
      hearthSource.connect(hearthFilter);
      hearthFilter.connect(hearthGain);
      hearthGain.connect(master);
      hearthSource.start();
    }
    if (ctx.state !== "running" && ctx.state !== "closed") {
      void ctx.resume().catch(() => {});
    }
    if (active && music?.paused && !music.error) {
      // A direct visit can require a gesture. The next input retries playback.
      void music.play().catch(() => {});
    }
  }

  function setEnabled(next: boolean) {
    if (disposed) return;
    const unmuting = next && !enabled;
    enabled = next;
    if (unmuting) unlock();
    if (!next) resetMovement();
    else if (!ctx) void preload();
    else if (!pending && !bank) void decode(ctx);
    syncVolume();
  }

  function update(inside: boolean, audible: boolean, time: number) {
    if (active !== audible) {
      active = audible;
      if (!active) resetMovement();
      else if (attachMusic) unlock();
      syncVolume();
    }
    indoors = inside;
    if (!enabled || !active || ctx?.state !== "running") return;
    if (!windFilter || !windGain || !hearthGain) return;
    const now = ctx.currentTime;
    const gust =
      0.78 + 0.22 * Math.sin(time * 0.37) + 0.14 * Math.sin(time * 0.83);
    windFilter.frequency.setTargetAtTime(
      inside ? 160 : 270 + 95 * gust,
      now,
      0.25,
    );
    windGain.gain.setTargetAtTime(inside ? 0.011 : 0.032 * gust, now, 0.25);
    hearthGain.gain.setTargetAtTime(inside ? 0.011 : 0, now, 0.2);
  }

  function play(
    clips: Clips,
    index: number,
    level: number,
    pan: number,
    rate: number,
    options: { lowpass?: number; delay?: number } = {},
  ) {
    if (!ctx || !bank || !master) return;
    const source = ctx.createBufferSource();
    source.buffer = bank;
    source.playbackRate.value = rate;
    const offset = clips.start + (index % clips.count) * clips.slot;
    const when = ctx.currentTime + (options.delay ?? 0);
    const gain = ctx.createGain();
    const peak = heelPeaks.get(offset);
    // Scale the heel ceiling with the rest of the take to preserve the attack.
    const full = level * 7.5 * movementVolume;
    const ceiling = 1.4 * movementVolume;
    if (peak && peak * full > ceiling) {
      gain.gain.value = ceiling / peak;
      gain.gain.setTargetAtTime(full, when + 0.035 / rate, 0.005);
    } else gain.gain.value = full;
    if (options.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = options.lowpass;
      source.connect(filter).connect(gain);
    } else {
      source.connect(gain);
    }
    const reflection = indoors ? workshop : garden;
    if (peak !== undefined && reflection) gain.connect(reflection);
    if (ctx.createStereoPanner) {
      const position = ctx.createStereoPanner();
      position.pan.value = pan;
      gain.connect(position).connect(master);
    } else {
      gain.connect(master);
    }
    voices.set(source, gain);
    source.onended = () => voices.delete(source);
    // The recordings have a short lead-in. Skip its first 8 ms at contact.
    const trim = clips.slot === 0.5 ? 0.008 : 0;
    source.start(when, offset + trim, clips.slot - trim);
  }

  function step({ surface, intensity, run, side }: StepEvent) {
    if (!enabled || !active || !bank || ctx?.state !== "running") return;
    const profile = footstepProfile(surface);
    const weight = Math.min(1, Math.max(0.22, intensity)) * (1 + 0.13 * run);
    const index = stepIndex++;
    const rate = 1 + run * 0.06 + (((index * 3) % 7) - 3) * 0.004;
    lastStep = ctx.currentTime;
    lastSide = side;
    play(profile.clips, index, profile.gain * weight, side * 0.09, rate, {
      lowpass: profile.lowpass,
    });

    // The coat swings forward during one stride and returns more quietly.
    // Let one brush span several steps through the flower field.
    const swish = side < 0 ? 0.056 : 0.016;
    play(coat, index, swish * weight, side * 0.14, rate + 0.19 * run, {
      delay: 0.12 - 0.07 * run,
    });
    if (surface === 3 && lastStep >= nextBrush) {
      play(leaves, brushIndex++, 0.14 * weight, side * 0.4, rate);
      nextBrush = lastStep + 1.14;
    }
  }

  function settle() {
    if (!enabled || !active || ctx?.state !== "running") return;
    if (ctx.currentTime - lastStep < 0.75) {
      play(scuff, stopIndex++, 0.16, -lastSide * 0.09, 1);
    }
    lastStep = -Infinity;
  }

  // Flight, teleports, muting and paused controls must not trigger a stop scuff.
  function resetMovement() {
    nextBrush = 0;
    lastStep = -Infinity;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [source, gain] of voices) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.006);
      source.stop(now + 0.03);
    }
    voices.clear();
  }

  function gate() {
    if (!enabled || !active || disposed) return;
    const audio = ctx;
    if (!audio || !master || audio.state !== "running") return;
    const now = audio.currentTime;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(210, now + 0.9);
    filter.Q.value = 5.5;
    const env = audio.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.09, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    filter.connect(env);
    env.connect(master);
    for (const ratio of [1, 1.018]) {
      const osc = audio.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(168 * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(112 * ratio, now + 0.92);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.96);
    }
  }

  function dispose() {
    disposed = true;
    active = false;
    if (music) {
      music.pause();
      releaseMusic?.();
      music.removeAttribute("src");
      music.load();
      music = null;
    }
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
    master = windGain = windFilter = hearthGain = null;
    garden = workshop = null;
    voices.clear();
    bank = null;
    pending = null;
  }

  return {
    unlock,
    setEnabled,
    update,
    step,
    settle,
    resetMovement,
    gate,
    dispose,
  };
}
