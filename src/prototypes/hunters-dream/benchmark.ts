import * as T from "three";
import type { Settings } from "./graphics";

export type Shot = { pos: number[]; dir: number[]; lens: number; up: number[] };
type Rendering = {
  finishMaps: number;
  heightMaps: number;
  lightCells: number;
  fallback: boolean;
  hdr: boolean;
  temporal: boolean;
  volumetric: boolean;
  ao?: boolean;
  upscaled?: boolean;
  batchedSectors?: number;
  batchGroups?: number;
};
const route = ["garden", "workshop", "field", "overlook", "gate"] as const;
const warmup = 1200,
  duration = 5000;
const rounded = (n: number) => Number(n.toFixed(2));
export function distribution(samples: number[]) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const percentile = (p: number) =>
    rounded(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? 0);
  return {
    frames: samples.length,
    fps: rounded(
      (1000 * samples.length) /
        Math.max(
          1,
          samples.reduce((a, b) => a + b, 0),
        ),
    ),
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    worst: percentile(1),
    over33: samples.filter((t) => t > 1000 / 30 + 0.1).length,
  };
}

export class Tour {
  private index = 0;
  private start = -1;
  private previous = -1;
  private samples: number[][] = route.map(() => []);
  private readonly lookTarget = new T.Vector3();
  private readonly lookDir = new T.Vector3();
  private triangles: number[][] = route.map(() => []);
  private calls: number[][] = route.map(() => []);
  get sampling() {
    return this.previous >= 0;
  }
  get section() {
    return route[this.index] ?? "";
  }
  // A time-based route keeps the same physical speed regardless of frame rate.
  update(
    now: number,
    camera: T.PerspectiveCamera,
    views: Shot[],
    height: (x: number, z: number) => number,
    draw: { triangles: number; calls: number },
  ) {
    if (this.start < 0) this.start = now;
    let elapsed = now - this.start - warmup;
    if (elapsed >= 0) {
      if (this.previous >= 0) {
        this.samples[this.index].push(now - this.previous);
        this.triangles[this.index].push(draw.triangles);
        this.calls[this.index].push(draw.calls);
      }
      this.previous = now;
      if (elapsed >= duration && this.samples[this.index].length) {
        if (++this.index === route.length) return true;
        this.start = now;
        this.previous = -1;
        elapsed = -warmup;
      }
    }
    const t = Math.max(0, elapsed / duration),
      angle = t * Math.PI * 2;
    if (this.index === 4) {
      const x = -5 + 15 * t;
      camera.position.set(x, height(x, 27.1) + 1.57, 27.1);
      camera.up.set(0, 1, 0);
      camera.lookAt(
        x + 5,
        camera.position.y - 0.45,
        27.1 - 0.8 * Math.sin(Math.PI * t),
      );
      camera.fov = 61;
    } else {
      const shot = views[[1, 0, 2, 3][this.index]];
      camera.position.fromArray(shot.pos);
      camera.up.fromArray(shot.up);
      camera.lookAt(
        this.lookTarget
          .copy(camera.position)
          .add(this.lookDir.fromArray(shot.dir)),
      );
      camera.rotateY(0.45 * Math.sin(angle));
      camera.translateX(0.34 * Math.sin(angle));
      camera.translateZ(-0.23 * (1 - Math.cos(angle)));
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan(18 / shot.lens / (16 / 9)),
      );
    }
    camera.aspect = 16 / 9;
    camera.updateProjectionMatrix();
    return false;
  }
  report(
    adapter: string,
    backend: string,
    settings: Settings,
    width: number,
    height: number,
    loadMs: number,
    detailMaps: number,
    rendering?: Rendering,
    webglError?: number,
  ) {
    const sections = route.map((name, i) => ({
      name,
      ...distribution(this.samples[i]),
      maxTriangles: Math.max(...this.triangles[i]),
      maxCalls: Math.max(...this.calls[i]),
      frameMs: this.samples[i].map(rounded),
      gpuMs: [] as number[],
    }));
    return {
      version: 1,
      date: new Date().toISOString(),
      browser: navigator.userAgent,
      adapter,
      backend,
      width,
      height,
      settings: { ...settings, adaptive: false, scale: 1 },
      detailMaps,
      rendering,
      webglError,
      loadMs: rounded(loadMs),
      warmupMs: warmup,
      sectionMs: duration,
      ...distribution(this.samples.flat()),
      sections,
    };
  }
}
export type Report = ReturnType<Tour["report"]>;
