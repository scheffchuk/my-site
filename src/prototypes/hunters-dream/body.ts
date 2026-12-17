import * as T from "three";
import type { Walker } from "./walking";
import { closeTextureImage, type Lighting } from "./surfaces";
import { glove, leg, sleeve, tailoring } from "./outfit";
import { outfitMaterial } from "./outfit-material";

const up = new T.Vector3(0, 1, 0);
export function walkingBody(
  boot: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>,
  light: Lighting,
) {
  const root = new T.Group();
  const torso = new T.Group();
  root.add(torso);
  const maps = [
    boot.material.map,
    boot.material.normalMap,
    boot.material.roughnessMap,
  ].filter((map): map is T.Texture => map !== null);
  const leather = outfitMaterial(light, "BOOT", boot.material);
  const trousers = outfitMaterial(light, "THIGH");
  const gaiters = outfitMaterial(light, "SHIN");
  const lower = leg(false),
    upper = leg(true);
  const pattern = { ...tailoring(), glove: glove(), sleeve: sleeve() };
  const gloves = outfitMaterial(light, "GLOVE");
  torso.add(
    new T.Mesh(pattern.vest, outfitMaterial(light, "VEST")),
    new T.Mesh(pattern.belts, outfitMaterial(light, "BELTS")),
    new T.Mesh(pattern.buckles, outfitMaterial(light, "BUCKLES")),
  );
  const shoe = boot.geometry;
  // Fit the source mesh around the ankle with its toe toward local -Z.
  shoe.translate(0, 0.9, 0.46);
  shoe.scale(0.128, 0.133, 0.158);
  shoe.rotateY(Math.PI);
  function makeLeg(side: -1 | 1) {
    const foot = new T.Mesh(shoe, leather);
    foot.scale.x = side;
    const shin = new T.Mesh(lower, gaiters);
    const thigh = new T.Mesh(upper, trousers);
    const coat = new T.Mesh(pattern.coat, outfitMaterial(light, "COAT"));
    coat.scale.x = side;
    const arm = new T.Mesh(pattern.sleeve, gloves);
    const cuff = new T.Mesh(pattern.glove, gloves);
    arm.position.set(side * 0.247, 0.049, 0.012);
    arm.scale.x = side;
    cuff.position.set(0, -0.312, 0);
    arm.add(cuff);
    torso.add(arm, coat);
    root.add(foot, shin, thigh);
    return { foot, shin, thigh, coat, arm, cuff };
  }
  const legs = [makeLeg(-1), makeLeg(1)];
  // Layer 2 only renders through the walking camera, never into a shadow
  // map, reflection probe or the separate benchmark camera path.
  root.traverse((node) => node.layers.set(2));
  const hip = new T.Vector3(),
    ankle = new T.Vector3(),
    knee = new T.Vector3();
  const axis = new T.Vector3(),
    pole = new T.Vector3();
  const orientation = new T.Quaternion();
  function segment(mesh: T.Mesh, start: T.Vector3, end: T.Vector3) {
    mesh.position.copy(start);
    mesh.scale.y = axis.subVectors(end, start).length();
    mesh.quaternion
      .setFromUnitVectors(up, axis.normalize())
      .multiply(orientation);
  }
  function pose(walker: Walker, camera: T.PerspectiveCamera) {
    root.visible =
      camera.rotation.x - T.MathUtils.degToRad(camera.fov * 0.5) < -0.74;
    if (!root.visible) return;
    const yaw = camera.rotation.y;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    orientation.setFromAxisAngle(up, yaw);
    torso.quaternion.copy(orientation);
    torso.position.copy(camera.position);
    torso.position.x += sin * 0.263;
    torso.position.y -= 0.36;
    torso.position.z += cos * 0.263;
    const swing = walker.swing;
    const running = walker.running;
    torso.rotateY(swing * 0.033);
    torso.rotateX(0.012 + running * 0.058 + 0.018 * swing * swing);
    torso.rotateZ(swing * 0.024);
    for (let i = 0; i < legs.length; i++) {
      const { foot, shin, thigh, coat, arm, cuff } = legs[i];
      const sole = walker.soles[i];
      const side = sole.side;
      // A forward boot carries the opposite shoulder forward. Bending more
      // at the elbow shortens the lever arm during a run.
      const phase = -side * swing;
      arm.rotation.set(
        -0.029 + phase * (0.328 + 0.094 * running),
        -0.03 * side,
        side * 0.195,
        "YXZ",
      );
      cuff.rotation.set(
        0.417 + phase * 0.114 + running * 0.395,
        0.314 + phase * 0.095,
        -0.114 - 0.115 * running,
      );
      foot.position.copy(sole.position);
      foot.rotation.set(sole.pitch, sole.yaw, 0, "YXZ");
      ankle
        .set(0, 0.095, 0)
        .applyQuaternion(foot.quaternion)
        .add(foot.position);
      hip.set(
        walker.feet.x + 0.263 * sin + 0.097 * side * cos,
        torso.position.y - 0.5,
        walker.feet.z + 0.263 * cos - 0.097 * side * sin,
      );

      // Solve the knee on the intersection of two 46 cm spheres. Project the
      // bend direction onto the plane normal to the hip-to-ankle line.
      const reach = axis.subVectors(ankle, hip).length();
      axis.normalize();
      pole.set(-sin + 0.19 * side * cos, 0, -cos - 0.19 * side * sin);
      pole.addScaledVector(axis, -pole.dot(axis)).normalize();
      knee
        .lerpVectors(hip, ankle, 0.5)
        .addScaledVector(
          pole,
          Math.sqrt(Math.max(0.001, 0.46 ** 2 - reach ** 2 / 4)),
        );
      segment(shin, ankle, knee);
      segment(thigh, knee, hip);
      const forward = (hip.z - knee.z) * cos + (hip.x - knee.x) * sin;
      coat.material.uniforms.kick.value = (forward - 0.08) * 0.82;
    }
  }
  function dispose() {
    root.removeFromParent();
    const materials = new Set<T.Material>();
    root.traverse((node) => {
      if (node instanceof T.Mesh) materials.add(node.material);
    });
    for (const material of materials) material.dispose();
    for (const geometry of [shoe, lower, upper, ...Object.values(pattern)])
      geometry.dispose();
    for (const texture of maps) {
      texture.dispose();
      closeTextureImage(texture.image);
    }
    boot.material.dispose();
  }
  return { root, pose, maps, dispose };
}
