import { TAU } from "./data";
import { createSeededRng } from "./dsp-math";

const LOGICAL_SIZE = 1024;
const LABEL_SIZE = 512;
const LABEL_SCALE = LABEL_SIZE / LOGICAL_SIZE;
const CENTER = LOGICAL_SIZE / 2;
const PAPER_MULTIPLY = 0.4;
const INK_HEX = "#747066";
const SANS_STACK = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO_STACK = "ui-monospace, SFMono-Regular, Menlo, monospace";

let cachedPaperStock: HTMLCanvasElement | null = null;
let cachedGrainTile: HTMLCanvasElement | null = null;
let cachedDistressMask: HTMLCanvasElement | null = null;

function createSquareCanvas(size = LABEL_SIZE): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function buildNoisePatch(
  gridSize: number,
  rand: () => number,
  alphaOnly: boolean,
): HTMLCanvasElement {
  const canvas = createSquareCanvas(gridSize);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const img = ctx.createImageData(gridSize, gridSize);
  const px = img.data;
  for (let i = 0; i < gridSize * gridSize; i++) {
    const v = rand();
    const o = i * 4;
    if (alphaOnly) {
      px[o] = 255;
      px[o + 1] = 255;
      px[o + 2] = 255;
      px[o + 3] = Math.round(v * 255);
    } else {
      const shade = Math.round(28 + v * 200);
      px[o] = shade;
      px[o + 1] = shade;
      px[o + 2] = shade;
      px[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function drawBleedTexture(
  ctx: CanvasRenderingContext2D,
  patch: HTMLCanvasElement,
): void {
  const margin = LOGICAL_SIZE / patch.width;
  ctx.drawImage(
    patch,
    -margin,
    -margin,
    LOGICAL_SIZE + 2 * margin,
    LOGICAL_SIZE + 2 * margin,
  );
}

function getGrainTile(rand: () => number): HTMLCanvasElement {
  if (cachedGrainTile) return cachedGrainTile;
  const tileSize = 128;
  const canvas = createSquareCanvas(tileSize);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(tileSize, tileSize);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const g = Math.round(128 + (rand() + rand() - 1) * 32);
      px[i] = g;
      px[i + 1] = g;
      px[i + 2] = Math.max(
        0,
        Math.min(255, Math.round(128 + (g - 128) * 0.92)),
      );
      px[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  cachedGrainTile = canvas;
  return canvas;
}

function getDistressMask(): HTMLCanvasElement {
  if (cachedDistressMask) return cachedDistressMask;
  const canvas = createSquareCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const rand = createSeededRng(13);

  // Uneven press density noise + pinholes baked into a single ImageData buffer
  const img = ctx.createImageData(LABEL_SIZE, LABEL_SIZE);
  const px = img.data;
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * LABEL_SIZE);
    const y = Math.floor(rand() * LABEL_SIZE);
    const alpha = Math.round((0.1 + 0.42 * rand()) * 255);
    const o = (y * LABEL_SIZE + x) * 4;
    px[o] = 255;
    px[o + 1] = 255;
    px[o + 2] = 255;
    px[o + 3] = Math.max(px[o + 3]!, alpha);
  }
  ctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.scale(LABEL_SCALE, LABEL_SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.28;
  drawBleedTexture(ctx, buildNoisePatch(46, rand, true));

  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 40; i++) {
    const a = rand() * TAU;
    ctx.globalAlpha = 0.2 + 0.42 * rand();
    ctx.lineWidth = 0.6 + rand() * 1.2;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, 62 + rand() * 420, a, a + 0.05 + rand() * 0.38);
    ctx.stroke();
  }
  ctx.restore();

  cachedDistressMask = canvas;
  return canvas;
}

function generatePaperStock(): HTMLCanvasElement {
  const canvas = createSquareCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const rand = createSeededRng(47);
  ctx.save();
  ctx.scale(LABEL_SCALE, LABEL_SCALE);
  ctx.fillStyle = "#4d4d50";
  ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Multi-scale mottled paper stock
  ctx.globalCompositeOperation = "overlay";
  for (const [size, alpha] of [
    [5, 0.34],
    [19, 0.24],
    [77, 0.18],
  ] as const) {
    ctx.globalAlpha = alpha;
    drawBleedTexture(ctx, buildNoisePatch(size, rand, false));
  }

  // Fine tactile paper grain tiled via overlay (avoids GPU->CPU getImageData readback)
  const grainPattern = ctx.createPattern(getGrainTile(rand), "repeat");
  if (grainPattern) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  }

  // Organic curved paper fibres
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255,250,240,0.065)";
  ctx.beginPath();
  for (let i = 0; i < 420; i++) {
    const x0 = rand() * LOGICAL_SIZE;
    const y0 = rand() * LOGICAL_SIZE;
    const len = 6 + rand() * 28;
    const ang = rand() * TAU;
    const bend = ang + (rand() - 0.5) * 1.15;
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(
      x0 + Math.cos(bend) * len * 0.5,
      y0 + Math.sin(bend) * len * 0.5,
      x0 + Math.cos(ang) * len,
      y0 + Math.sin(ang) * len,
    );
  }
  ctx.stroke();

  ctx.strokeStyle = "rgba(0,0,0,0.1)";
  ctx.beginPath();
  for (let i = 0; i < 220; i++) {
    const x0 = rand() * LOGICAL_SIZE;
    const y0 = rand() * LOGICAL_SIZE;
    const len = 6 + rand() * 26;
    const ang = rand() * TAU;
    const bend = ang + (rand() - 0.5) * 1.15;
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(
      x0 + Math.cos(bend) * len * 0.5,
      y0 + Math.sin(bend) * len * 0.5,
      x0 + Math.cos(ang) * len,
      y0 + Math.sin(ang) * len,
    );
  }
  ctx.stroke();

  // Rim darkening & spindle center scuffing
  let grad = ctx.createRadialGradient(
    CENTER,
    CENTER,
    CENTER * 0.4,
    CENTER,
    CENTER,
    CENTER,
  );
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(0.8, "rgba(0,0,0,.10)");
  grad.addColorStop(1, "rgba(0,0,0,.34)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

  grad = ctx.createRadialGradient(CENTER, CENTER, 30, CENTER, CENTER, 110);
  grad.addColorStop(0, "rgba(255,250,240,.10)");
  grad.addColorStop(1, "rgba(255,250,240,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

  ctx.lineCap = "round";
  for (let i = 0; i < 42; i++) {
    const a = rand() * TAU;
    const r0 = 38 + rand() * 26;
    const r1 = r0 + 10 + rand() * 52;
    const curve = (rand() - 0.5) * 0.9;
    ctx.lineWidth = 0.7 + rand() * 1.25;
    ctx.strokeStyle = `rgba(255,250,240,${0.05 + rand() * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(CENTER + r0 * Math.cos(a), CENTER + r0 * Math.sin(a));
    ctx.lineTo(
      CENTER + r1 * Math.cos(a + curve),
      CENTER + r1 * Math.sin(a + curve),
    );
    ctx.stroke();
  }

  // Sleeve ring wear
  for (let i = 0; i < 28; i++) {
    const a = rand() * TAU;
    const r = 175 + rand() * 325;
    ctx.lineWidth = 0.6 + rand() * 2.1;
    ctx.strokeStyle = `rgba(255,250,240,${0.02 + rand() * 0.05})`;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, r, a, a + 0.15 + rand() * 1.1);
    ctx.stroke();
  }

  // Subtle warm foxing specks
  for (let i = 0; i < 65; i++) {
    const px0 = rand() * LOGICAL_SIZE;
    const py0 = rand() * LOGICAL_SIZE;
    const rad = 1 + rand() * 5;
    grad = ctx.createRadialGradient(px0, py0, 0, px0, py0, rad);
    grad.addColorStop(0, `rgba(150,110,70,${0.08 + rand() * 0.14})`);
    grad.addColorStop(1, "rgba(150,110,70,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(px0 - rad, py0 - rad, rad * 2, rad * 2);
  }

  // Compensate for bright studio key light and shader squaring
  ctx.globalCompositeOperation = "multiply";
  const mult = Math.round(PAPER_MULTIPLY * 255);
  ctx.fillStyle = `rgb(${mult},${mult},${mult})`;
  ctx.fillRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  ctx.restore();
  return canvas;
}

function drawBottomArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  radius: number,
  tracking: number,
): void {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width + tracking);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0);
  let angle = Math.PI / 2 + totalWidth / radius / 2;
  chars.forEach((ch, idx) => {
    const adv = widths[idx]!;
    angle -= adv / radius / 2;
    ctx.save();
    ctx.translate(
      CENTER + radius * Math.cos(angle),
      CENTER + radius * Math.sin(angle),
    );
    ctx.rotate(angle - Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    angle -= adv / radius / 2;
  });
}

// Original geometric vinyl-spindle / stylus emblem centered around the spindle
function drawStudioCrest(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(CENTER, CENTER);

  // Outer concentric precision arc pair
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 128, -Math.PI * 0.88, -Math.PI * 0.12);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 104, -Math.PI * 0.84, -Math.PI * 0.16);
  ctx.stroke();

  // Stylus diamond beacon above spindle
  ctx.beginPath();
  ctx.moveTo(0, -158);
  ctx.lineTo(24, -124);
  ctx.lineTo(0, -90);
  ctx.lineTo(-24, -124);
  ctx.closePath();
  ctx.fill();

  // Horizontal balance ticks flanking spindle
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-170, 0);
  ctx.lineTo(-92, 0);
  ctx.moveTo(92, 0);
  ctx.lineTo(170, 0);
  ctx.stroke();

  ctx.restore();
}

export function renderLabelCanvas(
  titles: readonly string[],
  catalogNo = "SH-001",
): HTMLCanvasElement {
  if (!cachedPaperStock) {
    cachedPaperStock = generatePaperStock();
  }

  const canvas = createSquareCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(cachedPaperStock, 0, 0);

  // Separate ink layer so paper wear can distress only the ink
  const inkLayer = createSquareCanvas();
  const ink = inkLayer.getContext("2d");
  if (!ink) return canvas;

  ink.save();
  ink.scale(LABEL_SCALE, LABEL_SCALE);
  ink.fillStyle = INK_HEX;
  ink.strokeStyle = INK_HEX;
  ink.textAlign = "center";
  ink.textBaseline = "middle";

  // Double perimeter hairline rules
  ink.lineWidth = 3;
  ink.beginPath();
  ink.arc(CENTER, CENTER, 489, 0, TAU);
  ink.stroke();

  ink.lineWidth = 1.2;
  ink.beginPath();
  ink.arc(CENTER, CENTER, 440, 0, TAU);
  ink.stroke();

  drawStudioCrest(ink);

  ink.font = `600 22px ${SANS_STACK}`;
  ink.letterSpacing = "4px";
  ink.fillText("STEREO", CENTER - 300, CENTER - 18);
  ink.fillText(catalogNo, CENTER - 300, CENTER + 18);
  ink.fillText("33⅓", CENTER + 300, CENTER - 18);
  ink.fillText("RPM", CENTER + 300, CENTER + 18);

  ink.letterSpacing = "0px";
  ink.font = `500 26px ${MONO_STACK}`;
  titles
    .filter(Boolean)
    .slice(0, 5)
    .forEach((title, idx) => {
      const dy = 200 + idx * 40;
      const chordWidth = 2 * Math.sqrt(Math.max(100, 424 * 424 - dy * dy)) - 46;
      ink.fillText(
        `${idx + 1}. ${title}`.slice(0, 38),
        CENTER,
        CENTER + dy,
        chordWidth,
      );
    });

  ink.font = `600 15px ${SANS_STACK}`;
  drawBottomArcText(
    ink,
    "PHYSICAL GROOVE SIMULATION  ·  45/45 STEREO LATHE  ·  SKILL HUNTER",
    464,
    4.5,
  );
  ink.restore();

  // Distress ink in a single cached compositing pass
  ink.globalCompositeOperation = "destination-out";
  ink.drawImage(getDistressMask(), 0, 0);

  ctx.globalAlpha = 0.95;
  ctx.drawImage(inkLayer, 0, 0);

  // Subtle embossed pressing ring around spindle
  ctx.save();
  ctx.scale(LABEL_SCALE, LABEL_SCALE);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(0,0,0,.30)";
  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 158, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,.03)";
  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 162, 0, TAU);
  ctx.stroke();
  ctx.restore();

  return canvas;
}
