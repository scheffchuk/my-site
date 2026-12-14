import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { gunzipSync } from "node:zlib";
import {
  createDreamAudio,
  footstepProfile,
} from "../../src/prototypes/hunters-dream/audio.ts";
import { streamMusic } from "../../src/prototypes/hunters-dream/music.ts";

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

function recording(t, load = async () => bank, track) {
  const events = [];
  const param = () => ({
    cancelScheduledValues() {
      this.target = undefined;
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
        if (!this.loop) events.push({ source: this, time, offset, duration });
      },
      stop() {
        this.stopped = true;
      },
    }),
    async decodeAudioData(data) {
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
        return track;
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
    track && ((element) => streamMusic(element, "/dream.m4a")),
  );
  if (!track) audio.update(false, true, 0);
  t.after(() => {
    audio.dispose();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  return { context, audio, events };
}

const step = { surface: 1, intensity: 1, side: -1, run: 0 };

function musicTrack(t) {
  return {
    paused: true,
    play: t.mock.fn(async function () {
      this.paused = false;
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

test("the score starts once on entry, survives view changes and pauses with the world", async (t) => {
  const track = musicTrack(t);
  const { audio, context } = recording(t, undefined, track);
  audio.setEnabled(true);
  audio.update(false, false, 0);
  assert.equal(track.src, undefined);
  audio.update(false, true, 1);
  assert.equal(track.src, "/dream.m4a");
  assert.equal(track.preload, "none");
  assert.equal(track.loop, true);
  assert.equal(track.paused, false);
  track.currentTime = 38;
  audio.resetMovement();
  audio.unlock();
  audio.update(true, true, 2);
  assert.equal(track.play.mock.callCount(), 1);
  audio.update(true, false, 3);
  assert.equal(track.paused, true);
  audio.update(true, true, 4);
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
  audio.update(false, true, 0);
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
  audio.update(false, false, 1);
  audio.step(step);
  assert.equal(events.length, 2);
  audio.update(false, true, 2);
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
