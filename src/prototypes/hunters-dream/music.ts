const codec = 'audio/mp4; codecs="mp4a.40.2"';
const refillSeconds = 10;
const musicLevel = 0.32;
const fadeSeconds = 1;
const gapSeconds = 1;

type Player = {
  track: HTMLAudioElement;
  gain: AudioParam;
  release?: () => void;
};

// The gate swings open seven metres before the crossing. Use the closed
// hinges' line at the entrance and follow the curving stone wall uphill.
function fieldDepth(x: number, z: number, gateX: number, gateZ: number) {
  // Unit normal to the hinges at (3.31, 25.97) and (1.765, 29.11).
  const gate = (x - gateX) * 0.897 + (z - gateZ) * 0.441;
  const wallX =
    z > 23 ? 3.8 + (25 - z) * 2.8 : Math.min(20, 9.4 + (23 - z) * 0.7);
  // The upper garden wraps around the field's far edge at z = -26.3.
  return Math.min(z >= 25 ? gate : x - wallX, z + 26.3, 42 - z, 66 - x);
}

// Reverse from the live level when the listener turns back mid-fade.
function fade(gain: AudioParam, target: number, now: number) {
  const value = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(value, now);
  gain.linearRampToValueAtTime(target, now + fadeSeconds);
}

export function createScore(
  base: string,
  [gateX, , gateZ]: readonly [number, number, number],
  resolveUrl: (url: string) => string = (url) => url,
) {
  const players = new Map<string, Player>();
  let graveyard = false;
  let requested: Player | undefined;
  let audible: Player | undefined;
  let transitionTimer: ReturnType<typeof setTimeout> | undefined;

  function locate(x: number, z: number) {
    const depth = fieldDepth(x, z, gateX, gateZ);
    // Leave a half-step of clearance on each side for the walking camera.
    const inside = depth > (graveyard ? -0.45 : 0.45);
    if (inside === graveyard) return false;
    graveyard = inside;
    return true;
  }

  function cancelTransition() {
    clearTimeout(transitionTimer);
    transitionTimer = undefined;
  }

  function transition(next: Player, ctx: AudioContext) {
    if (next !== requested || next === audible || transitionTimer !== undefined)
      return;
    const previous = audible;
    if (!previous) {
      audible = next;
      next.gain.setValueAtTime(musicLevel, ctx.currentTime);
      return;
    }

    // Hold the incoming cue at its playhead through the fade and the gap.
    next.track.pause();
    fade(previous.gain, 0, ctx.currentTime);
    transitionTimer = setTimeout(() => {
      previous.track.pause();
      transitionTimer = setTimeout(() => {
        transitionTimer = undefined;
        audible = next;
        fade(next.gain, musicLevel, ctx.currentTime);
        void next.track.play().catch(() => {});
      }, gapSeconds * 1000);
    }, fadeSeconds * 1000);
  }

  function play(ctx: AudioContext, master: GainNode) {
    const url = base + (graveyard ? "first-hunter.m4a" : "dream.m4a");
    let player = players.get(url);
    if (!player) {
      try {
        const track = new window.Audio();
        track.preload = "none";
        track.loop = true;
        const level = ctx.createGain();
        level.gain.value = 0;
        ctx.createMediaElementSource(track).connect(level).connect(master);
        const voice = {
          track,
          gain: level.gain,
          release: streamMusic(track, resolveUrl(url)),
        };
        // Wait for actual audio, including when a range fails over to native playback.
        track.onplaying = () => transition(voice, ctx);
        players.set(url, voice);
        player = voice;
      } catch {
        // An unavailable media source must leave the rest of the mix usable.
        return;
      }
    }
    if (player.track.error) return;
    if (requested !== player) {
      if (requested && requested !== audible) requested.track.pause();
      requested = player;
      if (transitionTimer !== undefined) {
        cancelTransition();
        fade(player.gain, musicLevel, ctx.currentTime);
      } else if (audible && player.track.readyState >= 3) {
        transition(player, ctx);
      }
    }
    // Gestures can retry blocked playback, but must never skip the gap.
    if (transitionTimer === undefined && player.track.paused)
      void player.track.play().catch(() => {});
  }

  function pause() {
    cancelTransition();
    requested = audible = undefined;
    for (const { track, gain } of players.values()) {
      track.pause();
      gain.cancelScheduledValues(0);
      gain.value = 0;
    }
  }

  function dispose() {
    pause();
    for (const { track, release } of players.values()) {
      track.onplaying = null;
      release?.();
      track.removeAttribute("src");
      track.load();
    }
    players.clear();
  }

  return { locate, play, pause, dispose };
}

// Native audio can buffer almost the entire track on entry. Feed the same
// fragmented M4A to the browser a few seconds ahead of the listener instead.
export function streamMusic(track: HTMLAudioElement, url: string) {
  if (!window.MediaSource?.isTypeSupported(codec)) {
    track.src = url;
    return;
  }

  const source = new window.MediaSource();
  // react-doctor-disable-next-line react-doctor/no-create-object-url-without-revoke -- revoked asynchronously on MediaSource sourceopen and in release() on fallback/dispose
  const src = URL.createObjectURL(source);
  const controller = new AbortController();
  const { signal } = controller;
  let buffer: SourceBuffer | undefined;
  let loading = false;
  let offset = 0;
  let size = Infinity;
  let revoked = false;

  function release() {
    if (signal.aborted) return;
    controller.abort();
    if (!revoked) {
      revoked = true;
      URL.revokeObjectURL(src);
    }
  }

  function fallback() {
    if (signal.aborted) return;
    const { currentTime, paused } = track;
    release();
    track.src = url;
    if (currentTime) track.currentTime = currentTime;
    if (!paused) void track.play().catch(() => {});
  }

  async function fill() {
    if (loading || !buffer || buffer.updating || source.readyState !== "open")
      return;
    try {
      if (offset === size) {
        source.endOfStream();
        return;
      }
      const ranges = buffer.buffered;
      const ahead = ranges.length
        ? ranges.end(ranges.length - 1) - track.currentTime
        : 0;
      if (track.paused || ahead > refillSeconds) return;

      loading = true;
      // A 128 KiB range holds the opening six-second fragment. Use that
      // shorter request whenever less than nine seconds remain in reserve.
      const length = ahead < 9 ? 128 * 1024 : 256 * 1024;
      const end = Math.min(size, offset + length) - 1;
      const response = await fetch(url, {
        headers: { Range: `bytes=${offset}-${end}` },
        signal,
      });
      if (!response.ok) return fallback();
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
        response.headers.get("Content-Range") ?? "",
      );
      const data = await response.arrayBuffer();
      if (signal.aborted) return;
      if (!data.byteLength) return fallback();
      if (response.status === 200 && !offset) size = data.byteLength;
      else if (
        response.status === 206 &&
        range &&
        +range[1] === offset &&
        +range[2] + 1 === offset + data.byteLength &&
        +range[2] < +range[3] &&
        (offset === 0 || size === +range[3])
      )
        size = +range[3];
      else return fallback();
      offset += data.byteLength;
      buffer.appendBuffer(data);
    } catch {
      fallback();
    } finally {
      loading = false;
    }
  }

  source.addEventListener(
    "sourceopen",
    () => {
      if (!revoked) {
        revoked = true;
        URL.revokeObjectURL(src);
      }
      try {
        buffer = source.addSourceBuffer(codec);
        buffer.addEventListener("updateend", fill, { signal });
        buffer.addEventListener("error", fallback, { signal });
        void fill();
      } catch {
        fallback();
      }
    },
    { once: true, signal },
  );
  track.addEventListener("play", fill, { signal });
  track.addEventListener("timeupdate", fill, { signal });
  track.addEventListener("error", fallback, { signal });
  track.src = src;
  return release;
}
