import * as THREE from "three";
import { loadNobodyAssets } from "./assets";
import { CAMERA_DEFAULTS, displayModeIndex } from "./data";
import { computeStudioSoftboxes } from "./ltc";
import {
  computeEyeTransform,
  eulerYxzMatrix,
  interpolateEyeCenter,
  normalize3,
} from "./math";
import {
  WEBGL_BACKDROP_FS,
  WEBGL_BACKDROP_VS,
  WEBGL_EYE_FS,
  WEBGL_EYE_VS,
  WEBGL_HAIR_FS,
  WEBGL_HAIR_VS,
  WEBGL_HEAD_FS,
  WEBGL_HEAD_VS,
  WEBGL_PARTICLE_FS,
  WEBGL_PARTICLE_VS,
  WEBGL_SHIRT_FS,
  WEBGL_SHIRT_VS,
} from "./nobody-webgl-shaders";
import { attachNobodyPointerControls } from "./pointer-controls";
import { MAX_PARTICLES, NobodySimulation, PARTICLE_FLOATS } from "./simulation";
import type { NobodyKnobs, NobodyRendererHandle, Vec3 } from "./types";

function bitmapToTexture(bitmap: ImageBitmap, wrapU = false): THREE.Texture {
  const tex = new THREE.Texture(bitmap);
  tex.flipY = false;
  tex.wrapS = wrapU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface MountNobodyWebGLOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: NobodyKnobs;
  initialIsDark: boolean;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onUnavailable: () => void;
}

export function mountNobodyWebGL({
  container,
  canvas,
  initialKnobs,
  initialIsDark,
  onCursorStateChange,
  onUnavailable,
}: MountNobodyWebGLOptions): NobodyRendererHandle {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let knobs: NobodyKnobs = { ...initialKnobs };
  let isDark = initialIsDark;
  let lastTimeMs = 0;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    onUnavailable();
    return {
      setKnobs: () => {},
      setAppearance: () => {},
      resetCamera: () => {},
      dispose: () => {},
    };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const onContextLost = (e: Event) => {
    e.preventDefault();
    if (!disposed) onUnavailable();
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  let reducedMotion = reducedMotionQuery.matches;
  const onReducedMotionChange = () => {
    reducedMotion = reducedMotionQuery.matches;
  };
  reducedMotionQuery.addEventListener("change", onReducedMotionChange);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CAMERA_DEFAULTS.fovDeg,
    1.5,
    0.04,
    8.0,
  );
  const sim = new NobodySimulation();
  const resourcesToDispose: Array<{ dispose: () => void }> = [];

  let lastCamOrigin: Vec3 = [0, 0, 1.5];
  let lastCamRight: Vec3 = [1, 0, 0];
  let lastCamUp: Vec3 = [0, 1, 0];
  let lastCamFwd: Vec3 = [0, 0, -1];
  let lastAspect = 1.5;
  let lastTanHalfFov = Math.tan((CAMERA_DEFAULTS.fovDeg * Math.PI) / 360);
  let lastViewportH = 640;

  const computeWorldRay = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const dir = normalize3([
      lastCamFwd[0] +
        lastCamRight[0] * (ndcX * lastAspect * lastTanHalfFov) +
        lastCamUp[0] * (ndcY * lastTanHalfFov),
      lastCamFwd[1] +
        lastCamRight[1] * (ndcX * lastAspect * lastTanHalfFov) +
        lastCamUp[1] * (ndcY * lastTanHalfFov),
      lastCamFwd[2] +
        lastCamRight[2] * (ndcX * lastAspect * lastTanHalfFov) +
        lastCamUp[2] * (ndcY * lastTanHalfFov),
    ]);
    return { origin: lastCamOrigin, dir, ndcX, ndcY };
  };

  const detachControls = attachNobodyPointerControls({
    canvas: renderer.domElement,
    sim,
    getKnobs: () => knobs,
    computeWorldRay,
    onCursorStateChange,
  });

  let renderFrame = (_dt = 1 / 60) => {};

  const syncSize = () => {
    if (disposed) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    const baseFovRad = (CAMERA_DEFAULTS.fovDeg * Math.PI) / 180;
    const fovRad =
      aspect < 0.9
        ? 2 *
          Math.atan((Math.tan(baseFovRad * 0.5) * 0.9) / Math.max(aspect, 0.44))
        : baseFovRad;
    camera.aspect = aspect;
    camera.fov = (fovRad * 180) / Math.PI;
    camera.updateProjectionMatrix();
    lastAspect = aspect;
    lastTanHalfFov = Math.tan(fovRad * 0.5);
    lastViewportH = h * renderer.getPixelRatio();
  };

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    renderFrame(dt);
    if (!disposed && isVisible) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const scheduleTick = () => {
    if (disposed || !isVisible || rafId !== 0) return;
    lastTimeMs = 0;
    rafId = requestAnimationFrame(tick);
  };

  const resizeObserver = new ResizeObserver(() => {
    syncSize();
    if (isVisible) renderFrame(1 / 60);
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const nextVisible = entries.some((entry) => entry.isIntersecting);
      if (nextVisible === isVisible) return;
      isVisible = nextVisible;
      if (isVisible) scheduleTick();
      else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.01 },
  );
  intersectionObserver.observe(container);

  void loadNobodyAssets()
    .then((assets) => {
      if (disposed) return;

      const albTex = assets.skinAlbedo.map((b) => bitmapToTexture(b));
      const detTex = assets.skinDetail.map((b) => bitmapToTexture(b));
      const hairRootTex = bitmapToTexture(assets.hairKok58);
      const irisLeftTex = bitmapToTexture(assets.eyeIrisLeft, true);
      const irisRightTex = bitmapToTexture(assets.eyeIrisRight, true);
      const scleraTex = bitmapToTexture(assets.eyeSclera);
      const causticTex = bitmapToTexture(assets.eyeCaustic);
      resourcesToDispose.push(
        ...albTex,
        ...detTex,
        hairRootTex,
        irisLeftTex,
        irisRightTex,
        scleraTex,
        causticTex,
      );

      const sharedUniforms = {
        uHeadMatrix: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector4(0, 0, 1.5, lastTanHalfFov) },
        uCamRight: { value: new THREE.Vector4(1, 0, 0, 1.5) },
        uCamUp: { value: new THREE.Vector4(0, 1, 0, 0) },
        uCamFwd: { value: new THREE.Vector4(0, 0, -1, 1) },
        uAgeWeights: { value: new THREE.Vector4(0, 0, 1, 0) },
        uPullAnchor: { value: new THREE.Vector4(0, 0, 0, 0) },
        uPullDelta: { value: new THREE.Vector4(0, 0, 0, 0) },
        uAnimParams: { value: new THREE.Vector4(0, 0, 0, 0) },
        uKeyCenter: { value: new THREE.Vector4(-0.8, 0.85, 0.75, 2.6) },
        uKeyHalfU: { value: new THREE.Vector4(0.6, 0, 0, 0) },
        uKeyHalfV: { value: new THREE.Vector4(0, 1.0, 0, 0) },
        uKeyRad: { value: new THREE.Vector4(1, 1, 1, 0) },
        uFillCenter: { value: new THREE.Vector4(1.6, 0.4, 0.1, 8.6) },
        uFillRad: { value: new THREE.Vector4(0.13, 0.13, 0.13, 0) },
        uRimCenter: { value: new THREE.Vector4(0.9, 0.6, -0.8, 0.42) },
        uRimRad: { value: new THREE.Vector4(0.14, 0.14, 0.14, 0) },
        uFlashPos: { value: new THREE.Vector4(0, 0, 0.25, 0) },
        uFlashDir: { value: new THREE.Vector4(0, 0, -1, 0) },
        uFlashOn: { value: 0 },
        uDryerPos: { value: new THREE.Vector4(0, 0, 0.24, 0) },
        uDryerDir: { value: new THREE.Vector4(0, 0, -1, 0) },
        uViewportH: { value: lastViewportH },
        uSkinParams: { value: new THREE.Vector4(1, 1, 1, 1) },
        uEnvParams: { value: new THREE.Vector4(0, 0, 0, 0) },
        uRenderParams: { value: new THREE.Vector4(0, 1.85, 0.45, 0.85) },
        uShirtScale: { value: new THREE.Vector4(1, 1, 1, 0) },
        uShirtOffset: { value: new THREE.Vector4(0, 0, 0, 0) },
      };

      const bgGeo = new THREE.PlaneGeometry(2, 2);
      const bgMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_BACKDROP_VS,
        fragmentShader: WEBGL_BACKDROP_FS,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uCameraPos: sharedUniforms.uCameraPos,
          uCamRight: sharedUniforms.uCamRight,
          uCamUp: sharedUniforms.uCamUp,
          uCamFwd: sharedUniforms.uCamFwd,
          uEnvParams: sharedUniforms.uEnvParams,
          uRenderParams: sharedUniforms.uRenderParams,
          uFlashOn: sharedUniforms.uFlashOn,
        },
      });
      const bgMesh = new THREE.Mesh(bgGeo, bgMat);
      bgMesh.frustumCulled = false;
      bgMesh.renderOrder = -10;
      scene.add(bgMesh);
      resourcesToDispose.push(bgGeo, bgMat);

      const headGeo = new THREE.BufferGeometry();
      headGeo.setAttribute(
        "position",
        new THREE.BufferAttribute(assets.head.pos58, 3),
      );
      headGeo.setAttribute(
        "normal",
        new THREE.BufferAttribute(assets.head.norm58, 3),
      );
      headGeo.setAttribute("uv", new THREE.BufferAttribute(assets.head.uvs, 2));
      headGeo.setAttribute(
        "aDelta8",
        new THREE.BufferAttribute(assets.head.delta8, 3),
      );
      headGeo.setAttribute(
        "aDelta24",
        new THREE.BufferAttribute(assets.head.delta24, 3),
      );
      headGeo.setAttribute(
        "aDelta90",
        new THREE.BufferAttribute(assets.head.delta90, 3),
      );
      headGeo.setAttribute(
        "aDeltaBlink",
        new THREE.BufferAttribute(assets.head.deltaBlink, 3),
      );
      headGeo.setAttribute(
        "aNormD8",
        new THREE.BufferAttribute(assets.head.normDelta8, 3),
      );
      headGeo.setAttribute(
        "aNormD24",
        new THREE.BufferAttribute(assets.head.normDelta24, 3),
      );
      headGeo.setAttribute(
        "aNormD90",
        new THREE.BufferAttribute(assets.head.normDelta90, 3),
      );
      headGeo.setAttribute(
        "aMeta",
        new THREE.BufferAttribute(assets.head.metaAttrs, 4),
      );
      headGeo.setIndex(new THREE.BufferAttribute(assets.head.indices, 1));

      const headMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_HEAD_VS,
        fragmentShader: WEBGL_HEAD_FS,
        side: THREE.FrontSide,
        uniforms: {
          ...sharedUniforms,
          uAlb8: { value: albTex[0] },
          uAlb24: { value: albTex[1] },
          uAlb58: { value: albTex[2] },
          uAlb90: { value: albTex[3] },
          uDet8: { value: detTex[0] },
          uDet24: { value: detTex[1] },
          uDet58: { value: detTex[2] },
          uDet90: { value: detTex[3] },
          uHairRoot: { value: hairRootTex },
        },
      });
      const headMesh = new THREE.Mesh(headGeo, headMat);
      headMesh.frustumCulled = false;
      scene.add(headMesh);
      resourcesToDispose.push(headGeo, headMat);

      const eyeGeo = new THREE.SphereGeometry(
        assets.head.meta.eyeRadius,
        32,
        20,
      );
      const leftEyeMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_EYE_VS,
        fragmentShader: WEBGL_EYE_FS,
        uniforms: {
          uIrisTex: { value: irisLeftTex },
          uScleraTex: { value: scleraTex },
          uCausticTex: { value: causticTex },
          uEyeMatrix: { value: new THREE.Matrix4() },
          uCameraPos: sharedUniforms.uCameraPos,
          uAgeWeights: sharedUniforms.uAgeWeights,
          uKeyCenter: sharedUniforms.uKeyCenter,
          uKeyHalfU: sharedUniforms.uKeyHalfU,
          uKeyHalfV: sharedUniforms.uKeyHalfV,
          uKeyRad: sharedUniforms.uKeyRad,
          uFillCenter: sharedUniforms.uFillCenter,
          uFillRad: sharedUniforms.uFillRad,
          uEyeParams: { value: new THREE.Vector4(1.62, 0, 0, 0) },
          uRenderParams: sharedUniforms.uRenderParams,
          uFlashOn: sharedUniforms.uFlashOn,
        },
      });
      const rightEyeMat = leftEyeMat.clone();
      rightEyeMat.uniforms.uIrisTex = { value: irisRightTex };
      rightEyeMat.uniforms.uEyeMatrix = { value: new THREE.Matrix4() };
      rightEyeMat.uniforms.uEyeParams = leftEyeMat.uniforms.uEyeParams;

      const leftEyeMesh = new THREE.Mesh(eyeGeo, leftEyeMat);
      const rightEyeMesh = new THREE.Mesh(eyeGeo, rightEyeMat);
      leftEyeMesh.frustumCulled = false;
      rightEyeMesh.frustumCulled = false;
      scene.add(leftEyeMesh, rightEyeMesh);
      resourcesToDispose.push(eyeGeo, leftEyeMat, rightEyeMat);

      const shirtVCount = assets.shirt.vertexCount;
      const shirtPos = new Float32Array(shirtVCount * 3);
      const shirtNorm = new Float32Array(shirtVCount * 3);
      const shirtUv = new Float32Array(shirtVCount * 2);
      const shirtD8 = new Float32Array(shirtVCount * 4);
      for (let i = 0; i < shirtVCount; i++) {
        const g = i * 12;
        shirtPos.set(assets.shirt.gpuData.subarray(g, g + 3), i * 3);
        shirtNorm.set(assets.shirt.gpuData.subarray(g + 3, g + 6), i * 3);
        shirtUv.set(assets.shirt.gpuData.subarray(g + 6, g + 8), i * 2);
        shirtD8.set(assets.shirt.gpuData.subarray(g + 8, g + 12), i * 4);
      }
      const shirtGeo = new THREE.BufferGeometry();
      shirtGeo.setAttribute("position", new THREE.BufferAttribute(shirtPos, 3));
      shirtGeo.setAttribute("normal", new THREE.BufferAttribute(shirtNorm, 3));
      shirtGeo.setAttribute("uv", new THREE.BufferAttribute(shirtUv, 2));
      shirtGeo.setAttribute("aD8Rib", new THREE.BufferAttribute(shirtD8, 4));
      shirtGeo.setIndex(new THREE.BufferAttribute(assets.shirt.indices, 1));
      const shirtMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_SHIRT_VS,
        fragmentShader: WEBGL_SHIRT_FS,
        side: THREE.DoubleSide,
        uniforms: sharedUniforms,
      });
      const shirtMesh = new THREE.Mesh(shirtGeo, shirtMat);
      shirtMesh.frustumCulled = false;
      scene.add(shirtMesh);
      resourcesToDispose.push(shirtGeo, shirtMat);

      const hairStep = 2;
      const hairCount = Math.floor(assets.hair.strandCount / hairStep);
      const hairPos = new Float32Array(hairCount * 2 * 3);
      const hairD8 = new Float32Array(hairCount * 2 * 3);
      const hairD24 = new Float32Array(hairCount * 2 * 3);
      const hairD90 = new Float32Array(hairCount * 2 * 3);
      const hairDBlink = new Float32Array(hairCount * 2 * 3);
      const hairRootOff = new Float32Array(hairCount * 2 * 4);
      const hairTipOff = new Float32Array(hairCount * 2 * 4);
      const hairInfo = new Float32Array(hairCount * 2 * 4);
      for (let i = 0; i < hairCount; i++) {
        const g = i * hairStep * 12;
        const vIdx = Math.round(assets.hair.gpuData[g + 3]);
        const v3 = vIdx * 3;
        const v4 = vIdx * 4;
        const px = assets.head.pos58[v3];
        const py = assets.head.pos58[v3 + 1];
        const pz = assets.head.pos58[v3 + 2];
        const d8x = assets.head.delta8[v3];
        const d8y = assets.head.delta8[v3 + 1];
        const d8z = assets.head.delta8[v3 + 2];
        const d24x = assets.head.delta24[v3];
        const d24y = assets.head.delta24[v3 + 1];
        const d24z = assets.head.delta24[v3 + 2];
        const d90x = assets.head.delta90[v3];
        const d90y = assets.head.delta90[v3 + 1];
        const d90z = assets.head.delta90[v3 + 2];
        const dbx = assets.head.deltaBlink[v3];
        const dby = assets.head.deltaBlink[v3 + 1];
        const dbz = assets.head.deltaBlink[v3 + 2];
        const jawMask = assets.head.metaAttrs[v4 + 2];
        const softness = assets.head.metaAttrs[v4 + 3];

        const rx = assets.hair.gpuData[g];
        const ry = assets.hair.gpuData[g + 1];
        const rz = assets.hair.gpuData[g + 2];
        const tx = assets.hair.gpuData[g + 8];
        const ty = assets.hair.gpuData[g + 9];
        const tz = assets.hair.gpuData[g + 10];
        const packed = assets.hair.gpuData[g + 11];
        const melB = Math.floor(packed / 1024);
        const melanin = melB / 40;
        const rem = packed - melB * 1024;
        const flags = Math.floor(rem);
        const seed = Math.min((rem - flags) / 0.95, 1);

        const o = i * 6;
        hairPos[o] = px;
        hairPos[o + 1] = py;
        hairPos[o + 2] = pz;
        hairPos[o + 3] = px;
        hairPos[o + 4] = py;
        hairPos[o + 5] = pz;

        hairD8[o] = d8x;
        hairD8[o + 1] = d8y;
        hairD8[o + 2] = d8z;
        hairD8[o + 3] = d8x;
        hairD8[o + 4] = d8y;
        hairD8[o + 5] = d8z;

        hairD24[o] = d24x;
        hairD24[o + 1] = d24y;
        hairD24[o + 2] = d24z;
        hairD24[o + 3] = d24x;
        hairD24[o + 4] = d24y;
        hairD24[o + 5] = d24z;

        hairD90[o] = d90x;
        hairD90[o + 1] = d90y;
        hairD90[o + 2] = d90z;
        hairD90[o + 3] = d90x;
        hairD90[o + 4] = d90y;
        hairD90[o + 5] = d90z;

        hairDBlink[o] = dbx;
        hairDBlink[o + 1] = dby;
        hairDBlink[o + 2] = dbz;
        hairDBlink[o + 3] = dbx;
        hairDBlink[o + 4] = dby;
        hairDBlink[o + 5] = dbz;

        const io = i * 8;
        hairRootOff[io] = rx;
        hairRootOff[io + 1] = ry;
        hairRootOff[io + 2] = rz;
        hairRootOff[io + 3] = jawMask;
        hairRootOff[io + 4] = rx;
        hairRootOff[io + 5] = ry;
        hairRootOff[io + 6] = rz;
        hairRootOff[io + 7] = jawMask;

        hairTipOff[io] = tx;
        hairTipOff[io + 1] = ty;
        hairTipOff[io + 2] = tz;
        hairTipOff[io + 3] = softness;
        hairTipOff[io + 4] = tx;
        hairTipOff[io + 5] = ty;
        hairTipOff[io + 6] = tz;
        hairTipOff[io + 7] = softness;

        hairInfo[io] = 0;
        hairInfo[io + 1] = flags;
        hairInfo[io + 2] = seed;
        hairInfo[io + 3] = melanin;
        hairInfo[io + 4] = 1;
        hairInfo[io + 5] = flags;
        hairInfo[io + 6] = seed;
        hairInfo[io + 7] = melanin;
      }
      const hairGeo = new THREE.BufferGeometry();
      hairGeo.setAttribute("position", new THREE.BufferAttribute(hairPos, 3));
      hairGeo.setAttribute("aDelta8", new THREE.BufferAttribute(hairD8, 3));
      hairGeo.setAttribute("aDelta24", new THREE.BufferAttribute(hairD24, 3));
      hairGeo.setAttribute("aDelta90", new THREE.BufferAttribute(hairD90, 3));
      hairGeo.setAttribute(
        "aDeltaBlink",
        new THREE.BufferAttribute(hairDBlink, 3),
      );
      hairGeo.setAttribute(
        "aRootOff",
        new THREE.BufferAttribute(hairRootOff, 4),
      );
      hairGeo.setAttribute("aTipOff", new THREE.BufferAttribute(hairTipOff, 4));
      hairGeo.setAttribute("aHairInfo", new THREE.BufferAttribute(hairInfo, 4));
      const hairMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_HAIR_VS,
        fragmentShader: WEBGL_HAIR_FS,
        transparent: true,
        uniforms: sharedUniforms,
      });
      const hairLines = new THREE.LineSegments(hairGeo, hairMat);
      hairLines.frustumCulled = false;
      scene.add(hairLines);
      resourcesToDispose.push(hairGeo, hairMat);

      const particlePosArr = new Float32Array(MAX_PARTICLES * 3);
      const particleSizeArr = new Float32Array(MAX_PARTICLES);
      const particleInfoArr = new Float32Array(MAX_PARTICLES * 2);
      const particlePosAttr = new THREE.BufferAttribute(particlePosArr, 3);
      const particleSizeAttr = new THREE.BufferAttribute(particleSizeArr, 1);
      const particleInfoAttr = new THREE.BufferAttribute(particleInfoArr, 2);
      particlePosAttr.setUsage(THREE.DynamicDrawUsage);
      particleSizeAttr.setUsage(THREE.DynamicDrawUsage);
      particleInfoAttr.setUsage(THREE.DynamicDrawUsage);
      const particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute("position", particlePosAttr);
      particleGeo.setAttribute("aSize", particleSizeAttr);
      particleGeo.setAttribute("aInfo", particleInfoAttr);
      particleGeo.setDrawRange(0, 0);
      const particleMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WEBGL_PARTICLE_VS,
        fragmentShader: WEBGL_PARTICLE_FS,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        uniforms: {
          uCameraPos: sharedUniforms.uCameraPos,
          uViewportH: sharedUniforms.uViewportH,
          uRenderParams: sharedUniforms.uRenderParams,
          uFlashOn: sharedUniforms.uFlashOn,
        },
      });
      const particlePoints = new THREE.Points(particleGeo, particleMat);
      particlePoints.frustumCulled = false;
      particlePoints.renderOrder = 10;
      scene.add(particlePoints);
      resourcesToDispose.push(particleGeo, particleMat);

      renderFrame = (dt = 1 / 60) => {
        if (disposed) return;
        const snap = sim.step(dt, knobs, reducedMotion);
        const cy = Math.cos(snap.yaw);
        const sy = Math.sin(snap.yaw);
        const cp = Math.cos(snap.pitch);
        const sp = Math.sin(snap.pitch);
        const camX = snap.targetX + snap.distance * cp * sy;
        const camY = snap.targetY + snap.distance * sp;
        const camZ = snap.targetZ + snap.distance * cp * cy;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(snap.targetX, snap.targetY, snap.targetZ);
        camera.updateMatrixWorld();

        const m = camera.matrixWorld.elements;
        lastCamOrigin = [camX, camY, camZ];
        lastCamRight = [m[0], m[1], m[2]];
        lastCamUp = [m[4], m[5], m[6]];
        lastCamFwd = [-m[8], -m[9], -m[10]];

        const headMatArr = eulerYxzMatrix(
          snap.headYaw,
          -snap.headPitch,
          snap.headRoll,
        );
        sharedUniforms.uHeadMatrix.value.fromArray(headMatArr);
        sharedUniforms.uCameraPos.value.set(camX, camY, camZ, lastTanHalfFov);
        sharedUniforms.uCamRight.value.set(
          lastCamRight[0],
          lastCamRight[1],
          lastCamRight[2],
          lastAspect,
        );
        sharedUniforms.uCamUp.value.set(
          lastCamUp[0],
          lastCamUp[1],
          lastCamUp[2],
          snap.timeSec,
        );
        sharedUniforms.uCamFwd.value.set(
          lastCamFwd[0],
          lastCamFwd[1],
          lastCamFwd[2],
          isDark ? 1 : 0,
        );

        const w = snap.ageMetrics.weights;
        sharedUniforms.uAgeWeights.value.set(w[0], w[1], w[2], w[3]);
        sharedUniforms.uPullAnchor.value.set(
          snap.pullAnchor[0],
          snap.pullAnchor[1],
          snap.pullAnchor[2],
          snap.pullActive,
        );
        sharedUniforms.uPullDelta.value.set(
          snap.pullDelta[0],
          snap.pullDelta[1],
          snap.pullDelta[2],
          snap.pullFlush,
        );
        sharedUniforms.uAnimParams.value.set(
          Math.min(1, snap.blink + snap.squint * 0.24),
          snap.breatheLevel,
          snap.shiverPhase,
          snap.coldFactor,
        );

        const [keyBox, fillBox, rimBox] = computeStudioSoftboxes(
          snap.yaw,
          snap.pitch,
          knobs,
          snap.flashlightOn,
        );
        sharedUniforms.uKeyCenter.value.set(
          keyBox.center[0],
          keyBox.center[1],
          keyBox.center[2],
          keyBox.area,
        );
        sharedUniforms.uKeyHalfU.value.set(
          keyBox.halfU[0],
          keyBox.halfU[1],
          keyBox.halfU[2],
          0,
        );
        sharedUniforms.uKeyHalfV.value.set(
          keyBox.halfV[0],
          keyBox.halfV[1],
          keyBox.halfV[2],
          0,
        );
        sharedUniforms.uKeyRad.value.set(
          keyBox.radiance[0],
          keyBox.radiance[1],
          keyBox.radiance[2],
          0,
        );
        sharedUniforms.uFillCenter.value.set(
          fillBox.center[0],
          fillBox.center[1],
          fillBox.center[2],
          fillBox.area,
        );
        sharedUniforms.uFillRad.value.set(
          fillBox.radiance[0],
          fillBox.radiance[1],
          fillBox.radiance[2],
          0,
        );
        sharedUniforms.uRimCenter.value.set(
          rimBox.center[0],
          rimBox.center[1],
          rimBox.center[2],
          rimBox.area,
        );
        sharedUniforms.uRimRad.value.set(
          rimBox.radiance[0],
          rimBox.radiance[1],
          rimBox.radiance[2],
          0,
        );
        sharedUniforms.uFlashPos.value.set(
          snap.flashlightPos[0],
          snap.flashlightPos[1],
          snap.flashlightPos[2],
          snap.flashlightOn,
        );
        sharedUniforms.uFlashDir.value.set(
          snap.flashlightDir[0],
          snap.flashlightDir[1],
          snap.flashlightDir[2],
          0,
        );
        sharedUniforms.uFlashOn.value = snap.flashlightOn;
        sharedUniforms.uDryerPos.value.set(
          snap.dryerPos[0],
          snap.dryerPos[1],
          snap.dryerPos[2],
          snap.dryerOn,
        );
        sharedUniforms.uDryerDir.value.set(
          snap.dryerDir[0],
          snap.dryerDir[1],
          snap.dryerDir[2],
          0,
        );
        sharedUniforms.uViewportH.value = lastViewportH;
        sharedUniforms.uSkinParams.value.set(
          knobs.melanin,
          knobs.bloodFlush,
          knobs.sssStrength,
          knobs.poreDetail,
        );
        sharedUniforms.uEnvParams.value.set(
          snap.wetness,
          snap.sweat,
          snap.coldFactor,
          snap.heatFactor,
        );

        const dispIdx = displayModeIndex(knobs.displayMode);
        sharedUniforms.uRenderParams.value.set(
          dispIdx,
          knobs.exposure,
          snap.ageMetrics.hairSilvering,
          snap.ageMetrics.stubbleDensity,
        );
        sharedUniforms.uShirtScale.value.set(
          snap.ageMetrics.shirtScale[0],
          snap.ageMetrics.shirtScale[1],
          snap.ageMetrics.shirtScale[2],
          w[0],
        );
        sharedUniforms.uShirtOffset.value.set(
          snap.ageMetrics.shirtOffset[0],
          snap.ageMetrics.shirtOffset[1],
          snap.ageMetrics.shirtOffset[2],
          snap.breatheLevel,
        );

        const eyeL = interpolateEyeCenter(assets.head.meta, w, 0);
        const eyeR = interpolateEyeCenter(assets.head.meta, w, 1);
        leftEyeMat.uniforms.uEyeMatrix.value.fromArray(
          computeEyeTransform(headMatArr, eyeL, snap.gazeYaw, snap.gazePitch),
        );
        rightEyeMat.uniforms.uEyeMatrix.value.fromArray(
          computeEyeTransform(headMatArr, eyeR, snap.gazeYaw, snap.gazePitch),
        );
        leftEyeMat.uniforms.uEyeParams.value.set(
          snap.pupilRadiusM * 1000,
          snap.blink,
          0,
          0,
        );

        hairLines.visible = dispIdx === 0;
        headMat.wireframe = dispIdx === 3;
        shirtMat.wireframe = dispIdx === 3;

        const pCount = Math.min(snap.activeParticles, MAX_PARTICLES);
        if (pCount > 0) {
          for (let i = 0; i < pCount; i++) {
            const src = i * PARTICLE_FLOATS;
            const p3 = i * 3;
            const p2 = i * 2;
            particlePosArr[p3] = snap.particleData[src];
            particlePosArr[p3 + 1] = snap.particleData[src + 1];
            particlePosArr[p3 + 2] = snap.particleData[src + 2];
            particleSizeArr[i] = snap.particleData[src + 3];
            particleInfoArr[p2] = snap.particleData[src + 4];
            particleInfoArr[p2 + 1] = snap.particleData[src + 5];
          }
          particlePosAttr.needsUpdate = true;
          particleSizeAttr.needsUpdate = true;
          particleInfoAttr.needsUpdate = true;
        }
        particleGeo.setDrawRange(0, pCount);
        particlePoints.visible = pCount > 0;

        renderer.render(scene, camera);
      };

      syncSize();
      renderFrame(1 / 60);
      scheduleTick();
    })
    .catch(() => {
      if (!disposed) onUnavailable();
    });

  return {
    setKnobs(next: NobodyKnobs) {
      knobs = { ...next };
    },
    setAppearance(nextDark: boolean) {
      isDark = nextDark;
    },
    resetCamera() {
      sim.resetCamera();
    },
    dispose() {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      detachControls();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost,
      );
      for (const res of resourcesToDispose) {
        res.dispose();
      }
      renderer.dispose();
    },
  };
}
