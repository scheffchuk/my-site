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

type Finish = {
  names: string[];
  width: number;
  height: number;
  center: number;
  depth: number;
};

// Several materials share the same source, so allocate one texture per plane.
export function bindFinishes(
  buffer: ArrayBuffer,
  materials: Iterable<T.ShaderMaterial>,
) {
  const end = 4 + new DataView(buffer).getUint32(0, true);
  const index: Finish[] = JSON.parse(
    new TextDecoder().decode(buffer.slice(4, end)),
  );
  if (
    index.reduce((n, m) => n + m.width * m.height * (m.depth ? 2 : 1), end) !==
    buffer.byteLength
  )
    throw Error("Malformed material masks");
  const maps = new Map<
    string,
    { map: T.DataTexture; center: number; depth: number }
  >();
  const textures: T.DataTexture[] = [];
  let start = end;
  for (const { names, width, height, center, depth } of index) {
    const count = width * height * (depth ? 2 : 1);
    const map = new T.DataTexture(
      new Uint8Array(buffer, start, count),
      width,
      height,
      depth ? T.RGFormat : T.RedFormat,
    );
    start += count;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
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
