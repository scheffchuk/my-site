import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { distribution } from "../../src/prototypes/hunters-dream/benchmark.ts";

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

for (const filename of process.argv.slice(2)) {
  const run = JSON.parse(readFileSync(filename, "utf8"));
  assert.equal(run.version, 1);
  assert.equal(run.width, 1920);
  assert.equal(run.height, 1080);
  assert.equal(run.settings.scale, 1);
  assert.equal(run.settings.adaptive, false);
  if (run.backend === "WebGL2" && run.rendering)
    assert.equal(run.webglError, 0, "Missing or failed WebGL validation");
  if (run.rendering) {
    const { finishMaps, heightMaps, lightCells, fallback } = run.rendering;
    assert.equal(fallback, false, "Some optional assets failed to load");
    assert.equal(lightCells, 240 * 80 * 200);
    assert.equal(run.detailMaps, run.settings.detail ? expectedDetailMaps : 0);
    assert.equal(finishMaps, run.settings.detail ? 106 : 0);
    assert.equal(heightMaps, run.settings.detail ? 10 : 0);
    console.log("Rendering", run.rendering);
  }
  assert.deepEqual(
    run.sections.map((s) => s.name),
    ["garden", "workshop", "field", "overlook", "gate"],
  );
  const verify = (record, samples) => {
    assert.ok(
      samples.length > 0 && samples.every((n) => n > 0 && Number.isFinite(n)),
    );
    const calculated = distribution(samples);
    assert.equal(record.frames, calculated.frames);
    for (const key of ["fps", "p50", "p95", "p99", "worst"]) {
      assert.ok(
        Math.abs(record[key] - calculated[key]) < 0.05,
        key + " differs from the raw samples",
      );
    }
  };
  for (const section of run.sections) {
    verify(section, section.frameMs);
    assert.ok(
      section.frameMs.reduce((sum, n) => sum + n, 0) >=
        run.sectionMs - section.worst - 5,
    );
    assert.ok(section.maxTriangles > 0 && section.maxCalls > 0);
    assert.ok(section.gpuMs.every((n) => Number.isFinite(n) && n > 0));
  }
  verify(
    run,
    run.sections.flatMap((s) => s.frameMs),
  );
  console.log(
    run.backend,
    run.adapter,
    run.settings.original ? "original" : run.settings.preset,
    run.detailMaps,
    "HD maps",
  );
  console.table(
    [
      ...run.sections,
      { ...run, name: "Overall", gpuMs: run.sections.flatMap((s) => s.gpuMs) },
    ].map(({ name, frames, fps, p95, worst, gpuMs }) => ({
      name,
      frames,
      fps,
      p95,
      worst,
      gpuP95: gpuMs.length ? distribution(gpuMs).p95 : "—",
    })),
  );
}
