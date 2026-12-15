import * as T from "three";

// The dimensions and encoding match scripts/hunters-dream/radiance.py.
// Cell centres lie half a voxel inside the bounds, as in normalized texture UVs.
export const fieldShader = /* glsl */ `
 uniform highp sampler3D radiance;
 vec4 lightAt(vec3 p) {
   vec3 uvw=(p-vec3(-32.,26.,-40.))/vec3(96.,32.,80.);
   vec4 cell=texture(radiance,uvw);
   vec3 edge=abs(uvw-.5);
   float fade=1.-smoothstep(.46,.50,max(max(edge.x,edge.y),edge.z));
   return vec4(mix(1.,cell.r,fade), (cell.gba*255.-128.)*(fade/127.));
 }
`;

// Analytical projection through the Workshop's six actual clerestory and
// fanlight windows (single back arched window above the statue, two right-wall
// and two left-wall clerestory windows, and the front entrance fanlight transom),
// casting arched floor/wall moonlight pools with mullion shadows and slanting
// volumetric moonbeams matching the real window openings.
export const workshopMoonShader = /* glsl */ `
 const vec3 roomMin=vec3(-3.5,43.,-29.3);
 const vec3 roomMax=vec3(5.7,50.5,-8.8);
 float workshopArch(vec2 q, float hw, float hh, float softness) {
   vec2 pane=q/vec2(hw,hh);
   float edge=max(abs(pane.x),abs(pane.y));
   if (edge >= 1.+softness) return 0.;
   float shape = pane.y > 0. ? length(pane) : edge;
   float open = 1. - smoothstep(1. - softness, 1. + softness, shape);
   float mullion = smoothstep(.04, .105, abs(pane.x)) *
                   smoothstep(.038, .10, abs(pane.y + .12));
   return open * mix(.36, 1., mullion);
 }
 float workshopMoon(vec3 p) {
   if (any(lessThan(p,roomMin)) || any(greaterThan(p,roomMax)))
     return 0.;
   float roomMask = smoothstep(-3.45, -2.55, p.x) * (1. - smoothstep(4.95, 5.65, p.x));
   float beam = 0.;
   // 1. Single central back arched window above the statue (x=0.82, y=47.70, z=-29.11)
   {
     vec3 l = normalize(vec3(-.08, .48, -1.));
     float t = (-29.11 - p.z) / l.z;
     if (t > .15 && t < 17.5) {
       vec2 hit = p.xy + l.xy * t;
       float soft = .07 + .018 * t;
       float wb = workshopArch(hit - vec2(.82, 47.70), .56, .96, soft);
       float falloff = smoothstep(.15, 1.1, t) * (1. - smoothstep(11.5, 17.5, t));
       beam = max(beam, wb * falloff * roomMask);
     }
   }
   // 2. Right-wall clerestory windows (above workbench z=-23.06 & right of fireplace z=-13.98)
   {
     vec3 lr = normalize(vec3(.84, .54, -.12));
     float t1 = (5.17 - p.x) / lr.x;
     if (t1 > .08 && t1 < 9.) {
       vec2 hit = p.zy + lr.zy * t1;
       float soft = .08 + .024 * t1;
       float wr1 = workshopArch(hit - vec2(-23.06, 47.82), .54, .94, soft);
       float falloff = smoothstep(.08, .75, t1) * (1. - smoothstep(4.8, 9.0, t1));
       beam = max(beam, wr1 * falloff * .82);
     }
     float t2 = (5.58 - p.x) / lr.x;
     if (t2 > .08 && t2 < 9.) {
       vec2 hit = p.zy + lr.zy * t2;
       float soft = .08 + .024 * t2;
       float wr2 = workshopArch(hit - vec2(-13.98, 47.86), .54, .94, soft);
       float falloff = smoothstep(.08, .75, t2) * (1. - smoothstep(4.8, 9.0, t2));
       beam = max(beam, wr2 * falloff * .82);
     }
   }
   // 3. Left-wall clerestory windows (back z=-22.93 & front z=-13.85)
   {
     vec3 ll = normalize(vec3(-.84, .54, -.12));
     float t1 = (-3.04 - p.x) / ll.x;
     if (t1 > .08 && t1 < 9.) {
       vec2 hit = p.zy + ll.zy * t1;
       float soft = .08 + .024 * t1;
       float wl1 = workshopArch(hit - vec2(-22.93, 48.05), .82, .60, soft);
       float falloff = smoothstep(.08, .75, t1) * (1. - smoothstep(4.8, 9.0, t1));
       beam = max(beam, wl1 * falloff * .82);
     }
     float t2 = (-2.49 - p.x) / ll.x;
     if (t2 > .08 && t2 < 9.) {
       vec2 hit = p.zy + ll.zy * t2;
       float soft = .08 + .024 * t2;
       float wl2 = workshopArch(hit - vec2(-13.85, 47.50), .62, .52, soft);
       float falloff = smoothstep(.08, .75, t2) * (1. - smoothstep(4.8, 9.0, t2));
       beam = max(beam, wl2 * falloff * .82);
     }
   }
   // 4. Front semicircular fanlight transom above main doorway (z = -9.08)
   {
     vec3 lf = normalize(vec3(0., .58, .81));
     float tf = (-9.08 - p.z) / lf.z;
     if (tf > .08 && tf < 9.2) {
       vec2 hit = p.xy + lf.xy * tf;
       float soft = .09 + .022 * tf;
       float wf = workshopArch(hit - vec2(1.70, 48.10), .86, .62, soft);
       float falloff = smoothstep(.08, .75, tf) * (1. - smoothstep(5.0, 9.2, tf));
       beam = max(beam, wf * falloff * .78 * roomMask);
     }
   }
   return beam;
 }
`;

export function loadRadiance(field: ArrayBuffer, grain: ArrayBuffer) {
  if (
    field.byteLength !== 240 * 80 * 200 * 4 ||
    grain.byteLength !== 512 * 512 * 4
  )
    throw Error("Unexpected lighting data dimensions");
  const radiance = new T.Data3DTexture(new Uint8Array(field), 240, 80, 200);
  radiance.minFilter = radiance.magFilter = T.LinearFilter;
  radiance.needsUpdate = true;
  const relief = new T.DataTexture(new Uint8Array(grain), 512, 512);
  relief.wrapS = relief.wrapT = T.RepeatWrapping;
  relief.generateMipmaps = true;
  relief.minFilter = T.LinearMipmapLinearFilter;
  relief.magFilter = T.LinearFilter;
  relief.needsUpdate = true;
  return { radiance, relief };
}

// Downsample the 1024x1024 ground.bin heightfield into a 256x256 RGBA8 lookup
// texture for reduced-resolution volumetric ground mist:
//   R = normalized terrain elevation in [24m, 52m]
//   G = island coverage mask (1 over the Dream, 0 in outer abyss)
//   B = local hollowness (peaks in sunken garden beds, Messenger Bath, stair bases)
export function buildGroundMistMap(heights: Uint16Array) {
  const N = 256;
  const h = new Float32Array(N * N);
  const mask = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = 0; dy < 4; dy++) {
        const row = (y * 4 + dy) * 1024 + x * 4;
        for (let dx = 0; dx < 4; dx++) {
          const v = heights[row + dx];
          if (v > 0) {
            sum += v / 1000;
            cnt++;
          }
        }
      }
      if (cnt > 0) {
        h[y * N + x] = sum / cnt;
        mask[y * N + x] = 1;
      }
    }
  }

  // Fill small obstacle footprints (gravestones, curbs, boulders) from adjacent terrain.
  const tmpH = new Float32Array(N * N);
  const tmpM = new Float32Array(N * N);
  for (let pass = 0; pass < 3; pass++) {
    tmpH.set(h);
    tmpM.set(mask);
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const idx = y * N + x;
        if (mask[idx] > 0) continue;
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ni = (y + dy) * N + (x + dx);
            if (mask[ni] > 0) {
              sum += h[ni];
              cnt++;
            }
          }
        }
        if (cnt >= 3) {
          tmpH[idx] = sum / cnt;
          tmpM[idx] = 0.85;
        }
      }
    }
    h.set(tmpH);
    mask.set(tmpM);
  }

  // Smooth mask gently at island perimeter for a soft transition into the void sea.
  const smoothMask = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= N) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= N) continue;
          sum += mask[yy * N + xx];
          cnt++;
        }
      }
      smoothMask[y * N + x] = sum / Math.max(1, cnt);
    }
  }

  // Separable wide blur (~4.4 m radius) to detect terrain hollows where mist pools.
  const wideX = new Float32Array(N * N);
  const wideY = new Float32Array(N * N);
  const R = 11;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= N) continue;
        const v = h[y * N + xx];
        if (v > 0) {
          sum += v;
          cnt++;
        }
      }
      wideX[y * N + x] = cnt > 0 ? sum / cnt : 0;
    }
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -R; dy <= R; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= N) continue;
        const v = wideX[yy * N + x];
        if (v > 0) {
          sum += v;
          cnt++;
        }
      }
      wideY[y * N + x] = cnt > 0 ? sum / cnt : h[y * N + x];
    }
  }

  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const elev = h[i] > 0 ? h[i] : wideY[i];
    const normH = Math.max(0, Math.min(1, (elev - 24) / 28));
    const m = Math.max(0, Math.min(1, smoothMask[i]));
    const hollow =
      h[i] > 0 ? Math.max(0, Math.min(1, (wideY[i] - h[i] + 0.12) / 1.15)) : 0;
    data[i * 4] = Math.round(normH * 255);
    data[i * 4 + 1] = Math.round(m * 255);
    data[i * 4 + 2] = Math.round(hollow * 255);
    data[i * 4 + 3] = 255;
  }

  const tex = new T.DataTexture(data, N, N);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

type Finish = {
  names: string[];
  width: number;
  height: number;
  center: number;
  depth: number;
  byteLength?: number;
  format?: "webp";
};

function parseFinishHeader(buffer: ArrayBuffer) {
  if (buffer.byteLength < 4) throw Error("Malformed material masks");
  const end = 4 + new DataView(buffer).getUint32(0, true);
  if (end > buffer.byteLength) throw Error("Malformed material masks");
  const index: Finish[] = JSON.parse(
    new TextDecoder().decode(buffer.slice(4, end)),
  );
  const expected = index.reduce(
    (n, m) => n + (m.byteLength ?? m.width * m.height * (m.depth ? 2 : 1)),
    end,
  );
  if (expected !== buffer.byteLength) throw Error("Malformed material masks");
  return { end, index };
}

function configureFinishTexture(
  map: T.Texture,
  names: string[],
  center: number,
  depth: number,
) {
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.colorSpace = T.NoColorSpace;
  map.flipY = false;
  map.userData.hasHeight = depth > 0;
  map.userData.finishMeta = { names, center: center / 255, depth };
  map.needsUpdate = true;
  return map;
}

// Several materials share the same source, so allocate one texture per plane.
// Supports both raw uncompressed v1 buffers (sync) and WebP-packed v2 buffers (async).
export function bindFinishes(
  buffer: ArrayBuffer,
  materials: Iterable<T.ShaderMaterial>,
) {
  const { end, index } = parseFinishHeader(buffer);
  const maps = new Map<
    string,
    { map: T.DataTexture; center: number; depth: number }
  >();
  const textures: T.DataTexture[] = [];
  let start = end;
  for (const { names, width, height, center, depth, format } of index) {
    if (format === "webp")
      throw Error("WebP finish pack requires bindFinishesAsync");
    const count = width * height * (depth ? 2 : 1);
    const map = new T.DataTexture(
      new Uint8Array(buffer, start, count),
      width,
      height,
      depth ? T.RGFormat : T.RedFormat,
    );
    start += count;
    configureFinishTexture(map, names, center, depth);
    textures.push(map);
    for (const name of names)
      maps.set(name, { map, center: center / 255, depth });
  }
  for (const material of materials) {
    const mask = maps.get(material.name);
    if (!mask) continue;
    material.uniforms.finishMap.value = mask.map;
    material.uniforms.finishMean.value = mask.center;
    material.uniforms.heightScale.value = mask.depth;
  }
  return textures;
}

export async function bindFinishesAsync(
  buffer: ArrayBuffer,
  materials: Iterable<T.ShaderMaterial>,
): Promise<T.Texture[]> {
  const { end, index } = parseFinishHeader(buffer);
  if (!index.some((m) => m.format === "webp")) {
    return bindFinishes(buffer, materials);
  }
  const slices: Array<{ entry: Finish; bytes: Uint8Array }> = [];
  let start = end;
  for (const entry of index) {
    const count =
      entry.byteLength ?? entry.width * entry.height * (entry.depth ? 2 : 1);
    slices.push({ entry, bytes: new Uint8Array(buffer, start, count) });
    start += count;
  }
  const textures = await Promise.all(
    slices.map(async ({ entry, bytes }) => {
      const bitmap = await createImageBitmap(
        new Blob([bytes.slice()], { type: "image/webp" }),
        { imageOrientation: "none" },
      );
      return configureFinishTexture(
        new T.Texture(bitmap),
        entry.names,
        entry.center,
        entry.depth,
      );
    }),
  );
  const maps = new Map<
    string,
    { map: T.Texture; center: number; depth: number }
  >();
  for (let i = 0; i < slices.length; i++) {
    const { names, center, depth } = slices[i].entry;
    const map = textures[i];
    for (const name of names)
      maps.set(name, { map, center: center / 255, depth });
  }
  for (const material of materials) {
    const mask = maps.get(material.name);
    if (!mask) continue;
    material.uniforms.finishMap.value = mask.map;
    material.uniforms.finishMean.value = mask.center;
    material.uniforms.heightScale.value = mask.depth;
  }
  return textures;
}

export function inspectFinishes(buffer: ArrayBuffer) {
  const { end, index } = parseFinishHeader(buffer);
  let start = end;
  const items = index.map((entry) => {
    const byteLength =
      entry.byteLength ?? entry.width * entry.height * (entry.depth ? 2 : 1);
    const bytes = new Uint8Array(buffer, start, byteLength);
    start += byteLength;
    return { ...entry, byteLength, bytes };
  });
  return items;
}
