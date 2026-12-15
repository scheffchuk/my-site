import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { gunzipSync } from "node:zlib";
import { PerspectiveCamera } from "three";
import {
  createDreamAudio,
  footstepProfile,
} from "../../src/prototypes/hunters-dream/audio.ts";
import {
  createAmbience,
  gatePosition,
} from "../../src/prototypes/hunters-dream/ambience.ts";
import { createScore } from "../../src/prototypes/hunters-dream/music.ts";
import {
  createDoll,
  dollPosition,
} from "../../src/prototypes/hunters-dream/doll.ts";

const bank = gunzipSync(
  readFileSync(
    new URL(
      "../../public/prototypes/hunters-dream/footsteps-v2.bin",
      import.meta.url,
    ),
  ),
);

test("Footsteps v2 contains 38 distinct, padded 48 kHz mono takes", () => {
  assert.equal(bank.toString("ascii", 0, 4), "RIFF");
  assert.equal(bank.toString("ascii", 8, 12), "WAVE");
  assert.equal(bank.readUInt16LE(20), 1);
  assert.equal(bank.readUInt16LE(22), 1);
  assert.equal(bank.readUInt32LE(24), 48000);
  assert.equal(bank.readUInt16LE(34), 16);
  const takes = new Set();
  let offset = 44;
  for (const [count, seconds] of [
    [26, 0.5],
    [6, 1],
    [4, 1.5],
    [2, 0.5],
  ]) {
    for (let i = 0; i < count; i++) {
      const end = offset + seconds * 48000 * 2;
      const clip = bank.subarray(offset, end);
      assert.ok(clip.some(Boolean));
      assert.ok(clip.subarray(-480).every((value) => value === 0));
      takes.add(createHash("sha256").update(clip).digest("hex"));
      offset = end;
    }
  }
  assert.equal(takes.size, 38);
  assert.equal(offset, bank.length);
});

// Approximate a 44.1 kHz device so offsets and heel peaks cannot depend on
// the original 48 kHz frame indices.
const sampleRate = 44100;
const samples = new Float32Array(26 * sampleRate);
for (let i = 0; i < samples.length; i++) {
  const frame = Math.floor((i * 48000) / sampleRate);
  samples[i] = bank.readInt16LE(44 + 2 * frame) / 32768;
}

function recording(t, load = async () => bank, track, loadAmbience, doll) {
  const loops = [];
  const panners = [];
  const events = [];
  const param = () => ({
    cancelScheduledValues() {
      this.target = undefined;
      this.ramps = [];
    },
    setValueAtTime(value) {
      this.value = value;
    },
    linearRampToValueAtTime(value, time) {
      this.ramps.push({ value, time });
    },
    setTargetAtTime(target, time) {
      this.target = target;
      this.time = time;
    },
  });
  const node = () => ({
    connect(target) {
      this.output = target;
      return target;
    },
  });
  const context = {
    currentTime: 0,
    sampleRate,
    state: "running",
    listener: Object.fromEntries(
      ["position", "forward", "up"].flatMap((k) =>
        ["X", "Y", "Z"].map((axis) => [k + axis, param()]),
      ),
    ),
    createPanner() {
      const panner = {
        ...node(),
        positionX: param(),
        positionY: param(),
        positionZ: param(),
      };
      panners.push(panner);
      return panner;
    },
    createGain: () => ({ ...node(), gain: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createConvolver: node,
    createMediaElementSource: t.mock.fn(node),
    createBuffer: (_, length) => ({
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => ({
      ...node(),
      playbackRate: param(),
      start(time, offset, duration) {
        (this.loop ? loops : events).push({
          source: this,
          time,
          offset,
          duration,
        });
      },
      stop() {
        this.stopped = true;
      },
    }),
    async decodeAudioData(data) {
      if (data === ambienceBank) return { duration: 116, sampleRate };
      return {
        duration: (data.length - 44) / 96000,
        sampleRate,
        getChannelData: () => samples,
      };
    },
    resume: t.mock.fn(async () => {}),
    async close() {
      this.state = "closed";
    },
  };
  const previous = globalThis.window;
  globalThis.window = {
    Audio: class {
      constructor() {
        return Array.isArray(track) ? track.shift() : track;
      }
    },
    AudioContext: class {
      constructor() {
        return context;
      }
    },
  };
  const audio = createDreamAudio(
    load,
    track && createScore("/", gatePosition),
    loadAmbience && createAmbience(loadAmbience),
    doll,
  );
  if (!track) audio.update(false, true);
  t.after(() => {
    audio.dispose();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  return { context, audio, events, loops, panners };
}

const step = { surface: 1, intensity: 1, side: -1, run: 0 };

function musicTrack(t) {
  return {
    paused: true,
    readyState: 0,
    play: t.mock.fn(async function () {
      this.paused = false;
      this.readyState = 4;
      this.onplaying?.();
    }),
    pause() {
      this.paused = true;
    },
    removeAttribute(name) {
      delete this[name];
    },
    load: t.mock.fn(),
  };
}

function conversation(
  t,
  load = async (file) =>
    readFileSync(
      new URL("../../public/prototypes/hunters-dream/" + file, import.meta.url),
    ),
) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fetchClip = t.mock.fn(load);
  const states = [];
  const doll = createDoll(fetchClip, (state) => states.push(state));
  const { audio, context, events } = recording(
    t,
    undefined,
    musicTrack(t),
    undefined,
    doll,
  );
  const camera = new PerspectiveCamera();
  audio.update(false, true);
  const music =
    context.createMediaElementSource.mock.calls[0].result.output.output.gain;
  doll.update(camera);
  assert.equal(fetchClip.mock.callCount(), 0);
  camera.position.set(-7.6, 40.46, -0.64);
  camera.lookAt(dollPosition);
  return { audio, context, doll, camera, states, events, music, fetchClip };
}

test("the Doll speaks greeting then church monologue, lowers just the score and reuses recordings", async (t) => {
  const { doll, camera, states, events, music, fetchClip } = conversation(t);
  doll.update(camera);
  doll.update(camera);
  assert.deepEqual(states, ["talk"]);
  assert.deepEqual(
    fetchClip.mock.calls.map((c) => c.arguments[0]),
    ["doll-welcome-home.mp3", "doll-desire.mp3"],
  );
  assert.equal(events.length, 0);
  doll.interact();
  await setImmediate();
  assert.equal(events.length, 1);
  assert.equal(events[0].offset, 0.2);
  assert.equal(music.target, 0.56);
  t.mock.timers.tick(2399);
  assert.equal(states.at(-1), "welcome");
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(events[1].offset, 0.45);
  assert.equal(states.at(-1), "desire");
  t.mock.timers.tick(2200);
  assert.equal(music.target, 1);
  assert.deepEqual(states, ["talk", "welcome", "desire", "talk"]);
  // Second conversation plays the 8-line church/love monologue from one shared MP3.
  doll.interact();
  await setImmediate();
  assert.equal(fetchClip.mock.callCount(), 3);
  assert.equal(fetchClip.mock.calls[2].arguments[0], "doll-love.mp3");
  assert.equal(states.at(-1), "church");
  assert.equal(events[2].offset, 0.05);
  for (const [ms, expected] of [
    [2900, "gods"],
    [2750, "creations"],
    [3900, "doll"],
    [3300, "loveMe"],
    [2550, "ofCourse"],
    [1450, "loveYou"],
    [1550, "madeMe"],
  ]) {
    t.mock.timers.tick(ms);
    await setImmediate();
    assert.equal(states.at(-1), expected);
  }
  t.mock.timers.tick(2050);
  assert.equal(music.target, 1);
  assert.equal(states.at(-1), "talk");
  // Third conversation cycles back to the greeting without refetching any clip.
  doll.interact();
  await setImmediate();
  assert.equal(fetchClip.mock.callCount(), 3);
  assert.equal(states.at(-1), "welcome");
  assert.equal(events.at(-1).offset, 0.2);
  const lastEvent = events.at(-1);
  camera.position.z += 6;
  doll.update(camera);
  t.mock.timers.tick(5000);
  assert.equal(lastEvent.source.stopped, true);
  assert.equal(music.target, 1);
  assert.equal(states.at(-1), null);
  assert.equal(events.length, 11);
});

test("muting keeps subtitles, and a failed decode never blocks replay", async (t) => {
  const { doll, camera, states, events, audio, context, fetchClip } =
    conversation(t);
  audio.setEnabled(false);
  doll.update(camera);
  doll.interact();
  t.mock.timers.tick(2400);
  t.mock.timers.tick(2200);
  assert.deepEqual(states, ["talk", "welcome", "desire", "talk"]);
  assert.equal(fetchClip.mock.callCount(), 0);
  const decode = context.decodeAudioData;
  context.decodeAudioData = async () => {
    throw new Error("Unsupported audio");
  };
  audio.setEnabled(true);
  // Second conversation (church monologue) fails decode once; subtitles still advance.
  doll.interact();
  await setImmediate();
  for (const ms of [2900, 2750, 3900, 3300, 2550, 1450, 1550, 2050]) {
    t.mock.timers.tick(ms);
    await setImmediate();
  }
  assert.deepEqual(states.slice(-9), [
    "church",
    "gods",
    "creations",
    "doll",
    "loveMe",
    "ofCourse",
    "loveYou",
    "madeMe",
    "talk",
  ]);
  assert.equal(events.length, 0);
  // Restoring decode lets the next conversation play audio normally.
  context.decodeAudioData = decode;
  doll.interact();
  await setImmediate();
  assert.equal(events.length, 1);
  assert.equal(events[0].offset, 0.2);
});

test("skipping, cancelling and disposal invalidate late voice requests", async (t) => {
  const welcome = Promise.withResolvers();
  const { doll, camera, states, events, music, audio } = conversation(
    t,
    async (name) => (name.includes("welcome") ? welcome.promise : bank),
  );
  doll.update(camera);
  doll.interact();
  doll.interact();
  await setImmediate();
  assert.equal(states.at(-1), "desire");
  assert.equal(events.length, 1);
  assert.equal(events[0].offset, 0.45);
  doll.cancel();
  assert.equal(events[0].source.stopped, true);
  assert.equal(music.target, 1);
  doll.interact();
  audio.dispose();
  welcome.resolve(bank);
  await setImmediate();
  t.mock.timers.tick(5000);
  assert.equal(events.length, 1);
  assert.deepEqual(states, ["talk", "welcome", "desire", "talk", "welcome"]);
});

test("the score starts once on entry, survives view changes and pauses with the world", async (t) => {
  const track = musicTrack(t);
  const { audio, context } = recording(t, undefined, track);
  audio.setEnabled(true);
  audio.update(false, false);
  assert.equal(track.src, undefined);
  audio.update(false, true);
  assert.equal(track.src, "/dream.m4a");
  assert.equal(track.preload, "none");
  assert.equal(track.loop, true);
  assert.equal(track.paused, false);
  track.currentTime = 38;
  audio.resetMovement();
  audio.unlock();
  audio.update(true, true);
  assert.equal(track.play.mock.callCount(), 1);
  audio.update(true, false);
  assert.equal(track.paused, true);
  audio.update(true, true);
  assert.equal(track.paused, false);
  assert.equal(track.currentTime, 38);
  assert.equal(context.createMediaElementSource.mock.callCount(), 1);
  audio.dispose();
  assert.equal(track.paused, true);
  assert.equal(track.src, undefined);
  assert.equal(track.load.mock.callCount(), 1);
});

test("a muted visit never loads music and autoplay denial retries on input", async (t) => {
  const track = musicTrack(t);
  track.play.mock.mockImplementationOnce(async () => {
    throw new DOMException("Blocked", "NotAllowedError");
  });
  const { audio, events } = recording(t, undefined, track);
  audio.setEnabled(false);
  audio.update(false, true);
  audio.unlock();
  assert.equal(track.src, undefined);
  audio.setEnabled(true);
  await setImmediate();
  assert.equal(track.paused, true);
  audio.unlock();
  assert.equal(track.paused, false);
  audio.setEnabled(false);
  assert.equal(track.paused, true);
  track.error = { code: 4 };
  audio.setEnabled(true);
  audio.step(step);
  assert.equal(track.play.mock.callCount(), 2);
  assert.equal(events.length, 2);
});

test("quarter volume applies to the heel, trailing sole and coat without delaying contact", async (t) => {
  const volume = 0.25;
  const { audio, events } = recording(t);
  audio.unlock();
  await setImmediate();
  for (let i = 0; i < 8; i++) {
    audio.step({ ...step, run: 1 });
    const { source, time } = events.at(-2);
    const gain = source.output.gain;
    const first = (i * sampleRate) / 2;
    const peak = Math.max(
      ...samples.slice(first, first + 0.04 * sampleRate).map(Math.abs),
    );
    assert.ok(Math.abs(peak * gain.value - 1.4 * volume) < 0.001);
    assert.equal(gain.target, 0.62 * 1.13 * 7.5 * volume);
    assert.equal(
      events.at(-1).source.output.gain.value,
      0.056 * 1.13 * 7.5 * volume,
    );
    assert.ok(gain.time - time > 0.03 && gain.time - time < 0.04);
  }
});

test("each surface selects its boots and a later coat swing from one load", async (t) => {
  const load = t.mock.fn(async () => bank);
  const { audio, events, context } = recording(t, load);
  audio.setEnabled(true);
  audio.unlock();
  audio.unlock();
  audio.step(step);
  assert.equal(events.length, 0);
  await setImmediate();
  const starts = [0, 0, 4, 10, 7, 7, 0, 4];
  for (const [surface, start] of starts.entries()) {
    assert.equal(footstepProfile(surface).clips.start, start);
    context.currentTime++;
    const index = events.length;
    audio.step({ ...step, surface, run: surface % 2 });
    const [boot, coat] = events.slice(index);
    assert.equal(boot.time, context.currentTime);
    assert.ok(
      boot.offset >= start && boot.offset < start + (start === 0 ? 4 : 3),
    );
    assert.ok(coat.time > boot.time && coat.offset >= 13 && coat.offset < 19);
    assert.equal(boot.source.playbackRate.value > 1.03, surface % 2 === 1);
  }
  assert.equal(load.mock.callCount(), 1);
});

test("a brush spans several plants and a deliberate stop settles only once", async (t) => {
  const { audio, context, events } = recording(t);
  audio.unlock();
  await setImmediate();
  for (const time of [0, 0.4, 0.8, 1.2]) {
    context.currentTime = time;
    audio.step({ ...step, surface: 3 });
  }
  assert.deepEqual(
    events.filter((e) => e.offset >= 19).map((e) => e.time),
    [0, 1.2],
  );
  audio.settle();
  audio.settle();
  assert.equal(events.filter((e) => e.offset >= 25).length, 1);
  audio.step(step);
  audio.resetMovement();
  assert.ok(events.every((e) => e.source.stopped));
  audio.settle();
  assert.equal(events.filter((e) => e.offset >= 25).length, 1);
});

test("muting, tab changes and disposal suppress stale contacts", async (t) => {
  const load = t.mock.fn(async () => bank);
  const { audio, context, events } = recording(t, load);
  audio.setEnabled(false);
  audio.unlock();
  assert.equal(load.mock.callCount(), 0);
  audio.setEnabled(true);
  await setImmediate();
  audio.step(step);
  audio.setEnabled(false);
  audio.step(step);
  assert.ok(events.every((e) => e.source.stopped));
  audio.setEnabled(true);
  audio.settle();
  audio.update(false, false);
  audio.step(step);
  assert.equal(events.length, 2);
  audio.update(false, true);
  audio.step(step);
  audio.dispose();
  audio.unlock();
  audio.step(step);
  assert.equal(events.length, 4);
  assert.equal(context.state, "closed");
  assert.equal(load.mock.callCount(), 1);
});

test("a first touch held before playback is permitted never queues missed steps", async (t) => {
  const { audio, context, events } = recording(t);
  context.state = "suspended";
  audio.unlock();
  await setImmediate();
  audio.step(step);
  audio.step({ ...step, side: 1 });
  audio.unlock();
  assert.equal(context.resume.mock.callCount(), 2);
  context.state = "running";
  audio.settle();
  assert.equal(events.length, 0);
  audio.step(step);
  assert.equal(events.length, 2);
  assert.equal(events[0].offset, 0.008);
});

test("an unavailable bank skips footsteps until a successful sound retry", async (t) => {
  let online = false;
  const { audio, events } = recording(t, async () => {
    if (!online) throw Error("offline");
    return bank;
  });
  audio.unlock();
  await setImmediate();
  audio.step(step);
  assert.equal(events.length, 0);
  online = true;
  audio.setEnabled(false);
  audio.setEnabled(true);
  await setImmediate();
  audio.step(step);
  assert.equal(events.length, 2);
});

const ambienceBank = readFileSync(
  new URL(
    "../../public/prototypes/hunters-dream/ambience-v1.mp3",
    import.meta.url,
  ),
);
const pose = (x, y, z) => ({
  x,
  y,
  z,
  fx: 1,
  fy: 0,
  fz: 0,
  ux: 0,
  uy: 1,
  uz: 0,
});
const byFire = pose(3.25, 44.82, -18.25);
const garden = pose(-15.5, 38.4, 4.2);
const field = pose(48.8, 32, 15.7);

test("crossing the gate in either direction leaves one second without music and preserves each playhead", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dream = musicTrack(t);
  const hunter = musicTrack(t);
  const { audio, context } = recording(t, undefined, [dream, hunter]);
  const walk = (x, z) => audio.update(false, true, pose(x, 35, z));
  audio.update(false, true, garden);
  audio.update(true, true, byFire);
  walk(38, -28); // Upper path around the back of the field.
  walk(13, 12); // Garden path on the near side of the wall.
  walk(-3, 27.1); // The gate has started opening.
  walk(2.9, 27.1);
  assert.equal(hunter.src, undefined);
  assert.equal(dream.play.mock.callCount(), 1);
  dream.currentTime = 38;
  walk(3.4, 27.1);
  assert.equal(hunter.src, "/first-hunter.m4a");
  assert.equal(hunter.preload, "none");
  assert.equal(hunter.loop, true);
  const [a, b] = context.createMediaElementSource.mock.calls.map(
    ({ result }) => result.output.gain,
  );
  walk(2.6, 27.1);
  audio.update(false, true, field);

  function checkGap(from, to, outgoing, incoming) {
    const start = context.currentTime;
    assert.deepEqual(outgoing.ramps.at(-1), { value: 0, time: start + 1 });
    assert.equal(from.paused, false);
    assert.equal(to.paused, true);
    context.currentTime = start + 1;
    t.mock.timers.tick(1000);
    assert.equal(from.paused, true);
    assert.equal(to.paused, true);
    audio.unlock(); // Another step or key press must not shorten the gap.
    t.mock.timers.tick(999);
    assert.equal(to.paused, true);
    context.currentTime = start + 2;
    t.mock.timers.tick(1);
    assert.equal(to.paused, false);
    assert.equal(from.paused, true);
    assert.deepEqual(incoming.ramps.at(-1), { value: 0.32, time: start + 3 });
    context.currentTime = start + 3;
    t.mock.timers.tick(1000);
  }

  checkGap(dream, hunter, a, b);
  hunter.currentTime = 52;
  walk(2, 27.1);
  checkGap(hunter, dream, b, a);
  assert.equal(dream.currentTime, 38);
  audio.update(false, true, field);
  checkGap(dream, hunter, a, b);
  assert.equal(hunter.currentTime, 52);
  assert.equal(context.createMediaElementSource.mock.callCount(), 2);
  audio.dispose();
  assert.equal(dream.src, undefined);
  assert.equal(hunter.src, undefined);
});

test("a late graveyard track never fades the garden after turning back", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dream = musicTrack(t);
  const hunter = musicTrack(t);
  hunter.play.mock.mockImplementationOnce(async () => {
    hunter.paused = false;
  });
  const { audio, context } = recording(t, undefined, [dream, hunter]);
  audio.update(false, true, garden);
  audio.update(false, true, field);
  t.mock.timers.tick(5000);
  assert.equal(
    context.createMediaElementSource.mock.calls[0].result.output.gain.value,
    0.32,
  );
  assert.equal(dream.paused, false);
  audio.update(false, true, garden);
  hunter.onplaying();
  assert.equal(hunter.paused, true);
  audio.update(false, true, field);
  t.mock.timers.tick(1500);
  assert.equal(dream.paused, true);
  assert.equal(hunter.paused, true);
  audio.update(false, true, garden);
  t.mock.timers.tick(3000);
  assert.equal(dream.paused, false);
  assert.equal(hunter.paused, true);
});

test("reversing the fade, muting or leaving during the gap cancels delayed playback", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dream = musicTrack(t);
  const hunter = musicTrack(t);
  const { audio } = recording(t, undefined, [dream, hunter]);
  audio.update(false, true, garden);
  audio.update(false, true, field);
  t.mock.timers.tick(500);
  audio.update(false, true, garden);
  t.mock.timers.tick(3000);
  assert.equal(dream.paused, false);
  assert.equal(hunter.paused, true);

  audio.update(false, true, field);
  t.mock.timers.tick(1000);
  audio.setEnabled(false);
  t.mock.timers.tick(2000);
  assert.equal(dream.paused, true);
  assert.equal(hunter.paused, true);
  audio.setEnabled(true);
  assert.equal(hunter.paused, false);
  audio.update(false, true, garden);
  t.mock.timers.tick(1000);
  audio.dispose();
  t.mock.timers.tick(2000);
  assert.equal(dream.paused, true);
  assert.equal(hunter.paused, true);
});

test("muted and benchmark visits skip downloads and unmute in the current area", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dream = musicTrack(t);
  const hunter = musicTrack(t);
  const { audio } = recording(t, undefined, [hunter, dream]);
  audio.setEnabled(false);
  audio.update(false, true, garden);
  audio.update(false, true, field);
  assert.equal(hunter.src, undefined);
  audio.setEnabled(true);
  assert.equal(hunter.src, "/first-hunter.m4a");
  audio.update(false, false, garden);
  assert.equal(hunter.paused, true);
  assert.equal(dream.src, undefined);
  audio.update(false, true, field);
  audio.update(false, true, garden);
  audio.setEnabled(false);
  assert.equal(hunter.paused, true);
  assert.equal(dream.paused, true);
  audio.update(false, true, field);
  audio.setEnabled(true);
  t.mock.timers.tick(4000);
  assert.equal(dream.paused, true);
  assert.equal(hunter.paused, false);
});

test("the encoded loops have audible content without the old two- and four-second repeats", (t) => {
  const rate = 16000;
  const decoded = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      "pipe:0",
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "s16le",
      "pipe:1",
    ],
    { input: ambienceBank, maxBuffer: 4_000_000 },
  );
  if (decoded.error?.code === "ENOENT") return t.skip("Requires FFmpeg");
  assert.equal(decoded.status, 0, decoded.stderr?.toString());
  const pcm = new Int16Array(
    decoded.stdout.buffer,
    decoded.stdout.byteOffset,
    decoded.stdout.length / 2,
  );
  assert.ok(Math.abs(pcm.length / rate - 116) < 0.1);
  for (const [start, end] of [
    [0.5, 23.5],
    [24.5, 43.5],
    [44.5, 81.5],
    [82.5, 99.5],
    [100.5, 113.5],
  ]) {
    for (const period of [2, 4]) {
      let energy = 0;
      let difference = 0;
      for (let i = start * rate; i < (end - period) * rate; i++) {
        energy += pcm[i] ** 2;
        difference += (pcm[i] - pcm[i + period * rate]) ** 2;
      }
      assert.ok(
        difference > energy * 0.5,
        `Silent or repeating clip at ${start}s`,
      );
    }
  }
});

test("recorded ambience has one shared bank, two fire layers and six tracked landmarks", async (t) => {
  const load = t.mock.fn(async () => ambienceBank);
  const { context, audio, loops, panners } = recording(
    t,
    undefined,
    undefined,
    load,
  );
  audio.unlock();
  await setImmediate();
  audio.update(true, true, byFire);
  assert.ok(ambienceBank.length < 1_000_000);
  assert.equal(context.listener.positionX.target, byFire.x);
  assert.equal(context.listener.positionZ.target, byFire.z);
  assert.equal(context.listener.forwardX.target, 1);
  assert.deepEqual(
    panners.map((p) => [
      p.positionX.value,
      p.positionY.value,
      p.positionZ.value,
    ]),
    [
      [4.88, 44.08, -18.38],
      [-9.97, 38.3, -10.8],
      [-7.88, 39.568, -3.01],
      [-17.378, 38.263, 8.906],
      [-17.5, 43.2, -3],
      [34, 34.5, 8],
    ],
  );
  assert.ok(panners.every((p) => p.panningModel === "HRTF"));
  assert.equal(loops.length, 8);
  assert.equal(new Set(loops.map(({ source }) => source.buffer)).size, 1);
  assert.equal(new Set(loops.map(({ offset }) => offset)).size, loops.length);
  for (const { source, offset } of loops) {
    assert.ok(offset >= source.loopStart && offset < source.loopEnd);
    assert.ok(source.loopEnd - source.loopStart >= 13);
    assert.ok(source.loopEnd < 114);
  }
  const [body, sparks] = loops.map(({ source }) => source);
  assert.equal(body.loopEnd - body.loopStart, 23);
  assert.equal(sparks.loopEnd - sparks.loopStart, 19);
  assert.equal(sparks.output.output, body.output);
  audio.setEnabled(false);
  audio.setEnabled(true);
  await setImmediate();
  assert.equal(load.mock.callCount(), 1);
  audio.dispose();
  assert.ok(loops.every((e) => e.source.stopped));
});

test("the fire carries through the doorway, falls behind stone and vanishes outside its range", async (t) => {
  const { audio, loops } = recording(
    t,
    undefined,
    undefined,
    async () => ambienceBank,
  );
  audio.unlock();
  await setImmediate();
  const filter = loops[0].source.output;
  function measure(inside, position) {
    audio.update(inside, true, position);
    return [filter.output.gain.target, filter.frequency.target];
  }
  const close = measure(true, byFire);
  const far = measure(true, pose(1, 44.82, -12));
  const door = measure(false, pose(0.5, 44.82, -8.15));
  const wall = measure(false, pose(6.25, 44.82, -18.38));
  for (const i of [0, 1]) {
    assert.ok(close[i] > far[i] && far[i] > door[i] && door[i] > wall[i]);
  }
  assert.equal(measure(false, pose(-15.5, 38.42, 4.2))[0], 0);
});

test("the iron gate uses a positioned one-shot, respects mute and drops stale sounds", async (t) => {
  const { audio, events, panners } = recording(
    t,
    undefined,
    undefined,
    async () => ambienceBank,
  );
  audio.unlock();
  audio.gate();
  await setImmediate();
  audio.update(false, true, pose(2.54, 35.9, 21));
  audio.gate();
  assert.equal(events.length, 1);
  assert.equal(events[0].offset, 114);
  assert.equal(events[0].duration, 2);
  const gate = panners.at(-1);
  assert.deepEqual(
    [gate.positionX.value, gate.positionY.value, gate.positionZ.value],
    [2.54, 35.3, 27.54],
  );
  audio.setEnabled(false);
  assert.ok(events[0].source.stopped);
  audio.gate();
  audio.setEnabled(true);
  audio.update(false, false);
  audio.gate();
  assert.equal(events.length, 1);
});

test("the optional environment fails independently and retries on unmute without a panner", async (t) => {
  const load = t.mock.fn(async () => ambienceBank);
  load.mock.mockImplementationOnce(async () => {
    throw new Error("offline");
  });
  const { audio, context, loops, events } = recording(
    t,
    undefined,
    undefined,
    load,
  );
  delete context.createPanner;
  audio.setEnabled(false);
  audio.unlock();
  assert.equal(load.mock.callCount(), 0);
  audio.setEnabled(true);
  await setImmediate();
  audio.step(step);
  assert.equal(events.length, 2);
  assert.equal(loops.length, 0);
  audio.setEnabled(false);
  audio.setEnabled(true);
  await setImmediate();
  audio.update(true, true, byFire);
  assert.equal(loops.length, 8);
  assert.ok(loops[0].source.output.output.gain.target > 0);
  assert.equal(load.mock.callCount(), 2);
});

test("leaving during ambience loading never starts late sources", async (t) => {
  const pending = Promise.withResolvers();
  const { audio, loops } = recording(
    t,
    undefined,
    undefined,
    () => pending.promise,
  );
  audio.unlock();
  audio.dispose();
  pending.resolve(ambienceBank);
  await setImmediate();
  assert.equal(loops.length, 0);
});

test("a stationary listener receives the mix when the bank finishes decoding", async (t) => {
  const pending = Promise.withResolvers();
  const { audio, loops, context } = recording(
    t,
    undefined,
    undefined,
    () => pending.promise,
  );
  audio.unlock();
  audio.update(false, true, pose(-15.5, 38.42, 4.2));
  audio.update(true, true, byFire);
  pending.resolve(ambienceBank);
  await setImmediate();
  assert.equal(context.listener.positionX.target, byFire.x);
  assert.ok(loops[0].source.output.output.gain.target > 0);
});

test("a suspended audio device defers the ambience download until playback is allowed", async (t) => {
  const load = t.mock.fn(async () => ambienceBank);
  const { audio, context, loops } = recording(t, undefined, undefined, load);
  context.state = "suspended";
  audio.unlock();
  await setImmediate();
  assert.equal(load.mock.callCount(), 0);
  context.state = "running";
  audio.unlock();
  await setImmediate();
  assert.equal(load.mock.callCount(), 1);
  assert.equal(loops.length, 8);
});
