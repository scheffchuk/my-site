import * as THREE from "three";
import { BOOK_COLORS } from "./book-artwork";
import type { BookTextureBundle } from "./book-textures";

const BOOK_DIMENSIONS = {
  width: 1.55,
  height: 2.5,
  thickness: 0.34,
  boardThickness: 0.042,
  spineBulge: 0.048,
} as const;

export interface SkillHunterBookRig {
  root: THREE.Group;
  bookGroup: THREE.Group;
  frontCoverPivot: THREE.Group;
  shadowMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  dispose: () => void;
}

/**
 * Builds a smooth half-elliptical curved spine strip on the +X side of the book
 * (authentic Japanese right-to-left binding), with upright non-mirrored UVs
 * (u=0 at front cover +Z, u=1 at back cover -Z) and closed top/bottom caps.
 */
function createCurvedSpineGeometries(
  width: number,
  height: number,
  thickness: number,
  bulge: number,
  radialSegments = 24,
): {
  outerGeometry: THREE.BufferGeometry;
  capsGeometry: THREE.BufferGeometry;
} {
  const halfW = width / 2;
  const halfH = height / 2;
  const halfT = thickness / 2;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= radialSegments; i++) {
    const s = i / radialSegments;
    const phi = s * Math.PI;
    const x = halfW + bulge * Math.sin(phi);
    const z = halfT * Math.cos(phi);

    // Analytic outward normal of ellipse (x = bulge * sin(phi), z = halfT * cos(phi))
    const nxRaw = halfT * Math.sin(phi);
    const nzRaw = bulge * Math.cos(phi);
    const len = Math.hypot(nxRaw, nzRaw) || 1;
    const nx = nxRaw / len;
    const nz = nzRaw / len;

    // Bottom vertex (v = 0)
    positions.push(x, -halfH, z);
    normals.push(nx, 0, nz);
    uvs.push(s, 0);

    // Top vertex (v = 1)
    positions.push(x, halfH, z);
    normals.push(nx, 0, nz);
    uvs.push(s, 1);
  }

  for (let i = 0; i < radialSegments; i++) {
    const a = i * 2;
    const c = a + 1;
    const b = a + 2;
    const d = a + 3;
    // CCW when viewed from +X (a=bottom-left, b=bottom-right, c=top-left, d=top-right)
    indices.push(a, b, d, a, d, c);
  }

  const outerGeometry = new THREE.BufferGeometry();
  outerGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  outerGeometry.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(normals, 3),
  );
  outerGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  outerGeometry.setIndex(indices);

  // Top & bottom closed caps of the curved spine
  const capPositions: number[] = [];
  const capNormals: number[] = [];
  const capIndices: number[] = [];

  // Top cap (+Y normal)
  const topCenterIdx = 0;
  capPositions.push(halfW - 0.015, halfH, 0);
  capNormals.push(0, 1, 0);
  for (let i = 0; i <= radialSegments; i++) {
    const phi = (i / radialSegments) * Math.PI;
    capPositions.push(
      halfW + bulge * Math.sin(phi),
      halfH,
      halfT * Math.cos(phi),
    );
    capNormals.push(0, 1, 0);
  }
  for (let i = 0; i < radialSegments; i++) {
    capIndices.push(topCenterIdx, topCenterIdx + 1 + i, topCenterIdx + 2 + i);
  }

  // Bottom cap (-Y normal)
  const botCenterIdx = capPositions.length / 3;
  capPositions.push(halfW - 0.015, -halfH, 0);
  capNormals.push(0, -1, 0);
  for (let i = 0; i <= radialSegments; i++) {
    const phi = (i / radialSegments) * Math.PI;
    capPositions.push(
      halfW + bulge * Math.sin(phi),
      -halfH,
      halfT * Math.cos(phi),
    );
    capNormals.push(0, -1, 0);
  }
  for (let i = 0; i < radialSegments; i++) {
    capIndices.push(botCenterIdx, botCenterIdx + 2 + i, botCenterIdx + 1 + i);
  }

  const capsGeometry = new THREE.BufferGeometry();
  capsGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(capPositions, 3),
  );
  capsGeometry.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(capNormals, 3),
  );
  capsGeometry.setIndex(capIndices);

  return { outerGeometry, capsGeometry };
}

/**
 * Procedural softbox studio environment so the matte cloth, satin printed ink,
 * and curved black spine pick up natural physical reflections with zero network requests.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#1d1a1f");

  const panelGeo = new THREE.PlaneGeometry(1, 1);
  const keyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.5, 2.38),
    side: THREE.DoubleSide,
  });
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.35, 1.48, 1.65),
    side: THREE.DoubleSide,
  });
  const rimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.82, 1.75),
    side: THREE.DoubleSide,
  });
  const bounceMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 0.5, 0.48),
    side: THREE.DoubleSide,
  });

  // Main upper-left warm softbox
  const keyPanel = new THREE.Mesh(panelGeo, keyMat);
  keyPanel.position.set(-5.5, 5.2, 5.5);
  keyPanel.scale.set(6.5, 5.0, 1);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  // Cool right fill panel (highlights the curved spine)
  const fillPanel = new THREE.Mesh(panelGeo, fillMat);
  fillPanel.position.set(6.5, 1.8, 3.8);
  fillPanel.scale.set(4.5, 6.0, 1);
  fillPanel.lookAt(0, 0, 0);
  envScene.add(fillPanel);

  // Back rim softbox (highlights back cross & spine bevel)
  const rimPanel = new THREE.Mesh(panelGeo, rimMat);
  rimPanel.position.set(2.5, 4.2, -6.5);
  rimPanel.scale.set(6.0, 4.5, 1);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  // Gentle floor bounce so lower cover and bottom edges never crush to pure black
  const bouncePanel = new THREE.Mesh(panelGeo, bounceMat);
  bouncePanel.position.set(0, -6, 1.5);
  bouncePanel.scale.set(10, 10, 1);
  bouncePanel.lookAt(0, 0, 0);
  envScene.add(bouncePanel);

  const renderTarget = pmrem.fromScene(envScene, 0.04);

  panelGeo.dispose();
  keyMat.dispose();
  fillMat.dispose();
  rimMat.dispose();
  bounceMat.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

export function createSkillHunterBookRig(
  textures: BookTextureBundle,
): SkillHunterBookRig {
  const { width, height, thickness, boardThickness, spineBulge } =
    BOOK_DIMENSIONS;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bookGroup = new THREE.Group();
  root.add(bookGroup);

  // Shared black cloth edge material
  const blackClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: BOOK_COLORS.bindingBlack,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  // Inner endpaper material
  const endpaperMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.endpaperMap,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  // Front cover outer PBR material
  const frontOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.frontMap,
      bumpMap: textures.frontBump,
      bumpScale: 0.0085,
      roughnessMap: textures.frontRoughness,
      roughness: 1.0,
      metalness: 0.03,
    }),
  );

  // Back cover outer PBR material
  const backOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.backMap,
      bumpMap: textures.backBump,
      bumpScale: 0.0085,
      roughnessMap: textures.backRoughness,
      roughness: 1.0,
      metalness: 0.03,
    }),
  );

  // Spine outer PBR material
  const spineOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.spineMap,
      bumpMap: textures.spineBump,
      bumpScale: 0.007,
      roughnessMap: textures.spineRoughness,
      roughness: 1.0,
      metalness: 0.04,
    }),
  );

  // 1. Articulated Front Cover Board (hinged on the right +X spine)
  const frontCoverPivot = new THREE.Group();
  frontCoverPivot.position.set(
    width / 2,
    0,
    thickness / 2 - boardThickness / 2,
  );
  bookGroup.add(frontCoverPivot);

  const boardGeo = trackGeo(
    new THREE.BoxGeometry(width, height, boardThickness),
  );
  const frontBoardMesh = new THREE.Mesh(boardGeo, [
    blackClothMat, // +X
    blackClothMat, // -X
    blackClothMat, // +Y
    blackClothMat, // -Y
    frontOuterMat, // +Z (front cover artwork)
    endpaperMat, // -Z (inside front cover)
  ]);
  frontBoardMesh.position.set(-width / 2, 0, 0);
  frontCoverPivot.add(frontBoardMesh);

  // 2. Fixed Back Cover Board
  const backBoardMesh = new THREE.Mesh(boardGeo, [
    blackClothMat, // +X
    blackClothMat, // -X
    blackClothMat, // +Y
    blackClothMat, // -Y
    endpaperMat, // +Z (inside back cover)
    backOuterMat, // -Z (back cover artwork)
  ]);
  backBoardMesh.position.set(0, 0, -thickness / 2 + boardThickness / 2);
  bookGroup.add(backBoardMesh);

  // 3. Curved Hardcover Spine (+X)
  const { outerGeometry: spineGeo, capsGeometry: spineCapsGeo } =
    createCurvedSpineGeometries(width, height, thickness, spineBulge, 24);
  trackGeo(spineGeo);
  trackGeo(spineCapsGeo);

  const spineMesh = new THREE.Mesh(spineGeo, spineOuterMat);
  bookGroup.add(spineMesh);

  const spineCapsMesh = new THREE.Mesh(spineCapsGeo, blackClothMat);
  bookGroup.add(spineCapsMesh);

  // 4. Recessed Cream Paper Page Block
  const pageW = width - 0.072;
  const pageH = height - 0.092;
  const pageT = thickness - boardThickness * 2 + 0.008;

  const pageForeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.pageEdgeForeMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const pageTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.pageEdgeTopMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const firstPageMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.firstPageMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const plainPaperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#eee6d7",
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  const pageBlockGeo = trackGeo(new THREE.BoxGeometry(pageW, pageH, pageT));
  const pageBlockMesh = new THREE.Mesh(pageBlockGeo, [
    plainPaperMat, // +X (hidden inside spine)
    pageForeMat, // -X (left fore-edge)
    pageTopMat, // +Y (top head edge)
    pageTopMat, // -Y (bottom tail edge)
    firstPageMat, // +Z (first flyleaf visible when cover cracks open)
    plainPaperMat, // -Z (last page)
  ]);
  // Tucked slightly toward +X spine so overhanging cover lip shows on fore-edge, head, and tail
  pageBlockMesh.position.set(0.026, 0, 0);
  bookGroup.add(pageBlockMesh);

  // 5. Woven Burgundy & Black Headband / Tailband at spine top & bottom
  const headbandGeo = trackGeo(
    new THREE.CylinderGeometry(
      0.022,
      0.022,
      pageT * 0.96,
      12,
      1,
      false,
      0,
      Math.PI,
    ),
  );
  // Orient cylinder along Z axis (thickness) with curved arch facing +X
  headbandGeo.rotateX(Math.PI / 2);

  const headbandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.headbandMap,
      roughness: 0.85,
      metalness: 0.0,
    }),
  );

  const headbandMesh = new THREE.Mesh(headbandGeo, headbandMat);
  headbandMesh.position.set(width / 2 - 0.015, pageH / 2 + 0.004, 0);
  bookGroup.add(headbandMesh);

  const tailbandMesh = new THREE.Mesh(headbandGeo, headbandMat);
  tailbandMesh.position.set(width / 2 - 0.015, -pageH / 2 - 0.004, 0);
  bookGroup.add(tailbandMesh);

  // 6. Soft grounded contact shadow plane underneath the book
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(2.35, 1.25));
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.shadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, -height / 2 - 0.24, 0);
  root.add(shadowMesh);

  return {
    root,
    bookGroup,
    frontCoverPivot,
    shadowMesh,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
