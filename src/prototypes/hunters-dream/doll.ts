import { Vector3, type PerspectiveCamera } from "three";

export const dollPosition = new Vector3(-6.51, 40.31, -2.12);

// Keep the breath before each phrase and the natural decay after it.
const lines = {
  welcome: { file: "doll-welcome-home.mp3", offset: 0.2, seconds: 2.4 },
  desire: { file: "doll-desire.mp3", offset: 0.45, seconds: 2.2 },
  church: { file: "doll-love.mp3", offset: 0.05, seconds: 2.9 },
  gods: { file: "doll-love.mp3", offset: 2.95, seconds: 2.75 },
  creations: { file: "doll-love.mp3", offset: 6.45, seconds: 3.9 },
  doll: { file: "doll-love.mp3", offset: 10.95, seconds: 3.3 },
  loveMe: { file: "doll-love.mp3", offset: 14.7, seconds: 2.55 },
  ofCourse: { file: "doll-love.mp3", offset: 18.25, seconds: 1.45 },
  loveYou: { file: "doll-love.mp3", offset: 19.95, seconds: 1.55 },
  madeMe: { file: "doll-love.mp3", offset: 21.9, seconds: 2.05 },
} as const;
type Line = keyof typeof lines;
export type DollState = "talk" | Line | null;

const sequences: readonly (readonly Line[])[] = [
  ["welcome", "desire"],
  [
    "church",
    "gods",
    "creations",
    "doll",
    "loveMe",
    "ofCourse",
    "loveYou",
    "madeMe",
  ],
];

function speaking(state: DollState): state is Line {
  return state !== null && state !== "talk";
}

export function createDoll(
  load: (file: string) => Promise<ArrayBuffer>,
  show: (state: DollState) => void,
) {
  let state: DollState = null;
  let inReach = false;
  let enabled = true;
  let activeSequence: readonly Line[] | null = null;
  let activeIndex = 0;
  let nextSequence = 0;
  let mix:
    | {
        ctx: AudioContext;
        output: StereoPannerNode | GainNode;
        music: GainNode;
      }
    | undefined;
  let voice: { source: AudioBufferSourceNode; level: GainNode } | undefined;
  const clips = new Map<string, Promise<AudioBuffer | null>>();
  const preloaded = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  const relative = new Vector3();

  function connect(
    ctx: AudioContext,
    master: GainNode,
    garden: GainNode,
    music: GainNode,
  ) {
    const output = ctx.createStereoPanner?.() ?? ctx.createGain();
    output.connect(master);
    output.connect(garden);
    mix = { ctx, output, music };
  }

  function present(next: DollState) {
    if (state === next) return;
    state = next;
    show(next);
  }

  function prepare(line: Line, fromPreload = false) {
    if (!enabled || !mix) return;
    const file = lines[line].file;
    if (fromPreload && preloaded.has(file)) return;
    const cached = clips.get(file);
    if (cached) return cached;
    if (fromPreload) preloaded.add(file);
    const { ctx } = mix;
    const pending = load(file)
      .then((bytes) => (mix ? ctx.decodeAudioData(bytes) : null))
      .catch(() => {
        if (clips.get(file) === pending) clips.delete(file);
        return null;
      });
    clips.set(file, pending);
    return pending;
  }

  function stopVoice() {
    generation++;
    if (!voice || !mix) return;
    const now = mix.ctx.currentTime;
    voice.level.gain.setTargetAtTime(0, now, 0.008);
    voice.source.stop(now + 0.04);
    voice = undefined;
  }

  function duck(active: boolean) {
    if (!mix) return;
    const gain = mix.music.gain;
    const now = mix.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(active ? 0.56 : 1, now, active ? 0.08 : 0.25);
  }

  function cancel() {
    if (!speaking(state)) return;
    clearTimeout(timer);
    stopVoice();
    duck(false);
    activeSequence = null;
    activeIndex = 0;
    present(inReach ? "talk" : null);
  }

  function finishSequence() {
    nextSequence = (nextSequence + 1) % sequences.length;
    cancel();
    if (inReach) {
      for (const line of sequences[nextSequence]) prepare(line, true);
    }
  }

  function leave() {
    inReach = false;
    cancel();
    present(null);
  }

  function say(sequence: readonly Line[], index: number) {
    clearTimeout(timer);
    stopVoice();
    const line = sequence[index];
    activeSequence = sequence;
    activeIndex = index;
    const id = generation;
    const { file, offset, seconds } = lines[line];
    const advance = () => {
      if (index + 1 < sequence.length) say(sequence, index + 1);
      else finishSequence();
    };
    present(line);
    // Captions still advance if audio is muted, unavailable or slow to load.
    timer = setTimeout(advance, seconds * 1000);
    void prepare(line)?.then((buffer) => {
      if (generation !== id || !mix) return;
      if (!buffer) {
        // Retry a failed clip on the next conversation, never every frame.
        clips.delete(file);
        duck(false);
        return;
      }
      const { ctx, output } = mix;
      if (ctx.state !== "running") return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const level = ctx.createGain();
      level.gain.value = 0.48;
      source.connect(level).connect(output);
      voice = { source, level };
      duck(true);
      source.start(ctx.currentTime, offset, seconds);
      clearTimeout(timer);
      timer = setTimeout(advance, seconds * 1000);
    });
  }

  function interact() {
    if (state === "talk") say(sequences[nextSequence], 0);
    else if (speaking(state) && activeSequence) {
      if (activeIndex + 1 < activeSequence.length)
        say(activeSequence, activeIndex + 1);
      else finishSequence();
    }
  }

  function update(camera: PerspectiveCamera) {
    const p = camera.position;
    const x = p.x - dollPosition.x;
    const z = p.z - dollPosition.z;
    const distance = Math.hypot(x, z);
    // The Doll stands against the hedge. Don't offer Talk through it from behind.
    if (
      distance >= 3.5 ||
      Math.abs(p.y - dollPosition.y) >= 1.25 ||
      z <= -0.95
    ) {
      if (state) leave();
      return;
    }
    // Test her upper body against the actual view, including the portrait crop.
    // Give the prompt a slightly wider exit threshold to absorb camera sway.
    camera.worldToLocal(relative.copy(dollPosition));
    const view = camera.projectionMatrix.elements;
    const edge = -relative.z * (state ? 0.98 : 0.85);
    inReach =
      distance <= (state ? 2.85 : 2.55) &&
      relative.z < 0 &&
      Math.abs(relative.x) * view[0] < edge &&
      (Math.abs(relative.y) - 0.22) * view[5] < edge;
    if (speaking(state)) {
      if (mix && enabled && "pan" in mix.output)
        mix.output.pan.setTargetAtTime(
          (0.48 * relative.x) / Math.max(1, distance),
          mix.ctx.currentTime,
          0.06,
        );
      return;
    }
    for (const line of sequences[nextSequence]) prepare(line, true);
    present(inReach ? "talk" : null);
  }

  function setEnabled(value: boolean) {
    enabled = value;
    if (!enabled) {
      stopVoice();
      duck(false);
    }
  }

  function dispose() {
    inReach = false;
    activeSequence = null;
    activeIndex = 0;
    nextSequence = 0;
    clearTimeout(timer);
    stopVoice();
    clips.clear();
    preloaded.clear();
    mix = undefined;
    state = null;
  }

  return {
    update,
    interact,
    cancel,
    leave,
    setEnabled,
    dispose,
    connect,
  };
}
