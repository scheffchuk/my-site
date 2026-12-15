export type ListenerPose = {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  ux: number;
  uy: number;
  uz: number;
};

type Position = readonly [number, number, number];
type Mix = { master: GainNode; garden: GainNode; workshop: GainNode };
type Clip = [start: number, end: number];

// Each loop has half a second of circular padding at both ends. See ambience.py.
const fire: Clip = [0.5, 23.5];
const embers: Clip = [24.5, 43.5];
const wind: Clip = [44.5, 81.5];
const bath: Clip = [82.5, 99.5];
const wick: Clip = [100.5, 113.5];
const gateStart = 114;
const hearth: Position = [4.88, 44.08, -18.38];
export const gatePosition: Position = [2.54, 35.3, 27.54];
export const doorPosition: Position = [0.5, 44.5, -9.5];

function distance(p: ListenerPose, [x, y, z]: Position) {
  return Math.hypot(p.x - x, p.y - y, p.z - z);
}

function fade(distance: number, from: number, to: number) {
  const t = Math.min(1, Math.max(0, (distance - from) / (to - from)));
  return 1 - t * t * (3 - 2 * t);
}

function positionListener(ctx: AudioContext, p: ListenerPose) {
  const l = ctx.listener;
  if (!l) return;
  if (!l.positionX) {
    l.setPosition(p.x, p.y, p.z);
    l.setOrientation(p.fx, p.fy, p.fz, p.ux, p.uy, p.uz);
    return;
  }
  const now = ctx.currentTime;
  l.positionX.setTargetAtTime(p.x, now, 0.04);
  l.positionY.setTargetAtTime(p.y, now, 0.04);
  l.positionZ.setTargetAtTime(p.z, now, 0.04);
  l.forwardX.setTargetAtTime(p.fx, now, 0.04);
  l.forwardY.setTargetAtTime(p.fy, now, 0.04);
  l.forwardZ.setTargetAtTime(p.fz, now, 0.04);
  l.upX.setTargetAtTime(p.ux, now, 0.04);
  l.upY.setTargetAtTime(p.uy, now, 0.04);
  l.upZ.setTargetAtTime(p.uz, now, 0.04);
}

function spatial(
  ctx: AudioContext,
  input: GainNode,
  pos: Position,
  refDistance?: number,
) {
  if (!ctx.createPanner) return input;
  const panner = ctx.createPanner();
  panner.panningModel = "HRTF";
  // Continuous sources have their own falloff and wall occlusion. The gate
  // follows the listener during its swing using native distance attenuation.
  if (refDistance) panner.refDistance = refDistance;
  else panner.rolloffFactor = 0;
  if (panner.positionX) {
    panner.positionX.value = pos[0];
    panner.positionY.value = pos[1];
    panner.positionZ.value = pos[2];
  } else panner.setPosition(...pos);
  return input.connect(panner);
}

function environment(ctx: AudioContext, mix: Mix, bank: AudioBuffer) {
  const loops: AudioBufferSourceNode[] = [];
  let gateVoice: { source: AudioBufferSourceNode; gain: GainNode } | undefined;
  function loop([start, end]: Clip, output: AudioNode, offset = 0, rate = 1) {
    const source = ctx.createBufferSource();
    source.buffer = bank;
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = end;
    source.playbackRate.value = rate;
    source.connect(output);
    source.start(0, start + offset);
    loops.push(source);
  }

  function emitter(
    pos: Position,
    level: number,
    near: number,
    reach: number,
    cutoff: number,
    room = mix.garden,
  ) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    filter.Q.value = -3;
    const volume = ctx.createGain();
    volume.gain.value = 0;
    filter.connect(volume);
    const direct = spatial(ctx, volume, pos);
    direct.connect(mix.master);
    const reflection = ctx.createGain();
    reflection.gain.value = room === mix.workshop ? 0.8 : 0.25;
    direct.connect(reflection).connect(room);

    function update(p: ListenerPose, openness: number) {
      const d = distance(p, pos);
      const falloff = (near / Math.max(near, d)) * fade(d, reach * 0.6, reach);
      const gain = level * falloff * openness;
      const clarity = fade(d, near, reach) * openness;
      volume.gain.setTargetAtTime(gain, ctx.currentTime, 0.12);
      filter.frequency.setTargetAtTime(
        450 + (cutoff - 450) * clarity,
        ctx.currentTime,
        0.15,
      );
    }
    return { filter, update };
  }

  // Two independent recordings share the same firebox and early reflections.
  // At 23 and 19 seconds the layers line up again only after 7 min 17 s.
  const fireplace = emitter(hearth, 0.103, 2, 18, 9600, mix.workshop);
  loop(fire, fireplace.filter);
  const sparks = ctx.createGain();
  sparks.gain.value = 0.85;
  sparks.connect(fireplace.filter);
  loop(embers, sparks, 3.7);

  const water = emitter([-9.97, 38.3, -10.8], 0.056, 1.65, 9, 6500);
  loop(bath, water.filter);
  const lanterns = [
    emitter([-7.88, 39.568, -3.01], 0.035, 0.85, 3.7, 6600),
    emitter([-17.378, 38.263, 8.906], 0.035, 0.85, 3.7, 6600),
  ];
  loop(wick, lanterns[0].filter, 0.9, 0.96);
  loop(wick, lanterns[1].filter, 7.1, 1.03);
  const trees = [
    emitter([-17.5, 43.2, -3.0], 0.052, 6.5, 41, 6100),
    emitter([34, 34.5, 8], 0.052, 6.5, 41, 6100),
  ];
  loop(wind, trees[0].filter, 11.4, 0.96);
  loop(wind, trees[1].filter, 26.5, 1.03);

  const air = ctx.createBiquadFilter();
  air.type = "lowpass";
  air.Q.value = -3;
  const breeze = ctx.createGain();
  breeze.gain.value = 0;
  loop(wind, air, 2.3, 0.84);
  air.connect(breeze).connect(mix.master);

  let previous: ListenerPose | undefined;
  let wasInside = false;
  function update(inside: boolean, p: ListenerPose) {
    positionListener(ctx, p);
    if (
      previous &&
      wasInside === inside &&
      Math.hypot(previous.x - p.x, previous.y - p.y, previous.z - p.z) < 0.035
    )
      return;
    previous = p;
    wasInside = inside;
    // Spill through the workshop entrance, with the stone walls screening
    // the fire elsewhere. The rest of the garden recedes behind the door.
    const opening = fade(distance(p, doorPosition), 1, 5);
    fireplace.update(p, inside ? 1 : 0.05 + 0.61 * opening);
    const outside = inside ? 0.11 + 0.34 * opening : 1;
    water.update(p, outside);
    for (const lamp of lanterns) lamp.update(p, outside);
    for (const tree of trees) tree.update(p, outside);
    air.frequency.setTargetAtTime(300 + 1250 * outside, ctx.currentTime, 0.25);
    breeze.gain.setTargetAtTime(0.034 * outside, ctx.currentTime, 0.25);
  }

  function gate() {
    if (gateVoice) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.2;
    const direct = spatial(ctx, gain, gatePosition, 3.5);
    direct.connect(mix.master);
    direct.connect(mix.garden);
    const voice = ctx.createBufferSource();
    voice.buffer = bank;
    voice.connect(gain);
    voice.onended = () => {
      if (gateVoice?.source === voice) gateVoice = undefined;
    };
    gateVoice = { source: voice, gain };
    voice.start(0, gateStart, 2);
  }

  function stopGate() {
    if (!gateVoice) return;
    const now = ctx.currentTime;
    gateVoice.gain.gain.setTargetAtTime(0, now, 0.006);
    gateVoice.source.stop(now + 0.03);
    gateVoice = undefined;
  }

  function dispose() {
    stopGate();
    for (const source of loops) source.stop();
  }

  return { update, gate, stopGate, dispose };
}

export function createAmbience(load: () => Promise<ArrayBuffer>) {
  let scene: ReturnType<typeof environment> | undefined;
  let pending = false;
  let disposed = false;

  async function connect(ctx: AudioContext, mix: Mix) {
    if (disposed || pending || scene) return;
    pending = true;
    try {
      const bytes = await load();
      if (disposed) return;
      const bank = await ctx.decodeAudioData(bytes);
      if (disposed || bank.duration < gateStart + 1.9) return;
      scene = environment(ctx, mix, bank);
    } catch {
      // Music and foot contacts remain independent. Re-enabling sound retries.
    } finally {
      pending = false;
    }
  }

  return {
    connect,
    update: (inside: boolean, pose: ListenerPose) =>
      scene?.update(inside, pose),
    gate: () => scene?.gate(),
    stopGate: () => scene?.stopGate(),
    dispose() {
      disposed = true;
      scene?.dispose();
      scene = undefined;
    },
  };
}
