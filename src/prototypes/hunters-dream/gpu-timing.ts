import type { Report } from "./benchmark";

// Limit the queue of unfinished frames. On a busy GPU the browser can otherwise
// submit many stale camera poses, then block the main thread for a whole batch.
// Poll only on animation frames, never wait synchronously for the driver.
export function frameQueue(gl: WebGL2RenderingContext) {
  const pending: WebGLSync[] = [];
  function full() {
    while (pending.length) {
      const status = gl.clientWaitSync(pending[0], 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) break;
      gl.deleteSync(pending.shift()!);
    }
    return pending.length >= 3;
  }
  function submit() {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) pending.push(fence);
  }
  function dispose() {
    for (const fence of pending) gl.deleteSync(fence);
    pending.length = 0;
  }
  return { full, submit, dispose };
}

// Read asynchronously. A disjoint counter invalidates all in-flight samples.
export function gpuTimer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pending: { query: WebGLQuery; section: string }[] = [];
  const samples: Record<string, number[]> = {};
  let active = false;
  function collect() {
    if (!ext) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (pending.length) {
      const { query, section } = pending[0];
      if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))
        break;
      if (!disjoint) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (ms > 0)
          (samples[section] ??= []).push(Math.round(ms * 1000) / 1000);
      }
      gl.deleteQuery(query);
      pending.shift();
    }
  }
  function start(section: string) {
    if (!ext) return;
    collect();
    if (!section || pending.length >= 10) return;
    const query = gl.createQuery();
    if (!query) return;
    pending.push({ query, section });
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    active = true;
  }
  function end() {
    if (active) gl.endQuery(ext.TIME_ELAPSED_EXT);
    active = false;
  }
  function reset() {
    end();
    for (const q of pending) gl.deleteQuery(q.query);
    pending.length = 0;
    for (const key of Object.keys(samples)) delete samples[key];
  }
  function attach(report: Report) {
    collect();
    for (const section of report.sections) {
      section.gpuMs = samples[section.name] ?? [];
    }
    reset();
    return report;
  }
  return { start, end, reset, attach };
}
