const codec = 'audio/mp4; codecs="mp4a.40.2"';
const refillSeconds = 10;

// Native audio can buffer almost the entire track on entry. Feed the same
// fragmented M4A to the browser a few seconds ahead of the listener instead.
export function streamMusic(track: HTMLAudioElement, url: string) {
  if (!window.MediaSource?.isTypeSupported(codec)) {
    track.src = url;
    return;
  }

  const source = new window.MediaSource();
  const src = URL.createObjectURL(source);
  const controller = new AbortController();
  const { signal } = controller;
  let buffer: SourceBuffer | undefined;
  let loading = false;
  let offset = 0;
  let size = Infinity;

  function release() {
    if (signal.aborted) return;
    controller.abort();
    URL.revokeObjectURL(src);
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
