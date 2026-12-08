import * as THREE from "three";
import { getSkillHunterBitmaps } from "./book-bitmaps";

export interface BookTextureBundle {
  frontMap: THREE.CanvasTexture;
  frontBump: THREE.CanvasTexture;
  frontRoughness: THREE.CanvasTexture;
  spineMap: THREE.CanvasTexture;
  spineBump: THREE.CanvasTexture;
  spineRoughness: THREE.CanvasTexture;
  backMap: THREE.CanvasTexture;
  backBump: THREE.CanvasTexture;
  backRoughness: THREE.CanvasTexture;
  pageEdgeForeMap: THREE.CanvasTexture;
  pageEdgeTopMap: THREE.CanvasTexture;
  endpaperMap: THREE.CanvasTexture;
  firstPageMap: THREE.CanvasTexture;
  headbandMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function wrapCanvasTexture(
  canvas: HTMLCanvasElement,
  options: { srgb?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (options.srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (options.anisotropy) {
    tex.anisotropy = options.anisotropy;
  }
  tex.needsUpdate = true;
  return tex;
}

export async function createSkillHunterTextures(
  maxAnisotropy: number,
): Promise<BookTextureBundle> {
  const bitmaps = await getSkillHunterBitmaps();

  const frontMap = wrapCanvasTexture(bitmaps.front.albedo, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const frontBump = wrapCanvasTexture(bitmaps.front.bump, {
    anisotropy: maxAnisotropy,
  });
  const frontRoughness = wrapCanvasTexture(bitmaps.front.roughness, {
    anisotropy: maxAnisotropy,
  });

  const spineMap = wrapCanvasTexture(bitmaps.spine.albedo, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const spineBump = wrapCanvasTexture(bitmaps.spine.bump, {
    anisotropy: maxAnisotropy,
  });
  const spineRoughness = wrapCanvasTexture(bitmaps.spine.roughness, {
    anisotropy: maxAnisotropy,
  });

  const backMap = wrapCanvasTexture(bitmaps.back.albedo, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const backBump = wrapCanvasTexture(bitmaps.back.bump, {
    anisotropy: maxAnisotropy,
  });
  const backRoughness = wrapCanvasTexture(bitmaps.back.roughness, {
    anisotropy: maxAnisotropy,
  });

  const pageEdgeForeMap = wrapCanvasTexture(bitmaps.pageEdgeFore, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const pageEdgeTopMap = wrapCanvasTexture(bitmaps.pageEdgeTop, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const endpaperMap = wrapCanvasTexture(bitmaps.endpaper, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const firstPageMap = wrapCanvasTexture(bitmaps.firstPage, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const headbandMap = wrapCanvasTexture(bitmaps.headband, {
    srgb: true,
    anisotropy: maxAnisotropy,
  });
  const shadowMap = wrapCanvasTexture(bitmaps.shadow);

  const allTextures: THREE.Texture[] = [
    frontMap,
    frontBump,
    frontRoughness,
    spineMap,
    spineBump,
    spineRoughness,
    backMap,
    backBump,
    backRoughness,
    pageEdgeForeMap,
    pageEdgeTopMap,
    endpaperMap,
    firstPageMap,
    headbandMap,
    shadowMap,
  ];

  return {
    frontMap,
    frontBump,
    frontRoughness,
    spineMap,
    spineBump,
    spineRoughness,
    backMap,
    backBump,
    backRoughness,
    pageEdgeForeMap,
    pageEdgeTopMap,
    endpaperMap,
    firstPageMap,
    headbandMap,
    shadowMap,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
