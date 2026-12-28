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
const ATLAS_HEIGHT = 768;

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

    const grad = ctx.createLinearGradient(x0, y0, x0, y0 + cellH);
    grad.addColorStop(0, "rgba(255,255,255,0.06)");
    grad.addColorStop(0.5, "rgba(255,255,255,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.06)");
    ctx.fillStyle = grad;
    ctx.fillRect(x0 + 4, y0 + 4, cellW - 8, cellH - 8);

    ctx.fillStyle = legendHex;
    ctx.textBaseline = "middle";

    if (key.code === "Space") {
      ctx.globalAlpha = 0.25;
      ctx.fillRect(x0 + cellW * 0.36, y0 + cellH * 0.56, cellW * 0.28, 3);
      ctx.globalAlpha = 1;
      continue;
    }

    if (key.shiftLabel) {
      ctx.save();
      ctx.translate(x0 + cellW * 0.22, y0 + cellH * 0.5);
      ctx.scale(1 / Math.max(1, key.widthU), 1);
      ctx.textAlign = "left";
      ctx.font = "600 25px system-ui, -apple-system, sans-serif";
      ctx.fillText(key.shiftLabel, 0, -cellH * 0.16);
      ctx.font = "600 29px system-ui, -apple-system, sans-serif";
      ctx.fillText(key.label, 0, cellH * 0.16);
      ctx.restore();
    } else if (key.label.length === 1) {
      ctx.textAlign = "center";
      ctx.font = "600 38px system-ui, -apple-system, sans-serif";
      ctx.fillText(key.label, x0 + cellW * 0.5, y0 + cellH * 0.48);
      if (key.code === "KeyF" || key.code === "KeyJ") {
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x0 + cellW * 0.38, y0 + cellH * 0.78, cellW * 0.24, 3);
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.save();
      ctx.translate(x0 + cellW * 0.5, y0 + cellH * 0.5);
      ctx.scale(1 / Math.max(1, key.widthU), 1);
      ctx.textAlign = "center";
      const size = key.label.length >= 4 ? 22 : 24;
      ctx.font = `700 ${size}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(key.label, 0, 0);
      ctx.restore();
    }
  }

  return canvas;
}

export function renderPcbTextureCanvas(
  existing?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = "#162d24";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(62, 134, 98, 0.32)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * h;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(w - 24, y);
    ctx.stroke();
  }

  const pcbW = BOARD_DIMS.widthWorld - 0.14;
  const pcbD = BOARD_DIMS.depthWorld - 0.15;
  const toU = (wx: number) => (wx / pcbW + 0.5) * w;
  const toV = (wz: number) => (wz / pcbD + 0.5) * h;

  ctx.strokeStyle = "#08120e";
  ctx.lineWidth = 5;
  for (let row = 0; row < 5; row++) {
    const y = ((row + 1.12) / 6.25) * h;
    ctx.beginPath();
    ctx.moveTo(54, y);
    ctx.lineTo(w - 54, y);
    ctx.stroke();
  }

  for (const key of KEYS_82) {
    const cx = toU(key.worldX);
    const cy = toV(key.worldZ);

    ctx.strokeStyle = "rgba(218, 178, 92, 0.35)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy - 10);
    ctx.lineTo(cx - 28, cy);
    ctx.lineTo(cx - 28, cy + 20);
    ctx.stroke();

    ctx.fillStyle = "#0e1d17";
    ctx.fillRect(cx - 20, cy - 12, 40, 24);

    ctx.fillStyle = "#d9b462";
    ctx.beginPath();
    ctx.arc(cx - 12, cy - 5, 4.5, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy + 3, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#101715";
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#cfa957";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = "#f2f5f7";
    ctx.fillRect(cx - 10, cy + 16, 20, 9);
    ctx.strokeStyle = "#d9b462";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - 10, cy + 16, 20, 9);

    ctx.strokeStyle = "#08120e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy - 18);
    ctx.lineTo(cx - 26, cy + 14);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(232, 242, 236, 0.72)";
  ctx.font = "700 18px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "left";
  ctx.fillText("MCHOSE G75 PRO · 1.2MM PER-KEY FLEX-CUT PCB", 52, h - 24);
  ctx.textAlign = "right";
  ctx.fillText("SOUTH-FACING RGB · 3/5-PIN HOT-SWAP", w - 52, h - 24);

  return canvas;
}

export function renderBatteryPackCanvas(
  existing?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement("canvas");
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

export function renderFoamTextureCanvas(
  existing?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement("canvas");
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

  ctx.fillStyle = "#1f2227";
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 15; col++) {
      const x = 18 + col * 32;
      const y = 18 + row * 38;
      ctx.fillRect(x, y, 16, 16);
    }
  }

  return canvas;
}
