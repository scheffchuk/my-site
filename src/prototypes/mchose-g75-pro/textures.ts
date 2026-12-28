import {
  ATLAS_COLS,
  ATLAS_ROWS,
  BOARD_DIMS,
  COLORWAYS,
  getKeyCapHex,
  getKeyLegendHex,
  KEYS_82,
} from "./data";
import type { ColorwayId } from "./types";

const ATLAS_WIDTH = 2048;
const ATLAS_HEIGHT = 1024;

export function renderKeycapAtlasCanvas(
  colorwayId: ColorwayId,
  existing?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement("canvas");
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const palette = COLORWAYS[colorwayId];
  ctx.fillStyle = palette.caseTop;
  ctx.fillRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

  const cellW = ATLAS_WIDTH / ATLAS_COLS;
  const cellH = ATLAS_HEIGHT / ATLAS_ROWS;

  for (const key of KEYS_82) {
    const x0 = key.atlasCol * cellW;
    const y0 = key.atlasRow * cellH;
    const capHex = getKeyCapHex(key, palette);
    const legendHex = getKeyLegendHex(key, palette);

    ctx.fillStyle = capHex;
    ctx.fillRect(x0, y0, cellW, cellH);

    ctx.fillStyle = legendHex;
    ctx.textBaseline = "middle";

    if (key.code === "Space") {
      if (palette.sidePrinted) {
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x0 + cellW * 0.43, y0 + cellH * 0.92, cellW * 0.14, 2);
        ctx.globalAlpha = 1;
      }
      continue;
    }

    const sx = 1 / Math.max(1, key.widthU);

    if (palette.sidePrinted) {
      ctx.save();
      ctx.translate(x0 + cellW * 0.5, y0 + cellH * 0.925);
      ctx.scale(sx, 0.44);
      ctx.textAlign = "center";
      ctx.font = "700 18px system-ui, -apple-system, sans-serif";
      const text = key.shiftLabel
        ? `${key.label} ${key.shiftLabel}`
        : key.label;
      ctx.fillText(text, 0, 0);
      ctx.restore();
      continue;
    }

    if (key.shiftLabel) {
      ctx.save();
      ctx.translate(x0 + cellW * 0.27, y0 + cellH * 0.31);
      ctx.scale(sx, 1);
      ctx.textAlign = "left";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(key.shiftLabel, 0, 0);
      ctx.font = "700 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(key.label, 0, cellH * 0.24);
      ctx.restore();
    } else if (key.label.length === 1) {
      const isArrow = key.code.startsWith("Arrow");
      ctx.save();
      if (isArrow) {
        ctx.translate(x0 + cellW * 0.5, y0 + cellH * 0.5);
        ctx.textAlign = "center";
        ctx.font = "700 32px system-ui, -apple-system, sans-serif";
        ctx.fillText(key.label, 0, 0);
      } else {
        ctx.translate(x0 + cellW * 0.28, y0 + cellH * 0.38);
        ctx.textAlign = "left";
        ctx.font = "700 32px system-ui, -apple-system, sans-serif";
        ctx.fillText(key.label, 0, 0);
      }
      ctx.restore();
      if (key.code === "KeyF" || key.code === "KeyJ") {
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x0 + cellW * 0.4, y0 + cellH * 0.72, cellW * 0.2, 2.5);
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.save();
      const leftAligned = key.widthU >= 1.25 || key.row === 0;
      const anchorX = leftAligned ? x0 + cellW * 0.2 : x0 + cellW * 0.5;
      const anchorY = key.row === 0 ? y0 + cellH * 0.42 : y0 + cellH * 0.48;
      ctx.translate(anchorX, anchorY);
      ctx.scale(sx, 1);
      ctx.textAlign = leftAligned ? "left" : "center";
      const size = key.label.length >= 6 ? 20 : key.label.length >= 4 ? 21 : 23;
      ctx.font = `700 ${size}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(key.label, 0, 0);
      ctx.restore();
    }
  }

  return canvas;
}

export function renderPcbTextureCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = "#eef1f4";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(182, 192, 204, 0.55)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * h;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(w - 24, y);
    ctx.stroke();
  }

  const pcbW = BOARD_DIMS.widthWorld - 0.15;
  const pcbD = BOARD_DIMS.depthWorld - 0.15;
  const toU = (wx: number) => ((wx - 0.012) / pcbW + 0.5) * w;
  const toV = (wz: number) => (wz / pcbD + 0.5) * h;

  ctx.strokeStyle = "#171c22";
  ctx.lineWidth = 5;
  for (let row = 0; row < 5; row++) {
    const y = ((row + 1.12) / 6.22) * h;
    ctx.beginPath();
    ctx.moveTo(52, y);
    ctx.lineTo(w - 52, y);
    ctx.stroke();
  }

  for (const key of KEYS_82) {
    const cx = toU(key.worldX);
    const cy = toV(key.worldZ);

    ctx.strokeStyle = "#171c22";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy - 17);
    ctx.lineTo(cx - 24, cy + 16);
    ctx.stroke();

    ctx.fillStyle = "#1b1f24";
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c9a554";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#c9a554";
    ctx.beginPath();
    ctx.arc(cx - 12, cy - 6, 4.2, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy + 2, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2b323b";
    ctx.fillRect(cx - 10, cy + 16, 20, 9);
    ctx.strokeStyle = "#c9a554";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - 10, cy + 16, 20, 9);
  }

  ctx.fillStyle = "#3c4552";
  ctx.font = "700 17px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "left";
  ctx.fillText("MCHOSE G75 PRO · 1.2MM PER-KEY FLEX-CUT PCBA", 52, h - 22);
  ctx.textAlign = "right";
  ctx.fillText("SOUTH-FACING RGB · 3/5-PIN HOT-SWAP", w - 52, h - 22);

  return canvas;
}

export function renderBatteryPackCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, "#cfd5dd");
  grad.addColorStop(0.5, "#e2e7ee");
  grad.addColorStop(1, "#bfc7d1");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  for (const offset of [0, 512]) {
    ctx.strokeStyle = "rgba(40, 48, 60, 0.25)";
    ctx.lineWidth = 6;
    ctx.strokeRect(offset + 22, 24, 468, 464);

    ctx.fillStyle = "#2b323d";
    ctx.textAlign = "center";
    ctx.font = "700 34px system-ui, -apple-system, sans-serif";
    ctx.fillText("MCHOSE", offset + 256, 170);
    ctx.font = "600 42px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("4000 mAh", offset + 256, 245);
    ctx.font = "500 22px ui-monospace, SFMono-Regular, monospace";
    ctx.fillStyle = "#4b5563";
    ctx.fillText("3.7V · 14.8Wh · Li-Polymer", offset + 256, 302);
    ctx.fillText("DUAL-CELL 8000mAh SYSTEM", offset + 256, 354);
  }

  return canvas;
}

export function renderFoamTextureCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#34383f";
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 3600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 53) % 256;
    const lum = 44 + (i % 19);
    ctx.fillStyle = `rgb(${lum},${lum + 2},${lum + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  return canvas;
}
