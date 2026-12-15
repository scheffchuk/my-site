import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { read as readKtx } from "ktx-parse";
import * as T from "three";
import {
  bindFinishes,
  buildGroundMistMap,
  inspectFinishes,
  loadRadiance,
  workshopMoonShader,
} from "../../src/prototypes/hunters-dream/radiance.ts";
import {
  ASSET_VERSION,
  CACHE_NAME,
  cachedFetch,
} from "../../src/prototypes/hunters-dream/cache.ts";
import { temporalResolve } from "../../src/prototypes/hunters-dream/temporal.ts";
import {
  attachBatchLods,
  batchSectors,
  cameraDepthLayer,
  isShadowCaster,
  setBatchOffscreenCasters,
  shadowLayer,
} from "../../src/prototypes/hunters-dream/batching.ts";
import {
  attachMeshSwayWeights,
  attachPrefabSwayWeights,
  expandFlowerInstances,
  parseFlowerInstances,
} from "../../src/prototypes/hunters-dream/flowers.ts";
import { moon, projectMoon } from "../../src/prototypes/hunters-dream/moon.ts";

const unpack = (name) => {
  const path = new URL(
    "../../public/prototypes/hunters-dream/" + name,
    import.meta.url,
  );
  const bytes = gunzipSync(readFileSync(path));
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
};

test("every streamed KTX2 normal map has a valid mip index after stripping", () => {
  const dir = new URL(
    "../../public/prototypes/hunters-dream/detail/",
    import.meta.url,
  );
  const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8"));
  const ids = new Set(
    Object.values(index)
      .map(({ n }) => n)
      .filter(Number.isInteger),
  );
  assert.ok(ids.size > 0);
  for (const id of ids) {
    const file = `${id}.ktx2`;
    const { pixelWidth, pixelHeight, levels } = readKtx(
      readFileSync(new URL(file, dir)),
    );
    const maxLevels =
      1 + Math.floor(Math.log2(Math.max(pixelWidth, pixelHeight)));
    assert.ok(levels.length > 0 && levels.length <= maxLevels, file);
    assert.ok(
      levels.every((level) => level.levelData.byteLength > 0),
      file,
    );
  }
});

test("the baked masks match the browser texture formats and parallax inputs", () => {
  const data = unpack("finish.bin");
  const entries = inspectFinishes(data);
  assert.equal(entries.length, 106);
  assert.equal(entries.filter((e) => e.depth > 0).length, 10);
  const byName = new Map();
  for (const e of entries) {
    assert.equal(e.format, "webp");
    // Verify RIFF....WEBP header on every packed mask frame.
    assert.equal(new TextDecoder().decode(e.bytes.subarray(0, 4)), "RIFF");
    assert.equal(new TextDecoder().decode(e.bytes.subarray(8, 12)), "WEBP");
    for (const name of e.names) byName.set(name, e);
  }
  for (const name of ["Stone Path Main", "House Brick Wall"]) {
    assert.ok(byName.get(name)?.depth > 0);
  }
  assert.equal(byName.get("Metal Fence")?.depth, 0);
  assert.equal(byName.get("Moon"), undefined);
  assert.throws(() => inspectFinishes(data.slice(0, -1)), /Malformed/);

  // Legacy v1 raw buffers remain supported synchronously by bindFinishes.
  const header = new TextEncoder().encode(
    JSON.stringify([
      {
        names: ["Stone Path Main"],
        width: 2,
        height: 2,
        center: 128,
        depth: 0.009,
      },
      { names: ["Metal Fence"], width: 2, height: 2, center: 100, depth: 0 },
    ]),
  );
  const raw = new Uint8Array(4 + header.byteLength + 8 + 4);
  new DataView(raw.buffer).setUint32(0, header.byteLength, true);
  raw.set(header, 4);
  const make = (name) =>
    new T.ShaderMaterial({
      name,
      uniforms: {
        finishMap: { value: null },
        finishMean: { value: -1 },
        heightScale: { value: 0 },
      },
    });
  const stone = make("Stone Path Main"),
    metal = make("Metal Fence");
  const maps = bindFinishes(raw.buffer, [stone, metal]);
  assert.equal(maps.length, 2);
  assert.equal(stone.uniforms.finishMap.value.format, T.RGFormat);
  assert.equal(metal.uniforms.finishMap.value.format, T.RedFormat);
  for (const m of [...maps, stone, metal]) m.dispose();
});

test("the light field samples enclosed space, open sky and the garden lantern", () => {
  const field = unpack("radiance.bin"),
    grain = unpack("grain.bin");
  assert.throws(() => loadRadiance(field, new ArrayBuffer(1)), /dimensions/);
  const { radiance, relief } = loadRadiance(field, grain);
  assert.equal(radiance.magFilter, T.LinearFilter);
  const cell = (x, y, z) => {
    const { width, height, data } = radiance.image;
    const i =
      4 *
      (Math.floor((x + 32) / 0.4) +
        width *
          (Math.floor((y - 26) / 0.4) + height * Math.floor((z + 40) / 0.4)));
    return data.slice(i, i + 4);
  };
  assert.ok(cell(1, 45, -18)[0] < 20);
  assert.ok(cell(-14, 44, -18)[0] > 230);
  const [, r, g, b] = cell(-8, 40, -3);
  assert.ok(Math.hypot(r - 128, g - 128, b - 128) > 30);
  assert.equal(relief.generateMipmaps, true);
  radiance.dispose();
  relief.dispose();
});

test("temporal reprojection preserves the lens and forgets history at cuts and resizes", () => {
  const source = new T.WebGLRenderTarget(1920, 1080, {
    depthTexture: new T.DepthTexture(1920, 1080),
  });
  const lens = new T.PerspectiveCamera(60, 16 / 9, 0.055, 4200);
  lens.position.set(-14, 39, 6);
  lens.lookAt(0, 44, -15);
  lens.updateMatrixWorld();
  const original = lens.projectionMatrix.clone();
  const resolve = temporalResolve(source);
  const sample = () => {
    let blend, transform;
    const phase = resolve.begin(lens);
    assert.notDeepEqual(lens.projectionMatrix.elements, original.elements);
    resolve.finish(lens, (material, target) => {
      blend = material.uniforms.blend.value;
      transform = material.uniforms.toPrevious.value.clone();
      assert.notEqual(target.texture, material.uniforms.history.value);
      assert.equal(target.width, source.width);
    });
    assert.deepEqual(lens.projectionMatrix.elements, original.elements);
    assert.equal(resolve.reprojection.blend.value, blend);
    assert.deepEqual(resolve.reprojection.toPrevious.value, transform);
    return { blend, transform, phase };
  };
  const initial = sample();
  assert.equal(initial.blend, 0);
  assert.equal(initial.phase, 0);
  const stable = sample();
  assert.ok(stable.blend > 0);
  const phases = [initial.phase, stable.phase];
  for (let i = 2; i < 8; ++i) phases.push(sample().phase);
  assert.equal(new Set(phases).size, 8);
  assert.ok(phases.every((p) => p >= 0 && p < 1));
  assert.equal(sample().phase, 0);
  const point = new T.Vector3(0.24, -0.18, 0.96);
  assert.ok(
    point.distanceTo(point.clone().applyMatrix4(stable.transform)) < 1e-8,
  );
  lens.position.x += 1;
  lens.updateMatrixWorld();
  assert.ok(
    point.distanceTo(point.clone().applyMatrix4(sample().transform)) > 0.01,
  );
  resolve.reset();
  assert.equal(resolve.reprojection.blend.value, 0);
  assert.equal(sample().blend, 0);
  sample();
  source.setSize(1440, 900);
  const resized = sample();
  assert.equal(resized.blend, 0);
  assert.equal(resized.phase, 0);
  resolve.dispose();
  source.dispose();
});

test("temporalResolve supports TAAU upscaling into a full-resolution 4K history buffer", () => {
  const source = new T.WebGLRenderTarget(2700, 1519, {
    depthTexture: new T.DepthTexture(2700, 1519),
  });
  const lens = new T.PerspectiveCamera(60, 16 / 9, 0.055, 4200);
  lens.position.set(-14, 39, 6);
  lens.lookAt(0, 44, -15);
  lens.updateMatrixWorld();
  const original = lens.projectionMatrix.clone();
  const resolve = temporalResolve(source);

  const jitters = new Set();
  for (let i = 0; i < 16; i++) {
    resolve.begin(lens, 3840, 2160);
    const dx = lens.projectionMatrix.elements[8] - original.elements[8];
    const dy = lens.projectionMatrix.elements[9] - original.elements[9];
    jitters.add(`${dx.toFixed(8)},${dy.toFixed(8)}`);
    resolve.finish(lens, (material, target) => {
      assert.equal(target.width, 3840);
      assert.equal(target.height, 2160);
      assert.equal(material.uniforms.upscaling.value, 1);
      assert.ok(
        Math.abs(material.uniforms.jitterUv.value.x + dx / 2) < 1e-9,
        "jitterUv.x should cancel the NDC shift",
      );
      assert.ok(
        Math.abs(material.uniforms.jitterUv.value.y + dy / 2) < 1e-9,
        "jitterUv.y should cancel the NDC shift",
      );
      assert.equal(material.uniforms.historyPixel.value.x, 1 / 3840);
      assert.equal(material.uniforms.historyPixel.value.y, 1 / 2160);
    });
    assert.deepEqual(lens.projectionMatrix.elements, original.elements);
  }
  assert.equal(jitters.size, 16);

  // Changing internal render resolution resets history cleanly even at the same 4K output
  source.setSize(3840, 2160);
  resolve.begin(lens, 3840, 2160);
  resolve.finish(lens, (material, target) => {
    assert.equal(material.uniforms.blend.value, 0);
    assert.equal(material.uniforms.upscaling.value, 0);
    assert.equal(target.width, 3840);
    assert.equal(target.height, 2160);
  });
  resolve.dispose();
  source.dispose();
});

test("static sectors merge into BatchedMesh groups by material and UV layout with LOD switching", () => {
  const root = new T.Group();
  const old = new T.ShaderMaterial({ name: "Stone" });
  const next = new T.ShaderMaterial({ name: "Stone" });

  function makeSector(name, x, normalizedUv) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.BufferAttribute(
        new Uint16Array([0, 0, 0, 65535, 0, 0, 0, 65535, 0, 65535, 65535, 0]),
        3,
        true,
      ),
    );
    g.setAttribute(
      "normal",
      new T.BufferAttribute(
        new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127, 0, 0, 127]),
        3,
        true,
      ),
    );
    g.setAttribute(
      "uv",
      normalizedUv
        ? new T.BufferAttribute(
            new Uint16Array([0, 0, 65535, 0, 0, 65535, 65535, 65535]),
            2,
            true,
          )
        : new T.BufferAttribute(
            new Float32Array([0, 0, 2, 0, 0, 2, 2, 2]),
            2,
            false,
          ),
    );
    g.setAttribute(
      "color",
      new T.BufferAttribute(
        new Uint8Array([
          255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
          255, 255,
        ]),
        4,
        true,
      ),
    );
    g.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2, 1, 3, 2]), 1));
    const mesh = new T.Mesh(g, old);
    mesh.name = name;
    mesh.position.set(x, 0, 0);
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    return {
      mesh,
      old,
      next,
      bounds: new T.Box3().setFromObject(mesh),
      plants: false,
      inside: false,
    };
  }

  const candidates = [
    makeSector("main_1", 0, true),
    makeSector("main_2", 5, true),
    makeSector("main_3", 10, false),
  ];
  const { groups, unbatched } = batchSectors(root, candidates);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].batch.material, next);
  assert.ok(groups[0].batch.layers.isEnabled(shadowLayer));
  assert.ok(groups[0].batch.layers.isEnabled(cameraDepthLayer));
  assert.equal(groups[0].sectors.length, 2);
  assert.equal(unbatched.length, 1);
  assert.equal(unbatched[0].mesh.name, "main_3");

  attachBatchLods(groups, new Map([["main_1", new Uint16Array([0, 1, 2])]]));
  const [s1, s2] = groups[0].sectors;
  assert.notEqual(s1.lowGeoId, null);
  assert.equal(s2.lowGeoId, null);

  groups[0].batch.setGeometryIdAt(s1.instanceId, s1.lowGeoId);
  assert.equal(groups[0].batch.getGeometryIdAt(s1.instanceId), s1.lowGeoId);

  s1.visible = false;
  s2.visible = false;
  groups[0].anyVisible = false;
  groups[0].batch.visible = false;
  groups[0].batch.setVisibleAt(s1.instanceId, false);
  groups[0].batch.setVisibleAt(s2.instanceId, false);

  setBatchOffscreenCasters(groups, true, true);
  assert.equal(groups[0].batch.visible, true);
  assert.equal(groups[0].batch.getVisibleAt(s1.instanceId), true);

  setBatchOffscreenCasters(groups, false, true);
  assert.equal(groups[0].batch.visible, false);
  assert.equal(groups[0].batch.getVisibleAt(s1.instanceId), false);

  groups[0].batch.dispose();
  unbatched[0].mesh.geometry.dispose();
  old.dispose();
  next.dispose();
});

test("only opaque depth-writing scene materials cast solid depth", () => {
  const material = new T.ShaderMaterial({
    uniforms: { kind: { value: 0 }, cutout: { value: 0 } },
  });
  assert.ok(isShadowCaster(material));
  for (const kind of [1, 2, 3, 4, 5]) {
    material.uniforms.kind.value = kind;
    assert.equal(isShadowCaster(material), false);
  }
  material.uniforms.kind.value = 0;
  material.uniforms.cutout.value = 0.35;
  assert.equal(isShadowCaster(material), false);
  material.uniforms.cutout.value = 0;
  material.transparent = true;
  assert.equal(isShadowCaster(material), false);
  material.transparent = false;
  material.depthWrite = false;
  assert.equal(isShadowCaster(material), false);
  material.dispose();
});

test("GPU-instanced flower buffer unpacks and builds spatial InstancedMesh chunks", () => {
  const data = unpack("flowers-instances.bin");
  const parsed = parseFlowerInstances(data);
  assert.ok(parsed.length > 3500 && parsed.length < 7000);
  assert.throws(() => parseFlowerInstances(data.slice(0, -1)), /Truncated/);

  const root = new T.Group();
  const mat = new T.ShaderMaterial({ name: "Flowers", uniforms: {} });
  for (let i = 0; i < 4; i++) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.BufferAttribute(
        new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.2, 0]),
        3,
      ),
    );
    g.setIndex([0, 1, 2]);
    const mesh = new T.Mesh(g, mat);
    mesh.name = `flower_prefab_${i}`;
    root.add(mesh);
  }
  const chunks = expandFlowerInstances(root, data, (old) => old.clone());
  assert.ok(chunks.length > 0 && chunks.length <= 60);
  const totalInstances = chunks.reduce((sum, c) => sum + c.maxCount, 0);
  assert.equal(totalInstances, parsed.length);
  for (const c of chunks) {
    assert.ok(c.mesh.geometry.getAttribute("instanceBake"));
    assert.ok(c.mesh.geometry.getAttribute("instanceSlope"));
    c.mesh.dispose();
    c.mesh.geometry.dispose();
  }
  chunks[0].old.dispose();
  chunks[0].next.dispose();
  mat.dispose();
});

test("GPU-instanced foliage buffer unpacks multi-material 3D prefabs", () => {
  const data = unpack("foliage-instances.bin");
  const parsed = parseFlowerInstances(data);
  assert.ok(parsed.length > 10000);
  const root = new T.Group();
  const mats = ["Bushes", "Plant1"].map(
    (name) => new T.ShaderMaterial({ name, uniforms: {} }),
  );
  for (let i = 0; i < 4; i++) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.BufferAttribute(
        new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 0.2, 0]),
        3,
      ),
    );
    g.setIndex([0, 1, 2]);
    const mesh = new T.Mesh(g, mats[Math.floor(i / 2)]);
    mesh.name = `inst_prefab_${i}`;
    root.add(mesh);
  }
  const chunks = expandFlowerInstances(root, data, (old) => old.clone());
  assert.ok(chunks.length > 0);
  assert.equal(
    chunks.reduce((sum, c) => sum + c.maxCount, 0),
    parsed.length,
  );
  const uniqueNames = new Set(chunks.map((c) => c.old.name));
  assert.deepEqual([...uniqueNames].sort(), ["Bushes", "Plant1"]);
  const disposed = new Set();
  for (const c of chunks) {
    c.mesh.dispose();
    c.mesh.geometry.dispose();
    disposed.add(c.old);
    disposed.add(c.next);
  }
  for (const m of [...disposed, ...mats]) m.dispose();
});

test("workshop window moonlight shader projects the six real Workshop windows", () => {
  assert.match(workshopMoonShader, /float workshopMoon\(vec3 p\)/);
  assert.match(workshopMoonShader, /workshopArch\(/);
  assert.doesNotMatch(workshopMoonShader, /w1|w3/);
  const interior = readFileSync(
    new URL(
      "../../public/prototypes/hunters-dream/workshop-interior.glb",
      import.meta.url,
    ),
  );
  assert.ok(interior.byteLength > 1024 * 1024);
  assert.equal(new TextDecoder().decode(interior.subarray(0, 4)), "glTF");
});

test("cachedFetch stores responses in a versioned Cache API bucket and purges stale versions", async () => {
  const prevFetch = globalThis.fetch;
  const prevCaches = globalThis.caches;
  try {
    let networkCalls = 0;
    globalThis.fetch = async (url) => {
      networkCalls++;
      return new Response(`body:${url}:${networkCalls}`, { status: 200 });
    };
    const deleted = [];
    const store = new Map();
    globalThis.caches = {
      async keys() {
        return ["hunters-dream-assets-v1", CACHE_NAME, "unrelated-cache"];
      },
      async delete(name) {
        deleted.push(name);
        return true;
      },
      async open() {
        return {
          async match(url) {
            return store.get(url)?.clone();
          },
          async put(url, res) {
            store.set(url, res);
          },
        };
      },
    };
    const r1 = await cachedFetch("/prototypes/hunters-dream/ground.bin");
    assert.equal(
      await r1.text(),
      `body:/prototypes/hunters-dream/ground.bin?v=${ASSET_VERSION}:1`,
    );
    assert.deepEqual(deleted, ["hunters-dream-assets-v1"]);
    const r2 = await cachedFetch("/prototypes/hunters-dream/ground.bin");
    assert.equal(
      await r2.text(),
      `body:/prototypes/hunters-dream/ground.bin?v=${ASSET_VERSION}:1`,
    );
    assert.equal(networkCalls, 1);

    // Falls back gracefully when Cache API is unavailable.
    globalThis.caches = undefined;
    const r3 = await cachedFetch("/prototypes/hunters-dream/ground.bin");
    assert.equal(
      await r3.text(),
      `body:/prototypes/hunters-dream/ground.bin?v=${ASSET_VERSION}:2`,
    );
    assert.equal(networkCalls, 2);
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.caches = prevCaches;
  }
});

test("batchSectors splits large material buckets into Uint16-safe chunks", () => {
  const root = new T.Group();
  const old = new T.ShaderMaterial();
  old.name = "LargeBucket";
  const next = new T.ShaderMaterial();
  next.name = "LargeBucket";
  const makeCandidate = (name, vertCount) => {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(vertCount * 3), 3),
    );
    g.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
    const mesh = new T.Mesh(g, old);
    mesh.name = name;
    root.add(mesh);
    return {
      mesh,
      old,
      next,
      bounds: new T.Box3(new T.Vector3(), new T.Vector3(1, 1, 1)),
      plants: false,
      inside: false,
    };
  };
  const { groups, unbatched } = batchSectors(root, [
    makeCandidate("main_1", 25000),
    makeCandidate("main_2", 25000),
    makeCandidate("main_3", 25000),
    makeCandidate("main_4", 25000),
  ]);
  assert.equal(unbatched.length, 0);
  assert.equal(groups.length, 2);
  for (const group of groups) {
    assert.ok(group.batch.geometry.attributes.position.count <= 60000);
    assert.ok(group.batch.geometry.index.array instanceof Uint16Array);
  }
});

test("plant sway weights anchor roots at zero and flex smoothly toward tips", () => {
  const flower = new T.BufferGeometry();
  flower.setAttribute(
    "position",
    new T.BufferAttribute(
      new Float32Array([
        0,
        -0.1,
        0, // root in soil
        0,
        0.4,
        0, // mid-stem
        0,
        0.9,
        0, // stem top
        0,
        0.9,
        0, // coincident petal base
      ]),
      3,
    ),
  );
  attachPrefabSwayWeights(flower);
  const fw = flower.getAttribute("swayWeight");
  assert.equal(fw.getX(0), 0);
  assert.ok(fw.getX(1) > 0 && fw.getX(1) < fw.getX(2));
  assert.equal(fw.getX(2), fw.getX(3));
  assert.ok(fw.getX(2) > 0.95);

  // Two components: one upright weed and one hanging vine (darker AO at top).
  const foliage = new T.BufferGeometry();
  foliage.setAttribute(
    "position",
    new T.BufferAttribute(
      new Float32Array([
        0,
        0,
        0,
        0,
        0.4,
        0,
        0,
        0.8,
        0, // upright plant
        2,
        0,
        0,
        2,
        0.5,
        0,
        2,
        1.0,
        0, // hanging vine
      ]),
      3,
    ),
  );
  foliage.setAttribute(
    "color",
    new T.BufferAttribute(
      new Float32Array([
        0.4,
        1,
        0,
        1,
        0.7,
        1,
        0,
        1,
        0.95,
        1,
        0,
        1, // upright: dark base, bright top
        0.95,
        1,
        0,
        1,
        0.8,
        1,
        0,
        1,
        0.35,
        1,
        0,
        1, // hanging: bright tip, dark top anchor
      ]),
      4,
    ),
  );
  foliage.setIndex(
    new T.BufferAttribute(new Uint16Array([0, 1, 2, 3, 4, 5]), 1),
  );
  attachMeshSwayWeights(foliage, 1, "Plant2");
  const mw = foliage.getAttribute("swayWeight");
  assert.equal(mw.getX(0), 0);
  assert.ok(mw.getX(2) > 0.4 && mw.getX(2) <= 0.551);
  assert.equal(mw.getX(5), 0);
  assert.ok(mw.getX(3) > 0.4 && mw.getX(3) <= 0.551);

  // Bushes anchor each leaf card at its branch-side vertex near the core.
  const bush = new T.BufferGeometry();
  bush.setAttribute(
    "position",
    new T.BufferAttribute(
      new Float32Array([
        0.05, 0.2, 0, 0.25, 0.35, 0, 0.55, 0.5, 0, -0.05, 0.2, 0, -0.25, 0.35,
        0, -0.55, 0.5, 0,
      ]),
      3,
    ),
  );
  bush.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2, 3, 4, 5]), 1));
  attachPrefabSwayWeights(bush, "Bushes");
  const bw = bush.getAttribute("swayWeight");
  assert.equal(bw.getX(0), 0);
  assert.equal(bw.getX(3), 0);
  assert.ok(bw.getX(2) > 0 && bw.getX(2) <= 0.361);

  // Tree Leaves stay subtle so leaf clusters never drift off twigs.
  const leaves = new T.BufferGeometry();
  leaves.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array([0, 0, 0, 0, 0.1, 0, 0, 0.2, 0]), 3),
  );
  leaves.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  attachMeshSwayWeights(leaves, 1, "Tree Leaves");
  const lw = leaves.getAttribute("swayWeight");
  assert.equal(lw.getX(0), 0);
  assert.ok(lw.getX(2) > 0 && lw.getX(2) <= 0.241);
});

test("buildGroundMistMap encodes terrain elevation, island mask, and hollows from ground.bin", () => {
  const heights = new Uint16Array(unpack("ground.bin"));
  const tex = buildGroundMistMap(heights);
  const data = tex.image.data;
  assert.equal(tex.image.width, 256);
  assert.equal(tex.image.height, 256);
  const sample = (x, z) => {
    const ix = Math.floor(((x + 38) / 102.4) * 256);
    const iz = Math.floor(((z + 60) / 102.4) * 256);
    const o = (iz * 256 + ix) * 4;
    return {
      elev: 24 + (data[o] / 255) * 28,
      island: data[o + 1] / 255,
      hollow: data[o + 2] / 255,
    };
  };
  const bath = sample(-11, -7);
  assert.ok(bath.elev > 36 && bath.elev < 40);
  assert.ok(bath.island > 0.9);
  assert.ok(bath.hollow > 0.35);
  const abyss = sample(-37, -58);
  assert.ok(abyss.island < 0.05);
  tex.dispose();
});

test("projectMoon exports isotropic screen-space circular projection with barrel pre-compensation", () => {
  assert.match(projectMoon, /vec4 projectMoon\(/);
  assert.match(projectMoon, /vec2 moonBarrel\(/);
  assert.equal(moon.center.length, 3);
  assert.ok(moon.worldRadius > 80 && moon.worldRadius < 85);
});
