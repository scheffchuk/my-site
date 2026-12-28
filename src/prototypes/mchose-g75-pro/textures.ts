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
        ctx.globalAlpha = 0.52;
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

  ctx.fillStyle = "#f2f4f7";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(180, 190, 202, 0.52)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * h;
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(w - 20, y);
    ctx.stroke();
  }
  for (let i = 0; i < 36; i++) {
    const x = (i / 36) * w;
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, h - 20);
    ctx.stroke();
  }

  const pcbW = BOARD_DIMS.widthWorld - 0.16;
  const pcbD = BOARD_DIMS.depthWorld - 0.16;
  const toU = (wx: number) => ((wx - 0.012) / pcbW + 0.5) * w;
  const toV = (wz: number) => (wz / pcbD + 0.5) * h;

  ctx.strokeStyle = "#181d24";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (let row = 0; row < 5; row++) {
    const y = ((row + 1.12) / 6.22) * h;
    ctx.beginPath();
    ctx.moveTo(46, y);
    ctx.lineTo(w - 46, y);
    ctx.stroke();
  }

  for (const key of KEYS_82) {
    const cx = toU(key.worldX);
    const cy = toV(key.worldZ);

    ctx.strokeStyle = "#161b21";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy - 22);
    ctx.lineTo(cx - 28, cy + 20);
    ctx.moveTo(cx - 22, cy - 26);
    ctx.lineTo(cx + 22, cy - 26);
    ctx.stroke();

    ctx.fillStyle = "#1a1f26";
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d1aa52";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#22272f";
    ctx.beginPath();
    ctx.arc(cx - 17, cy, 3.8, 0, Math.PI * 2);
    ctx.arc(cx + 17, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#d1aa52";
    ctx.beginPath();
    ctx.arc(cx - 10, cy - 11, 4.4, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy - 7, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#161a20";
    ctx.beginPath();
    ctx.arc(cx - 10, cy - 11, 2, 0, Math.PI * 2);
    ctx.arc(cx + 12, cy - 7, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#d9dee6";
    ctx.fillRect(cx - 11, cy + 16, 22, 10);
    ctx.strokeStyle = "#c9a554";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(cx - 11, cy + 16, 22, 10);

    ctx.fillStyle = "#6c7684";
    ctx.font = "600 9px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`K${key.index + 1}`, cx, cy - 15);
  }

  ctx.fillStyle = "#232830";
  ctx.fillRect(w * 0.45, h * 0.85, 68, 42);
  ctx.strokeStyle = "#b8c0cc";
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.45, h * 0.85, 68, 42);

  ctx.fillStyle = "#36404d";
  ctx.font = "700 16px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "left";
  ctx.fillText("MCHOSE G75 PRO · 1.2MM PER-KEY FLEX-CUT PCBA", 48, h - 18);
  ctx.textAlign = "right";
  ctx.fillText("SOUTH-FACING RGB · 5-PIN HOT-SWAP", w - 48, h - 18);

  return canvas;
}

export function renderBatteryPackCanvas(
  colorwayId: ColorwayId,
  existing?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = existing ?? document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const palette = COLORWAYS[colorwayId];
  const isDarkCase = Boolean(palette.sidePrinted);

  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, "#cfd6df");
  grad.addColorStop(0.5, "#e5eaf1");
  grad.addColorStop(1, "#bdc6d2");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  for (const offset of [0, 512]) {
    ctx.strokeStyle = "rgba(40, 48, 60, 0.28)";
    ctx.lineWidth = 6;
    ctx.strokeRect(offset + 20, 20, 472, 472);

    ctx.fillStyle = "rgba(24, 28, 34, 0.86)";
    ctx.fillRect(offset + 20, 74, 472, 22);
    ctx.fillRect(offset + 20, 416, 472, 22);

    ctx.fillStyle = "#242b35";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 38px system-ui, -apple-system, sans-serif";
    ctx.fillText("MCHOSE", offset + 256, 178);
    ctx.font = "700 46px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText("4000 mAh", offset + 256, 250);
    ctx.font = "600 22px ui-monospace, SFMono-Regular, monospace";
    ctx.fillStyle = "#475261";
    ctx.fillText("3.7V · 14.8Wh · Li-Polymer", offset + 256, 308);
    ctx.fillText("DUAL-CELL 8000mAh SYSTEM", offset + 256, 354);
  }

  ctx.fillStyle = palette.caseBottom;
  ctx.fillRect(0, 512, 512, 512);
  const seamInk = isDarkCase
    ? "rgba(6, 8, 10, 0.92)"
    : "rgba(70, 78, 88, 0.34)";
  const rearInk = isDarkCase ? "#e8edf2" : "#3a424d";
  ctx.strokeStyle = seamInk;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(18, 534, 476, 212, 16);
  ctx.stroke();

  ctx.fillStyle = rearInk;
  ctx.strokeStyle = rearInk;
  ctx.textBaseline = "middle";

  ctx.beginPath();
  ctx.moveTo(114, 594);
  ctx.lineTo(126, 594);
  ctx.lineTo(120, 605);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = "center";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("PRESS", 120, 634);

  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(92, 656, 56, 24, 5);
  ctx.stroke();
  ctx.font = "700 17px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText("2.4G", 120, 669);

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(176, 588);
  ctx.lineTo(176, 690);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = "700 44px system-ui, -apple-system, sans-serif";
  ctx.fillText("MCHOSE", 198, 642);

  ctx.fillStyle = palette.caseTop;
  ctx.fillRect(512, 512, 512, 512);
  ctx.strokeStyle = seamInk;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(528, 520, 480, 496, 16);
  ctx.stroke();

  const modeInk = isDarkCase ? "#f2f5f8" : "#303742";
  ctx.strokeStyle = modeInk;
  ctx.fillStyle = modeInk;
  ctx.lineCap = "round";

  const cx = 768;

  ctx.save();
  ctx.translate(cx, 622);
  ctx.scale(2.9, 0.52);
  for (const r of [24, 46, 68]) {
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(0, 24, r, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 24, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, 774);
  ctx.scale(2.9, 0.52);
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-48, -32);
  ctx.lineTo(36, -32);
  ctx.arc(36, -16, 16, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.lineTo(-36, 0);
  ctx.arc(-36, 16, 16, -Math.PI * 0.5, Math.PI * 0.5, true);
  ctx.lineTo(48, 32);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-54, -32, 8, 0, Math.PI * 2);
  ctx.arc(54, 32, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, 924);
  ctx.scale(2.9, 0.52);
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.roundRect(-42, -42, 84, 84, 14);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 58px system-ui, -apple-system, sans-serif";
  ctx.fillText("B", 0, 2);
  ctx.restore();

  return canvas;
}

export function renderFoamTextureCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const foamW = BOARD_DIMS.widthWorld - 0.16;
  const foamD = BOARD_DIMS.depthWorld - 0.16;
  const toU = (wx: number) => ((wx - 0.012) / foamW + 0.5) * 1024;
  const toV = (wz: number) => (wz / foamD + 0.5) * 512;

  ctx.fillStyle = "#dde3ea";
  ctx.fillRect(0, 0, 1024, 512);
  for (const key of KEYS_82) {
    const cx = toU(key.worldX);
    const cy = toV(key.worldZ);
    ctx.strokeStyle = "rgba(92, 104, 118, 0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 20, cy - 20, 40, 40);
    ctx.fillStyle = "#5c6673";
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - 10, cy - 7, 3, 0, Math.PI * 2);
    ctx.arc(cx + 11, cy - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}
