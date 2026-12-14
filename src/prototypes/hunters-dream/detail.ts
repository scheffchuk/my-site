import * as T from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { bindFinishes } from "./radiance";
import { enhanced, type Lighting } from "./surfaces";
import type { Settings } from "./graphics";

export const base = "/prototypes/hunters-dream/";
export async function unpack(name: string, signal: AbortSignal) {
  const r = await fetch(base + name, { signal });
  if (!r.ok || !r.body) throw Error(name);
  return new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

type Sector = {
  mesh: T.Mesh;
  old: T.ShaderMaterial;
  next: T.ShaderMaterial;
  bounds: T.Box3;
  full: T.BufferAttribute | null;
  low?: T.BufferAttribute;
  plants: boolean;
  inside: boolean;
  fixed: boolean;
};
type Binding = { uniform: { value: T.Texture }; preview: T.Texture };
type Upgrade = {
  bindings: Binding[];
  distance: number;
  texture?: T.CompressedTexture;
  pending?: Promise<void>;
  failed: boolean;
};
type Index = Record<string, { c?: number; n?: number }>;

export function detailManager(
  renderer: T.WebGLRenderer,
  light: Lighting,
  signal: AbortSignal,
  refresh: () => void,
) {
  const decoder = new KTX2Loader()
    .setTranscoderPath(base + "basis/")
    .setWorkerLimit(2)
    .detectSupport(renderer);
  const surfaces = new Map<T.ShaderMaterial, T.ShaderMaterial>();
  const sectors = new Map<string, Sector>();
  const upgrades = new Map<number, Upgrade>();
  const defaults = new Set<T.Texture>();
  let finishMaps: T.DataTexture[] = [];
  let prepared = false,
    index: Index = {},
    busy = 0,
    last = -Infinity,
    disposed = false,
    failed = false;
  const frustum = new T.Frustum(),
    pv = new T.Matrix4(),
    room = new T.Box3(new T.Vector3(-4, 43, -28), new T.Vector3(6, 51, -8));
  function add(root: T.Group) {
    root.updateMatrixWorld(true);
    root.traverse((mesh) => {
      if (
        !(mesh instanceof T.Mesh) ||
        !(mesh.material instanceof T.ShaderMaterial)
      )
        return;
      const old = mesh.material;
      let next = surfaces.get(old);
      if (!next) {
        next = enhanced(old, light);
        surfaces.set(old, next);
        for (const channel of ["albedo", "relief"]) {
          const map = old.uniforms[channel].value;
          if (map) defaults.add(map);
        }
      }
      const bounds = new T.Box3().setFromObject(mesh);
      const plants = [6, 8].includes(next.uniforms.kind.value);
      if (plants) bounds.expandByScalar(0.08);
      sectors.set(mesh.name, {
        mesh,
        old,
        next,
        bounds,
        full: mesh.geometry.index,
        plants,
        inside: room.containsBox(bounds),
        fixed: mesh.name.startsWith("main_"),
      });
    });
  }
  async function prepare() {
    try {
      const r = await fetch(base + "detail/index.json", { signal });
      if (!r.ok) throw Error("index");
      index = await r.json();
      if (disposed) return;
      for (const material of surfaces.values()) {
        for (const key of ["c", "n"] as const) {
          const id = index[material.name]?.[key];
          if (id === undefined) continue;
          const uniform = material.uniforms[key === "c" ? "albedo" : "relief"];
          if (!uniform.value) continue;
          let job = upgrades.get(id);
          if (!job)
            upgrades.set(
              id,
              (job = {
                bindings: [],
                distance: Infinity,
                failed: false,
              }),
            );
          job.bindings.push({ uniform, preview: uniform.value });
        }
      }
    } catch {
      if (!disposed) failed = true;
    }
    try {
      const buffer = await unpack("lod.bin", signal);
      await MeshoptDecoder.ready;
      if (disposed) return;
      const data = new DataView(buffer);
      for (let pos = 0; pos < buffer.byteLength;) {
        const id = data.getUint32(pos, true),
          count = data.getUint32(pos + 4, true),
          size = data.getUint32(pos + 8, true);
        const sector = sectors.get("main_" + id);
        pos += 12;
        if (sector) {
          const stride = sector.full?.array.BYTES_PER_ELEMENT === 4 ? 4 : 2;
          const dest = new Uint8Array(count * stride);
          MeshoptDecoder.decodeIndexBuffer(
            dest,
            count,
            stride,
            new Uint8Array(buffer, pos, size),
          );
          sector.low = new T.BufferAttribute(
            stride === 4
              ? new Uint32Array(dest.buffer)
              : new Uint16Array(dest.buffer),
            1,
          );
        }
        pos += size;
      }
    } catch (e) {
      if (!disposed) {
        failed = true;
        console.warn("Reduced mesh data unavailable", e);
      }
    }
    try {
      const buffer = await unpack("finish.bin", signal);
      if (disposed) return;
      finishMaps = bindFinishes(buffer, surfaces.values());
    } catch {
      if (!disposed) failed = true;
    }
    prepared = true;
  }
  function stream(id: number, job: Upgrade) {
    if (job.pending) return job.pending;
    busy++;
    job.pending = decoder
      .loadAsync(base + "detail/" + id + ".ktx2")
      .then((map) => {
        if (disposed) {
          map.dispose();
          return;
        }
        const preview = job.bindings[0].preview;
        map.wrapS = preview.wrapS;
        map.wrapT = preview.wrapT;
        map.colorSpace = preview.colorSpace;
        map.anisotropy = Math.min(
          preview.colorSpace === T.SRGBColorSpace ? 8 : 4,
          renderer.capabilities.getMaxAnisotropy(),
        );
        job.texture = map;
      })
      .catch(() => {
        job.failed = true;
        failed = true;
      })
      .finally(() => {
        busy--;
        job.pending = undefined;
        if (!disposed) {
          last = -Infinity;
          refresh();
        } else if (!busy) decoder.dispose();
      });
    return job.pending;
  }
  // A benchmark must see the same textures regardless of previous exploration.
  async function warmup(cancelled: () => boolean) {
    // A stream may already be pending when the benchmark button is pressed.
    // Await its existing promise as part of the same warmup.
    const queue = [...upgrades].filter(([, j]) => !j.texture && !j.failed);
    async function worker() {
      while (queue.length && !disposed && !cancelled()) {
        const [id, job] = queue.shift()!;
        await stream(id, job);
      }
    }
    await Promise.all([worker(), worker()]);
  }
  let requested = false;
  function update(
    camera: T.PerspectiveCamera,
    s: Settings,
    now: number,
    testing: boolean,
  ) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const tick = now - last > 400;
    if (tick) for (const job of upgrades.values()) job.distance = Infinity;
    const inner = room.distanceToPoint(camera.position);
    for (const entry of sectors.values()) {
      const { mesh, full, low, bounds, old, next, plants, inside } = entry;
      const dist = bounds.distanceToPoint(camera.position);
      // A bounding sphere covers a lot of empty space around long walls.
      // Leave moving gates and offscreen shadow/probe casters to Three.js.
      const inView = !entry.fixed || frustum.intersectsBox(bounds);
      const visible =
        s.original ||
        ((inView || s.shadows > 0) &&
          !(inside && inner > 17) &&
          (!plants || dist < s.foliage * 3.1 + 18));
      mesh.visible = visible;
      // Layer 1 still contributes to shadows and reflections. Keep tight
      // box culling for the main view even when the other cameras are active.
      mesh.layers.set(inView || s.original ? 0 : 1);
      mesh.material = s.original ? old : next;
      // Draw nearby solid surfaces before distant alpha-tested vegetation.
      // Transparent sky layers have their own ordering.
      if (!old.transparent)
        mesh.renderOrder = s.original
          ? 0
          : Math.floor(dist / 5) + Number(plants);
      const indexBuffer =
        low && !s.original && dist > s.foliage * (plants ? 0.68 : 1)
          ? low
          : full;
      if (mesh.geometry.index !== indexBuffer)
        mesh.geometry.setIndex(indexBuffer);
      if (!visible || !tick || !index[next.name] || !inView) continue;
      for (const id of Object.values(index[next.name])) {
        const job = upgrades.get(id);
        if (job) job.distance = Math.min(job.distance, dist);
      }
    }
    if (!tick) return;
    last = now;
    requested = false;
    for (const [id, job] of [...upgrades].sort(
      (a, b) => a[1].distance - b[1].distance,
    )) {
      if (job.texture) {
        for (const b of job.bindings)
          b.uniform.value = s.detail ? job.texture : b.preview;
      } else if (
        !testing &&
        s.detail &&
        !s.original &&
        job.distance < Math.min(38, s.foliage) &&
        !job.failed
      ) {
        requested = true;
        if (!job.pending && busy < 2) stream(id, job);
      }
    }
  }
  function stats() {
    let bytes =
        (light.radiance.value?.image.data?.byteLength ?? 0) +
        ((light.grainMap.value?.image.data?.byteLength ?? 0) * 4) / 3,
      count = 0;
    for (const t of finishMaps) bytes += (t.image.data.byteLength * 4) / 3;
    for (const t of defaults)
      bytes += (t.image.width * t.image.height * 4 * 4) / 3;
    for (const j of upgrades.values())
      if (j.texture) {
        count++;
        for (const m of j.texture.mipmaps ?? []) bytes += m.data.byteLength;
      }
    return {
      memory: Math.round(bytes / 1048576),
      detail: count,
      loading: !prepared || !!busy || requested,
      fallback: failed,
    };
  }
  function dispose() {
    disposed = true;
    if (!busy) decoder.dispose();
    for (const s of sectors.values()) {
      s.mesh.material = s.old;
      if (s.low) {
        s.mesh.geometry.setIndex(s.low);
        s.mesh.geometry.dispose();
        s.mesh.geometry.setIndex(s.full);
      }
    }
    for (const m of surfaces.values()) m.dispose();
    for (const t of finishMaps) t.dispose();
    for (const job of upgrades.values()) job.texture?.dispose();
  }
  return {
    add,
    trackTextures(maps: T.Texture[]) {
      for (const map of maps) defaults.add(map);
    },
    prepare,
    update,
    warmup,
    stats,
    resources(detail: boolean) {
      return {
        finishMaps: detail ? finishMaps.length : 0,
        heightMaps: detail
          ? finishMaps.filter((map) => map.format === T.RGFormat).length
          : 0,
        lightCells: (light.radiance.value?.image.data.byteLength ?? 0) / 4,
        fallback: failed,
      };
    },
    dispose,
    invalidate: () => {
      last = -Infinity;
    },
  };
}
