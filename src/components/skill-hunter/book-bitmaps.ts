import {
  buildBackCoverSvg,
  buildFrontCoverSvg,
  buildSpineSvg,
} from "./book-artwork";

export interface CoverBitmapSet {
  albedo: HTMLCanvasElement;
  bump: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
}

export interface BookBitmapBundle {
  front: CoverBitmapSet;
  spine: CoverBitmapSet;
  back: CoverBitmapSet;
  pageEdgeFore: HTMLCanvasElement;
  pageEdgeTop: HTMLCanvasElement;
  endpaper: HTMLCanvasElement;
  firstPage: HTMLCanvasElement;
  headband: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  blackCloth: HTMLCanvasElement;
  plainPaper: HTMLCanvasElement;
  flatBump: HTMLCanvasElement;
  flatRoughMatte: HTMLCanvasElement;
  flatRoughCloth: HTMLCanvasElement;
}

/** Deterministic PRNG so procedural linen weave & page grain never flicker across renders. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadSvgToImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function createSolidCanvas(color: string, size = 16): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for solid texture");
  }
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Generates paired albedo + bookcloth bump + ink-aware roughness canvases from an SVG cover.
 * Printed white/yellow ink regions get subtle raised relief and slightly lower roughness
 * so light glides realistically across matte woven cloth vs satin screen-printed ink.
 */
function buildCoverBitmaps(
  img: HTMLImageElement,
  width: number,
  height: number,
  options: {
    seed: number;
    hingeSide?: "right" | "left" | "none";
  },
): CoverBitmapSet {
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = width;
  colorCanvas.height = height;
  const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });
  if (!colorCtx) {
    throw new Error("Unable to initialize 2D context for book cover albedo");
  }

  colorCtx.drawImage(img, 0, 0, width, height);

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext("2d");

  if (!bumpCtx || !roughCtx) {
    throw new Error("Unable to initialize 2D contexts for PBR cover maps");
  }

  const srcData = colorCtx.getImageData(0, 0, width, height);
  const bumpImg = bumpCtx.createImageData(width, height);
  const roughImg = roughCtx.createImageData(width, height);

  const src = srcData.data;
  const bOut = bumpImg.data;
  const rOut = roughImg.data;

  const rand = mulberry32(options.seed);
  const rowThread = new Float32Array(height);
  const colThread = new Float32Array(width);
  for (let y = 0; y < height; y++) {
    rowThread[y] = (rand() - 0.5) * 1.1;
  }
  for (let x = 0; x < width; x++) {
    colThread[x] = (rand() - 0.5) * 1.1;
  }

  const hingeCenterX =
    options.hingeSide === "right"
      ? width * 0.942
      : options.hingeSide === "left"
        ? width * 0.058
        : -1;
  const hingeHalfW = width * 0.012;

  for (let y = 0; y < height; y++) {
    const yWave = Math.sin(y * 1.35) * 0.55 + rowThread[y] * 0.45;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];

      const xWave = Math.sin(x * 1.35) * 0.55 + colThread[x] * 0.45;
      const weave = xWave * yWave * 0.65 + (xWave + yWave) * 0.35;
      const grain = weave * 3.4;

      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const isYellowInk = r > 180 && g > 160 && b < 110;
      const isWhiteInk = lum > 0.72;
      const isBlackCloth = lum < 0.16;

      let groove = 0;
      if (hingeCenterX > 0) {
        const dist = Math.abs(x - hingeCenterX);
        if (dist < hingeHalfW) {
          const t = Math.cos((dist / hingeHalfW) * (Math.PI * 0.5));
          groove = -t * t;
        }
      }

      const edgeDistX = Math.min(x, width - 1 - x) / (width * 0.03);
      const edgeDistY = Math.min(y, height - 1 - y) / (height * 0.02);
      const edgeFactor = Math.min(1, Math.min(edgeDistX, edgeDistY));
      const edgeTint = (1 - edgeFactor) * 5;
      const grooveDarken = groove * 18;
      const albedoDelta =
        (isWhiteInk || isYellowInk ? grain * 0.45 : grain) +
        grooveDarken +
        edgeTint;

      src[idx] = Math.max(0, Math.min(255, r + albedoDelta));
      src[idx + 1] = Math.max(0, Math.min(255, g + albedoDelta));
      src[idx + 2] = Math.max(0, Math.min(255, b + albedoDelta));

      let heightVal = 128 + weave * 20 + groove * 88;
      if (isWhiteInk) heightVal += 20;
      else if (isYellowInk) heightVal += 16;
      const clampedH = Math.max(0, Math.min(255, heightVal));
      bOut[idx] = clampedH;
      bOut[idx + 1] = clampedH;
      bOut[idx + 2] = clampedH;
      bOut[idx + 3] = 255;

      let roughVal = 198 + weave * 10;
      if (isWhiteInk) roughVal = 124 + weave * 6;
      else if (isYellowInk) roughVal = 116 + weave * 6;
      else if (isBlackCloth) roughVal = 166 + weave * 10;
      if (groove < -0.1) roughVal += Math.abs(groove) * 28;
      const clampedR = Math.max(70, Math.min(245, roughVal));
      rOut[idx] = clampedR;
      rOut[idx + 1] = clampedR;
      rOut[idx + 2] = clampedR;
      rOut[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(srcData, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  return { albedo: colorCanvas, bump: bumpCanvas, roughness: roughCanvas };
}

function buildPageEdgeCanvas(
  orientation: "fore-edge" | "top-bottom",
): HTMLCanvasElement {
  const width = orientation === "fore-edge" ? 256 : 512;
  const height = orientation === "fore-edge" ? 512 : 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for page edges");
  }

  ctx.fillStyle = "#efe7d8";
  ctx.fillRect(0, 0, width, height);

  const rand = mulberry32(orientation === "fore-edge" ? 1337 : 4242);

  if (orientation === "fore-edge") {
    const leafCount = 110;
    for (let i = 0; i < leafCount; i++) {
      const x = (i / leafCount) * width;
      const w = width / leafCount;
      const tone = 224 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${tone}, ${tone - 8}, ${tone - 22})`;
      ctx.fillRect(x, 0, w, height);
      if (i % 2 === 0) {
        ctx.fillStyle = `rgba(92, 74, 54, ${(0.07 + rand() * 0.1).toFixed(3)})`;
        ctx.fillRect(x, 0, Math.max(1, w * 0.35), height);
      }
    }

    const leftGrad = ctx.createLinearGradient(0, 0, width * 0.16, 0);
    leftGrad.addColorStop(0, "rgba(38, 28, 22, 0.34)");
    leftGrad.addColorStop(1, "rgba(38, 28, 22, 0)");
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, width * 0.16, height);

    const rightGrad = ctx.createLinearGradient(width, 0, width * 0.84, 0);
    rightGrad.addColorStop(0, "rgba(38, 28, 22, 0.34)");
    rightGrad.addColorStop(1, "rgba(38, 28, 22, 0)");
    ctx.fillStyle = rightGrad;
    ctx.fillRect(width * 0.84, 0, width * 0.16, height);
  } else {
    const leafCount = 110;
    for (let i = 0; i < leafCount; i++) {
      const y = (i / leafCount) * height;
      const h = height / leafCount;
      const tone = 224 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${tone}, ${tone - 8}, ${tone - 22})`;
      ctx.fillRect(0, y, width, h);
      if (i % 2 === 0) {
        ctx.fillStyle = `rgba(92, 74, 54, ${(0.07 + rand() * 0.1).toFixed(3)})`;
        ctx.fillRect(0, y, width, Math.max(1, h * 0.35));
      }
    }

    const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.18);
    topGrad.addColorStop(0, "rgba(38, 28, 22, 0.32)");
    topGrad.addColorStop(1, "rgba(38, 28, 22, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, height * 0.18);

    const botGrad = ctx.createLinearGradient(0, height, 0, height * 0.82);
    botGrad.addColorStop(0, "rgba(38, 28, 22, 0.32)");
    botGrad.addColorStop(1, "rgba(38, 28, 22, 0)");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height * 0.82, width, height * 0.18);
  }

  return canvas;
}

function buildEndpaperCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for endpaper");
  }
  ctx.fillStyle = "#1c181b";
  ctx.fillRect(0, 0, 256, 384);

  const rand = mulberry32(9901);
  for (let y = 0; y < 384; y += 2) {
    ctx.fillStyle = `rgba(255, 240, 240, ${(rand() * 0.025).toFixed(4)})`;
    ctx.fillRect(0, y, 256, 1);
  }

  const gutter = ctx.createLinearGradient(256, 0, 200, 0);
  gutter.addColorStop(0, "rgba(0, 0, 0, 0.5)");
  gutter.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(200, 0, 56, 384);
  return canvas;
}

function buildFirstPageCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for first page");
  }

  ctx.fillStyle = "#f4ede0";
  ctx.fillRect(0, 0, 512, 800);

  const rand = mulberry32(7731);
  for (let i = 0; i < 4000; i++) {
    const x = rand() * 512;
    const y = rand() * 800;
    ctx.fillStyle =
      rand() > 0.5 ? "rgba(120, 102, 80, 0.04)" : "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(x, y, 2, 2);
  }

  const gutter = ctx.createLinearGradient(512, 0, 410, 0);
  gutter.addColorStop(0, "rgba(42, 32, 24, 0.42)");
  gutter.addColorStop(0.45, "rgba(42, 32, 24, 0.12)");
  gutter.addColorStop(1, "rgba(42, 32, 24, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(410, 0, 102, 800);

  ctx.strokeStyle = "rgba(135, 32, 49, 0.24)";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 64, 404, 672);
  return canvas;
}

function buildHeadbandCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for headband");
  }
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = (x / 8) % 2 === 0 ? "#7a1d2c" : "#1c1a1e";
    ctx.fillRect(x, 0, 8, 32);
  }
  return canvas;
}

function buildContactShadowCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D context for contact shadow");
  }
  ctx.clearRect(0, 0, 512, 512);

  const grad = ctx.createRadialGradient(256, 256, 10, 256, 256, 204);
  grad.addColorStop(0, "rgba(12, 8, 10, 0.34)");
  grad.addColorStop(0.35, "rgba(12, 8, 10, 0.16)");
  grad.addColorStop(0.7, "rgba(12, 8, 10, 0.04)");
  grad.addColorStop(1, "rgba(12, 8, 10, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  return canvas;
}

/**
 * Memoized bitmap generation so switching between Three.js and vgpu renderers
 * reuses the high-DPI rasterized cover artwork instantly.
 */
let cachedBitmapsPromise: Promise<BookBitmapBundle> | null = null;

export function getSkillHunterBitmaps(): Promise<BookBitmapBundle> {
  if (!cachedBitmapsPromise) {
    cachedBitmapsPromise = (async () => {
      const [frontImg, spineImg, backImg] = await Promise.all([
        loadSvgToImage(buildFrontCoverSvg()),
        loadSvgToImage(buildSpineSvg()),
        loadSvgToImage(buildBackCoverSvg()),
      ]);

      return {
        front: buildCoverBitmaps(frontImg, 1240, 2000, {
          seed: 101,
          hingeSide: "right",
        }),
        spine: buildCoverBitmaps(spineImg, 248, 2000, {
          seed: 202,
          hingeSide: "none",
        }),
        back: buildCoverBitmaps(backImg, 1240, 2000, {
          seed: 303,
          hingeSide: "left",
        }),
        pageEdgeFore: buildPageEdgeCanvas("fore-edge"),
        pageEdgeTop: buildPageEdgeCanvas("top-bottom"),
        endpaper: buildEndpaperCanvas(),
        firstPage: buildFirstPageCanvas(),
        headband: buildHeadbandCanvas(),
        shadow: buildContactShadowCanvas(),
        blackCloth: createSolidCanvas("#171619"),
        plainPaper: createSolidCanvas("#eee6d7"),
        flatBump: createSolidCanvas("#808080"),
        flatRoughMatte: createSolidCanvas("#ebebe8"),
        flatRoughCloth: createSolidCanvas("#b8b8b8"),
      };
    })().catch((err) => {
      cachedBitmapsPromise = null;
      throw err;
    });
  }
  return cachedBitmapsPromise;
}
