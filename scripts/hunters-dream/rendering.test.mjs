import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import * as T from "three";
import {
  bindFinishes,
  loadRadiance,
} from "../../src/prototypes/hunters-dream/radiance.ts";
import { temporalResolve } from "../../src/prototypes/hunters-dream/temporal.ts";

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

test("the baked masks match the browser texture formats and parallax inputs", () => {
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
    brick = make("House Brick Wall"),
    metal = make("Metal Fence"),
    sky = make("Moon");
  const materials = [stone, brick, metal, sky];
  const data = unpack("finish.bin");
  const maps = bindFinishes(data, materials);
  assert.equal(maps.length, 106);
  assert.equal(maps.filter((map) => map.format === T.RGFormat).length, 10);
  for (const m of [stone, brick]) {
    assert.equal(m.uniforms.finishMap.value.format, T.RGFormat);
    assert.ok(m.uniforms.heightScale.value > 0);
    assert.equal(m.uniforms.finishMap.value.wrapT, T.RepeatWrapping);
  }
  assert.equal(metal.uniforms.finishMap.value.format, T.RedFormat);
  assert.equal(metal.uniforms.heightScale.value, 0);
  assert.equal(sky.uniforms.finishMap.value, null);
  assert.throws(() => bindFinishes(data.slice(0, -1), materials), /Malformed/);
  for (const m of [...maps, ...materials]) m.dispose();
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
    resolve.begin(lens);
    assert.notDeepEqual(lens.projectionMatrix.elements, original.elements);
    resolve.finish(lens, (material, target) => {
      blend = material.uniforms.blend.value;
      transform = material.uniforms.toPrevious.value.clone();
      assert.notEqual(target.texture, material.uniforms.history.value);
      assert.equal(target.width, source.width);
    });
    assert.deepEqual(lens.projectionMatrix.elements, original.elements);
    return { blend, transform };
  };
  assert.equal(sample().blend, 0);
  const stable = sample();
  assert.ok(stable.blend > 0);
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
  assert.equal(sample().blend, 0);
  sample();
  source.setSize(1440, 900);
  assert.equal(sample().blend, 0);
  resolve.dispose();
  source.dispose();
});
