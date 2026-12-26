let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/** Synthesizes a subtle tactile mechanical detent click when sliding the frost alarm switch. */
export function playSwitchClick(armed: boolean) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Short damped ABS slide click (filtered noise impulse)
  const length = Math.floor(ctx.sampleRate * 0.022);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const ch = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.exp((-i / length) * 9);
    ch[i] = (Math.random() * 2 - 1) * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(armed ? 2100 : 1650, now);
  filter.Q.setValueAtTime(2.4, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.12, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);

  // Subtle low plastic housing thump
  const osc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(armed ? 215 : 175, now);
  osc.frequency.exponentialRampToValueAtTime(72, now + 0.028);
  thumpGain.gain.setValueAtTime(0.075, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

  osc.connect(thumpGain);
  thumpGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.03);
}
