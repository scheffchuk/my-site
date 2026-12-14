import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PerspectiveCamera } from "three";
import { defaults } from "../../src/prototypes/hunters-dream/graphics.ts";
import { frameQueue } from "../../src/prototypes/hunters-dream/gpu-timing.ts";
import {
  Tour,
  distribution,
} from "../../src/prototypes/hunters-dream/benchmark.ts";

test("frame pacing bounds queued work without blocking or dropping elapsed time", () => {
  let made = 0,
    completed = 0;
  const deleted = [];
  const queue = frameQueue({
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    TIMEOUT_EXPIRED: 2,
    fenceSync: () => ++made,
    deleteSync: (fence) => deleted.push(fence),
    clientWaitSync(fence, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return fence > completed ? 2 : 3;
    },
  });
  const draws = [];
  for (let t = 0; t < 6; t++) {
    if (t === 5) completed = 2;
    if (queue.full()) continue;
    draws.push(t * 16);
    queue.submit();
  }
  assert.deepEqual(draws, [0, 16, 32, 80]);
  assert.deepEqual(deleted, [1, 2]);
  queue.dispose();
  assert.deepEqual(deleted, [1, 2, 3, 4]);
});

test("the benchmark uses elapsed time, and includes stalls in the slow tail", () => {
  const frames = [10, 10, 10, 50];
  const report = distribution(frames);
  assert.equal(report.fps, 50);
  assert.equal(report.p50, 10);
  assert.equal(report.p95, 50);
  assert.equal(report.over33, 1);
});

function runTour() {
  const tour = new Tour();
  const camera = new PerspectiveCamera();
  const views = Array(4).fill({
    pos: [0, 1, 0],
    dir: [0, 0, -1],
    up: [0, 1, 0],
    lens: 20,
  });
  const gate = [];
  for (let t = 0; t < 35000; t += 20) {
    if (tour.update(t, camera, views, () => 34, { triangles: 10, calls: 2 }))
      break;
    if (tour.section === "gate") gate.push(camera.position.x);
  }
  return { tour, gate };
}

test("warmup time is excluded from all five segments and the gate route traverses both sides", () => {
  const { tour, gate } = runTour();
  const result = tour.report("synthetic", "test", {}, 1920, 1080, 2000, 0);
  assert.equal(result.fps, 50);
  assert.equal(result.frames, 1250);
  assert.deepEqual(
    result.sections.map((s) => s.name),
    ["garden", "workshop", "field", "overlook", "gate"],
  );
  assert.ok(
    result.sections.every(
      (s) => s.frames === 250 && s.maxTriangles === 10 && s.maxCalls === 2,
    ),
  );
  assert.equal(Math.min(...gate), -5);
  assert.ok(Math.max(...gate) > 9.9);
});

test("the report checker rejects failed draws even with regular frame timing", (t) => {
  const { tour } = runTour();
  const directory = mkdtempSync(join(tmpdir(), "dream-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, "run.json");
  const check = fileURLToPath(new URL("./check-report.mjs", import.meta.url));
  const detailIndex = JSON.parse(
    readFileSync(
      new URL(
        "../../public/prototypes/hunters-dream/detail/index.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const expectedDetailMaps = new Set(
    Object.values(detailIndex).flatMap((ch) => Object.values(ch)),
  ).size;
  function verify(webglError) {
    const report = tour.report(
      "test",
      "WebGL2",
      defaults(),
      1920,
      1080,
      2000,
      expectedDetailMaps,
      {
        finishMaps: 106,
        heightMaps: 10,
        lightCells: 3840000,
        fallback: false,
        hdr: true,
        temporal: true,
        volumetric: true,
      },
      webglError,
    );
    writeFileSync(filename, JSON.stringify(report));
    return spawnSync(process.execPath, [check, filename], { encoding: "utf8" });
  }
  assert.equal(verify(0).status, 0);
  const failed = verify(0x502);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /failed WebGL validation/);
});
