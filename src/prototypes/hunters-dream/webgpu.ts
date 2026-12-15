// A separate, on-demand TSL pass for the fixed tour. It deliberately measures
// baked lighting and WebP previews without running the GL post-processing chain.
import {
  WebGPURenderer,
  MeshBasicNodeMaterial,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  type Scene,
  type PerspectiveCamera,
} from "three/webgpu";
import {
  vec3,
  vec2,
  uv,
  fwidth,
  smoothstep,
  attribute,
  texture,
  normalWorld,
  dot,
  max,
  mix,
  positionWorld,
  cameraPosition,
} from "three/tsl";

import { moon } from "./moon";

export async function makeProbe(host: HTMLCanvasElement) {
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter) throw Error("No WebGPU adapter");
  const canvas = document.createElement("canvas");
  const renderer = new WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
  });
  try {
    await renderer.init();
    if (!("isWebGPUBackend" in renderer.backend))
      throw Error("WebGPU fallback");
  } catch (e) {
    renderer.dispose();
    throw e;
  }
  renderer.setSize(1920, 1080, false);
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  host.after(canvas);
  const materials = new Map<ShaderMaterial, MeshBasicNodeMaterial>();
  const label =
    [adapter.info.vendor, adapter.info.architecture, adapter.info.description]
      .filter(Boolean)
      .join(" ") || "WebGPU";
  function translate(source: ShaderMaterial) {
    let m = materials.get(source);
    if (m) return m;
    m = new MeshBasicNodeMaterial();
    m.side = DoubleSide;
    m.transparent = source.transparent;
    m.depthWrite = source.depthWrite;
    const u = source.uniforms;
    m.alphaTest = u.cutout.value;
    const kind = u.kind.value;
    const sample = texture(u.albedo.value);
    if (kind === 2) {
      const center = vec2(moon.x, moon.y);
      const offset = uv().sub(center);
      const radius = offset.mul(vec2(moon.aspect, 1)).length().div(moon.radius);
      const aa = fwidth(radius).mul(0.8).max(0.00001);
      const scale = smoothstep(0.67, 1, radius).mul(moon.inset).oneMinus();
      sample.uvNode = center.add(offset.mul(scale));
      m.opacityNode = smoothstep(aa.oneMinus(), aa.add(1), radius).oneMinus();
    } else {
      m.opacityNode = sample.a;
    }
    const b = attribute("color", "vec4");
    const key = max(dot(normalWorld, vec3(-0.09, 0.46, -0.88)), 0);
    const ambient = vec3(0.11, 0.13, 0.17).add(b.w.mul(0.29));
    const color = ambient
      .add(vec3(0.68, 0.81, 1).mul(key).mul(b.y))
      .add(vec3(1.4, 0.58, 0.18).mul(b.z));
    const lit = sample.rgb.mul(color).mul(b.x).mul(b.x);
    const fog = positionWorld
      .sub(cameraPosition)
      .length()
      .mul(0.004)
      .clamp(0, 0.8);
    m.colorNode =
      kind >= 1 && kind <= 5
        ? sample.rgb.mul(kind === 2 ? 1.5 : 0.55)
        : mix(lit, vec3(0.07, 0.09, 0.115), fog);
    materials.set(source, m);
    return m;
  }
  function draw(scene: Scene, camera: PerspectiveCamera) {
    const swapped: Array<[Mesh, ShaderMaterial]> = [];
    scene.traverseVisible((obj) => {
      if (
        obj instanceof Mesh &&
        obj.material instanceof ShaderMaterial &&
        obj.material.uniforms.albedo
      ) {
        swapped.push([obj, obj.material]);
        obj.material = translate(obj.material);
      }
    });
    try {
      renderer.render(scene, camera);
    } finally {
      for (const [obj, m] of swapped) obj.material = m;
    }
    return {
      triangles: renderer.info.render.triangles,
      calls: renderer.info.render.drawCalls,
    };
  }
  return {
    label,
    draw,
    dispose() {
      canvas.remove();
      for (const m of materials.values()) m.dispose();
      renderer.dispose();
    },
  };
}
