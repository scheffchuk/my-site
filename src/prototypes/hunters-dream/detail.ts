import * as T from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {
  attachBatchLods,
  batchSectors,
  cameraDepthLayer,
  isShadowCaster,
  setBatchOffscreenCasters,
  shadowLayer,
  type BatchedSector,
  type BatchGroup,
  type SectorInput,
} from "./batching";
import { cachedFetch } from "./cache";
import {
  attachMeshSwayWeights,
  expandFlowerInstances,
  type FlowerChunk,
} from "./flowers";
import { bindFinishesAsync } from "./radiance";
import { closeTextureImage, enhanced, type Lighting } from "./surfaces";
import type { Settings } from "./graphics";

export const base = "/prototypes/hunters-dream/";

function textureImageDimensions(image: unknown) {
  if (!image || typeof image !== "object") return { width: 0, height: 0 };
  const width =
    "width" in image && typeof image.width === "number" ? image.width : 0;
  const height =
    "height" in image && typeof image.height === "number" ? image.height : 0;
  return { width, height };
}

function textureImageByteLength(image: unknown) {
  if (
    image &&
    typeof image === "object" &&
    "data" in image &&
    image.data &&
    typeof image.data === "object" &&
    "byteLength" in image.data &&
    typeof image.data.byteLength === "number"
  ) {
    return image.data.byteLength;
  }
  const { width, height } = textureImageDimensions(image);
  return width * height * 4;
}
export async function unpack(name: string, signal: AbortSignal) {
  const r = await cachedFetch(base + name, signal);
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
  shadowCaster: boolean;
};

type Binding = { uniform: { value: T.Texture }; preview: T.Texture };
type Upgrade = {
  bindings: Binding[];
  distance: number;
  texture?: T.Texture;
  pending?: Promise<void>;
  failed: boolean;
};
type Index = Record<string, { c?: number | string; n?: number | string }>;

function detailFile(id: number | string) {
  return typeof id === "number" ? `${id}.ktx2` : id;
}

export function detailManager(
  renderer: T.WebGLRenderer,
  light: Lighting,
  signal: AbortSignal,
  refresh: () => void,
) {
  const decoder = new KTX2Loader()
    .setTranscoderPath(base + "basis/")
    .setWorkerLimit(3)
    .detectSupport(renderer);
  const surfaces = new Map<T.ShaderMaterial, T.ShaderMaterial>();
  const sectors = new Map<string, Sector>();
  const batches: BatchGroup[] = [];
  const batchedSectors = new Map<string, BatchedSector>();
  const flowerChunks: FlowerChunk[] = [];
  const upgrades = new Map<string, Upgrade>();
  const defaults = new Set<T.Texture>();
  const pendingLods = new Map<string, { count: number; bytes: Uint8Array }>();
  let finishMaps: T.Texture[] = [];
  let prepared = false,
    indexReady = false,
    lodsReady = false,
    finishesReady = false,
    streamingPaused = false,
    index: Index = {},
    busy = 0,
    last = -Infinity,
    disposed = false,
    failed = false;
  const frustum = new T.Frustum(),
    pv = new T.Matrix4(),
    room = new T.Box3(new T.Vector3(-4, 43, -28), new T.Vector3(6, 51, -8));
  function registerUpgrades(mats: Iterable<T.ShaderMaterial>) {
    for (const material of mats) {
      for (const key of ["c", "n"] as const) {
        const rawId = index[material.name]?.[key];
        if (rawId === undefined) continue;
        const file = detailFile(rawId);
        const uniform = material.uniforms[key === "c" ? "albedo" : "relief"];
        if (!uniform.value) continue;
        let job = upgrades.get(file);
        if (!job)
          upgrades.set(
            file,
            (job = {
              bindings: [],
              distance: Infinity,
              failed: false,
            }),
          );
        if (!job.bindings.some((b) => b.uniform === uniform)) {
          job.bindings.push({ uniform, preview: uniform.value });
        }
      }
    }
  }
  function bindExistingFinishes(mats: Iterable<T.ShaderMaterial>) {
    if (!finishMaps.length) return;
    const byName = new Map<
      string,
      { map: T.Texture; center: number; depth: number }
    >();
    for (const map of finishMaps) {
      const meta = map.userData.finishMeta as
        { names: string[]; center: number; depth: number } | undefined;
      if (!meta) continue;
      for (const name of meta.names)
        byName.set(name, { map, center: meta.center, depth: meta.depth });
    }
    for (const material of mats) {
      const mask = byName.get(material.name);
      if (!mask) continue;
      material.uniforms.finishMap.value = mask.map;
      material.uniforms.finishMean.value = mask.center;
      material.uniforms.heightScale.value = mask.depth;
    }
  }
  function applyPendingLods(newGroups: BatchGroup[], newSectorNames: string[]) {
    if (!pendingLods.size) return;
    const batchLods = new Map<string, Uint16Array | Uint32Array>();
    const names = new Set<string>(newSectorNames);
    for (const group of newGroups) {
      for (const sector of group.sectors) names.add(sector.name);
    }
    for (const key of names) {
      const entry = pendingLods.get(key);
      if (!entry) continue;
      pendingLods.delete(key);
      const sector = sectors.get(key);
      const batched = batchedSectors.get(key);
      if (!sector && !batched) continue;
      const stride = sector
        ? sector.full?.array.BYTES_PER_ELEMENT === 4
          ? 4
          : 2
        : batched!.indexStride;
      const dest = new Uint8Array(entry.count * stride);
      MeshoptDecoder.decodeIndexBuffer(dest, entry.count, stride, entry.bytes);
      const decoded =
        stride === 4
          ? new Uint32Array(dest.buffer)
          : new Uint16Array(dest.buffer);
      if (sector) sector.low = new T.BufferAttribute(decoded, 1);
      else batchLods.set(key, decoded);
    }
    if (batchLods.size) attachBatchLods(newGroups, batchLods);
  }
  function ensureEnhanced(old: T.ShaderMaterial) {
    let next = surfaces.get(old);
    if (!next) {
      next = enhanced(old, light);
      surfaces.set(old, next);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      for (const channel of ["albedo", "relief"]) {
        const map = old.uniforms[channel].value as T.Texture | null;
        if (map) {
          map.anisotropy = Math.min(channel === "albedo" ? 16 : 8, maxAniso);
          if (next.defines.TREE_BARK) {
            map.wrapS = T.RepeatWrapping;
            map.wrapT = T.RepeatWrapping;
            map.needsUpdate = true;
          }
          defaults.add(map);
        }
      }
    }
    return next;
  }
  function add(root: T.Group, flowerInstances?: ArrayBuffer | null) {
    root.updateMatrixWorld(true);
    const addedMats = new Set<T.ShaderMaterial>();
    const trackEnhanced = (old: T.ShaderMaterial) => {
      const had = surfaces.has(old);
      const next = ensureEnhanced(old);
      if (!had) addedMats.add(next);
      return next;
    };
    if (flowerInstances) {
      const chunks = expandFlowerInstances(
        root,
        flowerInstances,
        trackEnhanced,
      );
      for (const chunk of chunks) flowerChunks.push(chunk);
    }
    const candidates: SectorInput[] = [];
    const newSectorNames: string[] = [];
    const registerUnbatched = (item: SectorInput, fixed: boolean) => {
      // Prepare the enhanced shader even for surfaces outside the first view.
      // update() selects Original when requested before any actual draws.
      item.mesh.material = item.next;
      const shadowCaster = isShadowCaster(item.old);
      if (shadowCaster) item.mesh.layers.enable(shadowLayer);
      newSectorNames.push(item.mesh.name);
      sectors.set(item.mesh.name, {
        mesh: item.mesh,
        old: item.old,
        next: item.next,
        bounds: item.bounds,
        full: item.mesh.geometry.index,
        plants: item.plants,
        inside: item.inside,
        fixed,
        shadowCaster,
      });
    };
    root.traverse((mesh) => {
      if (
        !(mesh instanceof T.Mesh) ||
        mesh instanceof T.InstancedMesh ||
        !(mesh.material instanceof T.ShaderMaterial)
      )
        return;
      const old = mesh.material;
      const next = trackEnhanced(old);
      const bounds = new T.Box3().setFromObject(mesh);
      const plants = [6, 8].includes(next.uniforms.kind.value);
      if (plants) {
        const scaleY =
          Math.abs(mesh.matrixWorld.elements[5]) || Math.abs(mesh.scale.y) || 1;
        attachMeshSwayWeights(mesh.geometry, scaleY, old.name);
        bounds.expandByScalar(0.08);
      }
      const item: SectorInput = {
        mesh,
        old,
        next,
        bounds,
        plants,
        inside: room.containsBox(bounds),
      };
      if (mesh.name.startsWith("main_") && !old.transparent)
        candidates.push(item);
      else registerUnbatched(item, mesh.name.startsWith("main_"));
    });
    const { groups, unbatched } = batchSectors(root, candidates);
    for (const item of unbatched) registerUnbatched(item, true);
    for (const group of groups) {
      batches.push(group);
      for (const sector of group.sectors)
        batchedSectors.set(sector.name, sector);
    }
    if (indexReady) registerUpgrades(addedMats);
    if (finishesReady) bindExistingFinishes(addedMats);
    if (lodsReady) applyPendingLods(groups, newSectorNames);
    if (prepared) last = -Infinity;
  }
  async function prepare() {
    try {
      const r = await cachedFetch(base + "detail/index.json", signal);
      if (!r.ok) throw Error("index");
      index = await r.json();
      if (disposed) return;
      indexReady = true;
      registerUpgrades(surfaces.values());
    } catch {
      if (!disposed) failed = true;
    }
    try {
      const buffer = await unpack("lod.bin", signal);
      await MeshoptDecoder.ready;
      if (disposed) return;
      const data = new DataView(buffer);
      const batchLods = new Map<string, Uint16Array | Uint32Array>();
      for (let pos = 0; pos < buffer.byteLength;) {
        const id = data.getUint32(pos, true),
          count = data.getUint32(pos + 4, true),
          size = data.getUint32(pos + 8, true);
        const key = "main_" + id;
        const sector = sectors.get(key);
        const batched = batchedSectors.get(key);
        pos += 12;
        if (sector || batched) {
          const stride = sector
            ? sector.full?.array.BYTES_PER_ELEMENT === 4
              ? 4
              : 2
            : batched!.indexStride;
          const dest = new Uint8Array(count * stride);
          MeshoptDecoder.decodeIndexBuffer(
            dest,
            count,
            stride,
            new Uint8Array(buffer, pos, size),
          );
          const decoded =
            stride === 4
              ? new Uint32Array(dest.buffer)
              : new Uint16Array(dest.buffer);
          if (sector) sector.low = new T.BufferAttribute(decoded, 1);
          else batchLods.set(key, decoded);
        } else {
          pendingLods.set(key, {
            count,
            bytes: new Uint8Array(buffer.slice(pos, pos + size)),
          });
        }
        pos += size;
      }
      attachBatchLods(batches, batchLods);
      lodsReady = true;
    } catch (e) {
      if (!disposed) {
        failed = true;
        console.warn("Reduced mesh data unavailable", e);
      }
    }
    try {
      const buffer = await unpack("finish.bin", signal);
      if (disposed) return;
      const decoded = await bindFinishesAsync(buffer, surfaces.values());
      if (disposed) {
        for (const t of decoded) {
          t.dispose();
          closeTextureImage(t.image);
        }
        return;
      }
      finishMaps = decoded;
      finishesReady = true;
      bindExistingFinishes(surfaces.values());
    } catch {
      if (!disposed) failed = true;
    }
    prepared = true;
  }
  function stream(file: string, job: Upgrade) {
    if (job.pending) return job.pending;
    busy++;
    const loadTexture: Promise<T.Texture> = file.endsWith(".webp")
      ? cachedFetch(base + "detail/" + file, signal)
          .then((r) => {
            if (!r.ok) throw Error(`detail/${file}`);
            return r.blob();
          })
          .then((blob) => createImageBitmap(blob))
          .then((bitmap) => {
            const preview = job.bindings[0].preview;
            const map = new T.Texture(bitmap);
            map.flipY = preview.flipY;
            map.generateMipmaps = true;
            map.minFilter = T.LinearMipmapLinearFilter;
            map.magFilter = T.LinearFilter;
            map.needsUpdate = true;
            return map;
          })
      : cachedFetch(base + "detail/" + file, signal)
          .then((r) => {
            if (!r.ok) throw Error(`detail/${file}`);
            return r.arrayBuffer();
          })
          .then(
            (buffer) =>
              new Promise<T.CompressedTexture>((resolve, reject) => {
                decoder.parse(buffer, resolve, reject);
              }),
          );
    job.pending = loadTexture
      .then((map) => {
        if (disposed) {
          closeTextureImage(map.image);
          map.dispose();
          return;
        }
        const preview = job.bindings[0].preview;
        map.wrapS = preview.wrapS;
        map.wrapT = preview.wrapT;
        map.colorSpace = preview.colorSpace;
        map.anisotropy = Math.min(
          preview.colorSpace === T.SRGBColorSpace ? 16 : 8,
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
    // When safely inside the opaque Workshop walls, cull lower/side exterior
    // sectors and flower chunks occluded by the hillside & masonry while keeping
    // the sky, Moon, doorway steps, and tall canopies visible through openings.
    const deepInside =
      Math.abs(camera.position.x - 1.3) < 4.1 &&
      camera.position.z < -10.5 &&
      camera.position.z > -26.2 &&
      camera.position.y > 43.2 &&
      camera.position.y < 50.5;
    const occludedFromRoom = (bounds: T.Box3, dist: number) =>
      deepInside &&
      ((bounds.max.y < 41.5 && dist > 15) ||
        (bounds.max.y < 44.2 && (bounds.max.x < -7.5 || bounds.min.x > 10.5)));
    for (const entry of sectors.values()) {
      const { mesh, full, low, bounds, old, next, plants, inside } = entry;
      const dist = bounds.distanceToPoint(camera.position);
      const isSky =
        next.uniforms.kind.value > 0 && next.uniforms.kind.value <= 5;
      // A bounding sphere covers a lot of empty space around long walls.
      // Leave moving gates and offscreen shadow/probe casters to Three.js.
      const inView = !entry.fixed || frustum.intersectsBox(bounds);
      const visible =
        s.original ||
        ((inView || s.shadows > 0) &&
          !(inside && inner > 17) &&
          !(!inside && !isSky && occludedFromRoom(bounds, dist)) &&
          (!plants || dist < s.foliage * 3.1 + 18));
      mesh.visible = visible;
      // Layer 1 still contributes to reflections, but never to camera depth.
      mesh.layers.set(inView || s.original ? 0 : 1);
      if (entry.shadowCaster) {
        mesh.layers.enable(shadowLayer);
        if (inView && !plants) mesh.layers.enable(cameraDepthLayer);
      }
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
      for (const rawId of Object.values(index[next.name])) {
        const job = upgrades.get(detailFile(rawId));
        if (job) job.distance = Math.min(job.distance, dist);
      }
    }
    for (const group of batches) {
      const { batch, old, next, plants } = group;
      batch.material = s.original ? old : next;
      let anyVisible = false;
      let nearest = Infinity;
      const materialJobs =
        tick && index[next.name] ? Object.values(index[next.name]) : null;
      for (const sector of group.sectors) {
        const dist = sector.bounds.distanceToPoint(camera.position);
        const inView = frustum.intersectsBox(sector.bounds);
        const visible =
          s.original ||
          (inView &&
            !(sector.inside && inner > 17) &&
            !(!sector.inside && occludedFromRoom(sector.bounds, dist)) &&
            (!plants || dist < s.foliage * 3.1 + 18));
        sector.visible = visible;
        batch.setVisibleAt(sector.instanceId, visible);
        if (!visible) continue;
        anyVisible = true;
        if (dist < nearest) nearest = dist;
        const geoId =
          sector.lowGeoId !== null &&
          !s.original &&
          dist > s.foliage * (plants ? 0.68 : 1)
            ? sector.lowGeoId
            : sector.fullGeoId;
        if (batch.getGeometryIdAt(sector.instanceId) !== geoId) {
          batch.setGeometryIdAt(sector.instanceId, geoId);
          batch.setVisibleAt(sector.instanceId, false);
          batch.setVisibleAt(sector.instanceId, true);
        }
        if (materialJobs && inView) {
          for (const rawId of materialJobs) {
            const job = upgrades.get(detailFile(rawId));
            if (job) job.distance = Math.min(job.distance, dist);
          }
        }
      }
      group.anyVisible = anyVisible;
      batch.visible = anyVisible;
      batch.renderOrder = s.original
        ? 0
        : Math.floor(nearest / 5) + Number(plants);
    }
    for (const chunk of flowerChunks) {
      const dist = chunk.bounds.distanceToPoint(camera.position);
      const inView = frustum.intersectsBox(chunk.bounds);
      const visible =
        s.original ||
        (inView &&
          !occludedFromRoom(chunk.bounds, dist) &&
          dist < s.foliage * 3.1 + 18);
      chunk.mesh.visible = visible;
      chunk.mesh.layers.set(inView || s.original ? 0 : 1);
      chunk.mesh.material = s.original ? chunk.old : chunk.next;
      chunk.mesh.renderOrder = s.original ? 0 : Math.floor(dist / 5) + 1;
      if (s.original) {
        chunk.mesh.count = chunk.maxCount;
      } else {
        const ratio =
          dist <= s.foliage * 0.58
            ? 1
            : dist <= s.foliage * 1.25
              ? 0.68
              : chunk.isFlower
                ? 0.4
                : 0.3;
        chunk.mesh.count = Math.max(1, Math.round(chunk.maxCount * ratio));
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
        !streamingPaused &&
        s.detail &&
        !s.original &&
        job.distance < Math.min(52, Math.max(36, s.foliage * 2)) &&
        !job.failed
      ) {
        requested = true;
        if (!job.pending && busy < 3) stream(id, job);
      }
    }
  }
  function stats() {
    let bytes =
        (light.radiance.value?.image.data?.byteLength ?? 0) +
        ((light.grainMap.value?.image.data?.byteLength ?? 0) * 4) / 3,
      count = 0;
    for (const t of finishMaps) {
      bytes += (textureImageByteLength(t.image) * 4) / 3;
    }
    for (const t of defaults) {
      const { width, height } = textureImageDimensions(t.image);
      bytes += (width * height * 4 * 4) / 3;
    }
    for (const j of upgrades.values())
      if (j.texture) {
        count++;
        if (j.texture.mipmaps?.length) {
          for (const m of j.texture.mipmaps)
            bytes += (m as { data?: Uint8Array }).data?.byteLength ?? 0;
        } else {
          const { width, height } = textureImageDimensions(j.texture.image);
          if (width && height) {
            bytes += (width * height * 4 * 4) / 3;
          }
        }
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
    for (const group of batches) {
      group.batch.material = group.old;
      group.batch.dispose();
    }
    const instancedMats = new Set<T.ShaderMaterial>();
    for (const chunk of flowerChunks) {
      chunk.mesh.material = chunk.old;
      chunk.mesh.dispose();
      instancedMats.add(chunk.old);
      instancedMats.add(chunk.next);
    }
    for (const m of instancedMats) m.dispose();
    for (const m of surfaces.values()) m.dispose();
    for (const t of finishMaps) {
      t.dispose();
      closeTextureImage(t.image);
    }
    for (const job of upgrades.values()) {
      closeTextureImage(job.texture?.image);
      job.texture?.dispose();
    }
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
    setStreamingPaused(paused: boolean) {
      streamingPaused = paused;
      if (!paused) last = -Infinity;
    },
    setOffscreenCasters(active: boolean, skipCutout = false) {
      setBatchOffscreenCasters(batches, active, skipCutout);
    },
    resources(detail: boolean) {
      return {
        finishMaps: detail ? finishMaps.length : 0,
        heightMaps: detail
          ? finishMaps.filter(
              (map) => map.userData.hasHeight || map.format === T.RGFormat,
            ).length
          : 0,
        lightCells: (light.radiance.value?.image.data?.byteLength ?? 0) / 4,
        fallback: failed,
        batchedSectors: batchedSectors.size,
        batchGroups: batches.length,
      };
    },
    dispose,
    invalidate: () => {
      last = -Infinity;
    },
  };
}
