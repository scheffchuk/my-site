import * as T from "three";

// Shadow maps include off-camera casters. The Z prepass must only see solids
// that will actually render with the identical transform in the colour pass.
export const shadowLayer = 3;
export const cameraDepthLayer = 4;

export function isShadowCaster(mat: T.ShaderMaterial) {
  const kind = mat.uniforms.kind?.value ?? 0;
  return (
    mat.depthWrite &&
    !mat.transparent &&
    !(mat.uniforms.cutout?.value > 0) &&
    !(kind > 0 && kind <= 5)
  );
}

export type SectorInput = {
  mesh: T.Mesh;
  old: T.ShaderMaterial;
  next: T.ShaderMaterial;
  bounds: T.Box3;
  plants: boolean;
  inside: boolean;
};

export type BatchedSector = {
  name: string;
  batch: T.BatchedMesh;
  instanceId: number;
  fullGeoId: number;
  lowGeoId: number | null;
  bounds: T.Box3;
  old: T.ShaderMaterial;
  next: T.ShaderMaterial;
  plants: boolean;
  inside: boolean;
  indexStride: 2 | 4;
  visible: boolean;
};

export type BatchGroup = {
  batch: T.BatchedMesh;
  old: T.ShaderMaterial;
  next: T.ShaderMaterial;
  plants: boolean;
  sectors: BatchedSector[];
  anyVisible: boolean;
};

function attributeSignature(geometry: T.BufferGeometry) {
  if (!geometry.index || !geometry.attributes.position) return null;
  return Object.keys(geometry.attributes)
    .sort()
    .map((key) => {
      const a = geometry.attributes[key];
      return `${key}:${a.array.constructor.name}:${a.itemSize}:${Number(a.normalized)}`;
    })
    .join("|");
}

// Compact a sector's reduced index buffer against its slice of the batched vertex
// attributes so low-detail LODs store only referenced vertices.
function compactGeometry(
  source: T.BufferGeometry,
  vertexStart: number,
  indices: Uint16Array | Uint32Array,
) {
  const remap = new Map<number, number>();
  const used: number[] = [];
  const nextIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const original = indices[i];
    let mapped = remap.get(original);
    if (mapped === undefined) {
      mapped = used.length;
      remap.set(original, mapped);
      used.push(original);
    }
    nextIndices[i] = mapped;
  }
  const geometry = new T.BufferGeometry();
  const count = used.length;
  for (const [name, attr] of Object.entries(source.attributes)) {
    const src = attr.array;
    const itemSize = attr.itemSize;
    const Ctor = src.constructor as unknown as new (n: number) => T.TypedArray;
    const dst = new Ctor(count * itemSize);
    for (let i = 0; i < count; i++) {
      const srcBase = (vertexStart + used[i]) * itemSize;
      const dstBase = i * itemSize;
      for (let c = 0; c < itemSize; c++) dst[dstBase + c] = src[srcBase + c];
    }
    geometry.setAttribute(
      name,
      new T.BufferAttribute(dst, itemSize, attr.normalized),
    );
  }
  geometry.setIndex(
    new T.BufferAttribute(
      count <= 65535 ? new Uint16Array(nextIndices) : nextIndices,
      1,
    ),
  );
  return geometry;
}

const MAX_BATCH_VERTICES = 60000;

export function batchSectors(root: T.Group, candidates: SectorInput[]) {
  const buckets = new Map<string, SectorInput[]>();
  const materialIds = new Map<T.ShaderMaterial, number>();
  const unbatched: SectorInput[] = [];

  for (const item of candidates) {
    const sig = attributeSignature(item.mesh.geometry);
    const vertCount = item.mesh.geometry.attributes.position?.count ?? 0;
    if (!sig || item.old.transparent || vertCount > MAX_BATCH_VERTICES) {
      unbatched.push(item);
      continue;
    }
    let matId = materialIds.get(item.old);
    if (matId === undefined) {
      matId = materialIds.size;
      materialIds.set(item.old, matId);
    }
    const key = `${matId}|${sig}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(item);
  }

  // Split large material buckets into <= 60k-vertex chunks so every BatchedMesh
  // stays safely inside Uint16 index space across all WebGL2/ANGLE drivers.
  const chunks: SectorInput[][] = [];
  for (const items of buckets.values()) {
    let cur: SectorInput[] = [];
    let curVerts = 0;
    for (const item of items) {
      const v = item.mesh.geometry.attributes.position.count;
      if (cur.length && curVerts + v > MAX_BATCH_VERTICES) {
        chunks.push(cur);
        cur = [];
        curVerts = 0;
      }
      cur.push(item);
      curVerts += v;
    }
    if (cur.length) chunks.push(cur);
  }

  const groups: BatchGroup[] = [];
  for (const items of chunks) {
    if (items.length < 2) {
      unbatched.push(items[0]);
      continue;
    }
    let totalVertices = 0;
    let totalIndices = 0;
    for (const { mesh } of items) {
      totalVertices += mesh.geometry.attributes.position.count;
      totalIndices += mesh.geometry.index!.count;
    }
    const first = items[0];
    const batch = new T.BatchedMesh(
      items.length,
      totalVertices,
      totalIndices,
      first.next,
    );
    batch.name = `batch_${first.old.name}`;
    batch.frustumCulled = false;
    batch.perObjectFrustumCulled = false;
    batch.sortObjects = false;
    batch.matrixAutoUpdate = false;
    batch.updateMatrix();
    if (isShadowCaster(first.old)) {
      batch.layers.enable(shadowLayer);
      if (!first.plants) batch.layers.enable(cameraDepthLayer);
    }

    const sectors: BatchedSector[] = [];
    for (const item of items) {
      const { mesh, old, next, bounds, plants, inside } = item;
      const indexStride: 2 | 4 =
        mesh.geometry.index!.array.BYTES_PER_ELEMENT === 4 ? 4 : 2;
      const fullGeoId = batch.addGeometry(mesh.geometry);
      const instanceId = batch.addInstance(fullGeoId);
      batch.setMatrixAt(instanceId, mesh.matrixWorld);
      sectors.push({
        name: mesh.name,
        batch,
        instanceId,
        fullGeoId,
        lowGeoId: null,
        bounds,
        old,
        next,
        plants,
        inside,
        indexStride,
        visible: true,
      });
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    root.add(batch);
    groups.push({
      batch,
      old: first.old,
      next: first.next,
      plants: first.plants,
      sectors,
      anyVisible: true,
    });
  }

  return { groups, unbatched };
}

export function attachBatchLods(
  groups: BatchGroup[],
  lods: Map<string, Uint16Array | Uint32Array>,
) {
  for (const group of groups) {
    const pending: Array<{
      sector: BatchedSector;
      geometry: T.BufferGeometry;
    }> = [];
    let extraVertices = 0;
    let extraIndices = 0;
    for (const sector of group.sectors) {
      const indices = lods.get(sector.name);
      if (!indices || !indices.length) continue;
      const range = group.batch.getGeometryRangeAt(sector.fullGeoId);
      if (!range) continue;
      const compact = compactGeometry(
        group.batch.geometry,
        range.vertexStart,
        indices,
      );
      extraVertices += compact.attributes.position.count;
      extraIndices += compact.index!.count;
      pending.push({ sector, geometry: compact });
    }
    if (!pending.length) continue;
    const baseVertices = group.batch.geometry.attributes.position.count;
    const baseIndices = group.batch.geometry.index!.count;
    group.batch.setGeometrySize(
      baseVertices + extraVertices,
      baseIndices + extraIndices,
    );
    for (const { sector, geometry } of pending) {
      sector.lowGeoId = group.batch.addGeometry(geometry);
      geometry.dispose();
    }
    // Force BatchedMesh to recompute byte offsets in _multiDrawStarts if
    // setGeometrySize upgraded the index buffer from Uint16 to Uint32.
    if (group.sectors.length) {
      const id = group.sectors[0].instanceId;
      const prev = group.batch.getVisibleAt(id);
      group.batch.setVisibleAt(id, !prev);
      group.batch.setVisibleAt(id, prev);
    }
  }
}

export function setBatchOffscreenCasters(
  groups: BatchGroup[],
  active: boolean,
  skipCutout = false,
) {
  for (const group of groups) {
    if (skipCutout && group.plants) continue;
    if (active) {
      group.batch.visible = true;
      for (const sector of group.sectors) {
        group.batch.setVisibleAt(sector.instanceId, true);
      }
    } else {
      group.batch.visible = group.anyVisible;
      for (const sector of group.sectors) {
        group.batch.setVisibleAt(sector.instanceId, sector.visible);
      }
    }
  }
}
