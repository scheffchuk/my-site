import {
  createPlaybackAudioContext,
  touchPlaybackAudio,
  unlockPlaybackAudio,
} from "@/lib/audio-session.client";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = createPlaybackAudioContext({ latencyHint: "interactive" });
  }
  if (!sharedCtx) return null;
  unlockPlaybackAudio(sharedCtx, true);
  return sharedCtx;
}

function triggerSwitchClick(ctx: AudioContext, armed: boolean) {
  touchPlaybackAudio();
  const now = ctx.currentTime;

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

export function playSwitchClick(armed: boolean) {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === "running") {
    triggerSwitchClick(ctx, armed);
    return;
  }

  ctx
    .resume()
    .then(() => {
      if (ctx.state === "running") {
        triggerSwitchClick(ctx, armed);
      }
    })
    .catch(() => {});
}
