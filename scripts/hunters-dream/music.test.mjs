import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { streamMusic } from "../../src/prototypes/hunters-dream/music.ts";

const base = "/prototypes/hunters-dream/";
const url = base + "dream.m4a";
const load = (path) =>
  readFileSync(new URL("../../public" + path, import.meta.url));
const file = load(url);
const field = load(base + "first-hunter.m4a");

test("each opening range contains a complete AAC fragment and a native index", () => {
  for (const [data, title, limit] of [
    [file, "Hunter's Dream", 4_300_000],
    [field, "The First Hunter", 6_300_000],
  ]) {
    assert.ok(data.length < limit);
    assert.ok(data.includes(title));
    assert.ok(data.includes("mp4a"));
    let offset = 0;
    for (const box of ["ftyp", "moov", "sidx", "moof", "mdat"]) {
      assert.equal(data.toString("ascii", offset + 4, offset + 8), box);
      offset += data.readUInt32BE(offset);
    }
    assert.ok(offset <= 128 * 1024);
  }
});

function player(t, respond, sourceUrl = url) {
  const track = Object.assign(new EventTarget(), {
    paused: false,
    currentTime: 0,
    play: t.mock.fn(async () => {}),
  });
  const buffer = Object.assign(new EventTarget(), {
    buffered: { length: 0 },
    appendBuffer: t.mock.fn(),
  });
  const source = Object.assign(new EventTarget(), {
    readyState: "open",
    addSourceBuffer: () => buffer,
    endOfStream: t.mock.fn(() => (source.readyState = "ended")),
  });
  const previous = globalThis.window;
  globalThis.window = {
    MediaSource: class {
      static isTypeSupported() {
        return true;
      }
      constructor() {
        return source;
      }
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  t.mock.method(URL, "createObjectURL", () => "blob:music");
  const revoke = t.mock.method(URL, "revokeObjectURL", () => {});
  const request = t.mock.method(globalThis, "fetch", respond);
  const release = streamMusic(track, sourceUrl);
  t.after(release);
  source.dispatchEvent(new Event("sourceopen"));
  return { track, source, buffer, request, release, revoke };
}

for (const [trackUrl, data] of [
  [url, file],
  [base + "first-hunter.m4a", field],
]) {
  test(`bounded ranges pause on mute and assemble one exact copy of ${trackUrl} for looping`, async (t) => {
    const { track, buffer, request, source } = player(
      t,
      async (path, { headers }) => {
        assert.equal(path, trackUrl);
        const [, start, last] = /bytes=(\d+)-(\d+)/
          .exec(headers.Range)
          .map(Number);
        return new Response(data.subarray(start, last + 1), {
          status: 206,
          headers: { "Content-Range": `bytes ${start}-${last}/${data.length}` },
        });
      },
      trackUrl,
    );
    const tick = () => track.dispatchEvent(new Event("timeupdate"));
    tick();
    await setImmediate();
    assert.equal(request.mock.callCount(), 1);
    assert.equal(
      buffer.appendBuffer.mock.calls[0].arguments[0].byteLength,
      128 * 1024,
    );
    let end = 6;
    buffer.buffered = { length: 1, end: () => end };
    track.paused = true;
    tick();
    assert.equal(request.mock.callCount(), 1);
    track.paused = false;
    track.dispatchEvent(new Event("play"));
    await setImmediate();
    end = 12;
    buffer.dispatchEvent(new Event("updateend"));
    assert.equal(request.mock.callCount(), 2);
    for (
      let i = 0;
      i < Math.ceil(data.length / (128 * 1024)) && source.readyState === "open";
      i++
    ) {
      track.currentTime = end - 9.5;
      tick();
      await setImmediate();
      end += 13;
      buffer.dispatchEvent(new Event("updateend"));
    }
    assert.equal(source.endOfStream.mock.callCount(), 1);
    const parts = buffer.appendBuffer.mock.calls.map(({ arguments: [data] }) =>
      Buffer.from(data),
    );
    assert.deepEqual(Buffer.concat(parts), data);
    track.currentTime = 0;
    tick();
    assert.equal(request.mock.callCount(), parts.length);
  });
}

test("a failed range falls back to native audio once at the same position", async (t) => {
  const { track, buffer, revoke, request } = player(
    t,
    async () => new Response("bad", { status: 416 }),
  );
  track.currentTime = 24;
  await setImmediate();
  assert.equal(track.src, url);
  assert.equal(track.currentTime, 24);
  assert.equal(track.play.mock.callCount(), 1);
  assert.equal(revoke.mock.callCount(), 1);
  assert.equal(buffer.appendBuffer.mock.callCount(), 0);
  track.dispatchEvent(new Event("timeupdate"));
  assert.equal(request.mock.callCount(), 1);
});

test("leaving aborts in-flight work without starting native playback", async (t) => {
  const { track, request, release, revoke, buffer } = player(
    t,
    async () => new Response(file),
  );
  release();
  await setImmediate();
  assert.equal(request.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(buffer.appendBuffer.mock.callCount(), 0);
  assert.equal(track.play.mock.callCount(), 0);
  assert.equal(revoke.mock.callCount(), 1);
});
