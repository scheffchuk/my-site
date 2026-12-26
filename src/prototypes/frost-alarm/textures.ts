import {
  BIG,
  BIG_BARS,
  CELL,
  COLS,
  DOTS,
  FINISH_PALETTES,
  GX,
  GY,
  HOURS,
  MINUS_POINTS,
  PITCH,
  ROWS,
  SEGMENT_SETS,
  SLANT_RAD,
  SMALL,
  SMALL_BARS,
  deriveLcdMetrics,
  rowOf,
  type DigitSize,
  type PolyPoint,
} from "./data";
import { BACK_LAYOUT } from "./geometry";
import type { FrostAlarmFinishId, LcdDisplayState } from "./types";

const FACE_W = 1080;
const FACE_H = 1080;
const BEZEL_W = 1008;
const BEZEL_H = 656;
const LCD_W = 920;
const LCD_H = 540;
const WELL_W = 512;
const WELL_H = 216;
const SPEC_W = 816;
const SPEC_H = 308;

function resolveMichromaFamily(fontFamily?: string): string {
  return fontFamily && fontFamily.trim().length > 0
    ? fontFamily
    : '"Michroma", sans-serif';
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  trackingPx: number,
  align: "left" | "center" = "left",
) {
  const chars = [...text];
  if (chars.length === 0) return;

  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) +
    trackingPx * Math.max(0, chars.length - 1);

  let cursorX = align === "center" ? x - totalWidth / 2 : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, cursorX, y);
    cursorX += widths[i]! + trackingPx;
  }
}

function addSubtleGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alpha: number,
  seedStart = 7,
) {
  const tile = document.createElement("canvas");
  tile.width = 180;
  tile.height = 180;
  const tctx = tile.getContext("2d");
  if (!tctx) return;
  const img = tctx.createImageData(180, 180);
  const data = img.data;
  let s = seedStart >>> 0;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const n = (s >>> 24) / 255;
    const hi = n > 0.5 ? 255 : 22;
    data[i] = hi;
    data[i + 1] = hi;
    data[i + 2] = hi;
    data[i + 3] = Math.round(Math.abs(n - 0.5) * 2 * alpha * 255);
  }
  tctx.putImageData(img, 0, 0);
  const pattern = ctx.createPattern(tile, "repeat");
  if (pattern) {
    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

export function renderFaceplateCanvas(
  target?: HTMLCanvasElement,
  fontFamily?: string,
  finish: FrostAlarmFinishId = "braun-yellow",
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = FACE_W;
  canvas.height = FACE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const font = resolveMichromaFamily(fontFamily);
  const palette = FINISH_PALETTES[finish];

  const grad = ctx.createLinearGradient(0, 0, 38, FACE_H);
  grad.addColorStop(0, palette.faceStops[0]);
  grad.addColorStop(0.46, palette.faceStops[1]);
  grad.addColorStop(1, palette.faceStops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FACE_W, FACE_H);

  addSubtleGrain(ctx, FACE_W, FACE_H, 0.045, 7);

  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = palette.lipShadow;
  strokeRoundedRect(ctx, 34, 34, 1012, 660, 26);
  ctx.strokeStyle = palette.lipHighlight;
  strokeRoundedRect(ctx, 36, 38, 1008, 656, 26);

  ctx.strokeStyle = palette.lipShadow;
  strokeRoundedRect(ctx, 486, 748, 516, 220, 24);
  ctx.strokeStyle = palette.lipHighlight;
  strokeRoundedRect(ctx, 488, 752, 512, 216, 24);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = palette.inkHex;
  ctx.textBaseline = "top";
  ctx.font = `400 54px ${font}`;
  drawSpacedText(ctx, "FROST", 78, 788, 2.2, "left");
  drawSpacedText(ctx, "ALARM", 78, 860, 2.2, "left");

  ctx.font = `400 26px ${font}`;
  drawSpacedText(ctx, "OFF", 624, 996, 5.2, "center");
  drawSpacedText(ctx, "ON", 864, 996, 5.2, "center");
  ctx.restore();

  return canvas;
}

export function renderBezelCanvas(
  target?: HTMLCanvasElement,
  fontFamily?: string,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = BEZEL_W;
  canvas.height = BEZEL_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const font = resolveMichromaFamily(fontFamily);

  const grad = ctx.createLinearGradient(0, 0, 0, BEZEL_H);
  grad.addColorStop(0, "#1d1d1f");
  grad.addColorStop(0.3, "#111112");
  grad.addColorStop(1, "#0b0b0c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BEZEL_W, BEZEL_H);

  const rimGrad = ctx.createLinearGradient(0, 0, 0, 14);
  rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.09)");
  rimGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, BEZEL_W, 14);

  ctx.save();
  ctx.fillStyle = "#e9e6da";
  ctx.textBaseline = "top";
  ctx.font = `400 21px ${font}`;
  drawSpacedText(ctx, "OUTDOOR", 46, 17, 4.2, "left");

  ctx.font = `400 21px ${font}`;
  HOURS.forEach((hour, i) => {
    const cx = 452 + i * 120;
    ctx.fillRect(cx - 1, 608, 2, 10);
    drawSpacedText(ctx, hour, cx, 622, 1.26, "center");
  });
  ctx.restore();

  return canvas;
}

export function renderSwitchWellCanvas(
  target?: HTMLCanvasElement,
  finish: FrostAlarmFinishId = "braun-yellow",
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = WELL_W;
  canvas.height = WELL_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const palette = FINISH_PALETTES[finish];

  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, WELL_W, WELL_H);

  ctx.fillStyle = palette.signalHex;
  ctx.fillRect(22, 22, 222, 172);
  ctx.fillStyle = "#1a1a1b";
  ctx.fillRect(244, 22, 246, 172);

  ctx.save();
  ctx.translate(106, 68);
  ctx.scale(62 / 28, 82 / 37);
  ctx.fillStyle = palette.signalBellHex;
  const bellBody = new Path2D(
    "M14 1a2.8 2.8 0 0 1 2.8 2.8v1a9.6 9.6 0 0 1 6.8 9.2v8.4l3.7 4.9v2.6H.7v-2.6l3.7-4.9V14a9.6 9.6 0 0 1 6.8-9.2v-1A2.8 2.8 0 0 1 14 1Z",
  );
  const bellClapper = new Path2D("M9.5 31.6h9a4.5 4.5 0 0 1-9 0Z");
  ctx.fill(bellBody);
  ctx.fill(bellClapper);
  ctx.restore();

  const topShadow = ctx.createLinearGradient(0, 16, 0, 62);
  topShadow.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  topShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topShadow;
  ctx.fillRect(16, 16, WELL_W - 32, 46);

  const leftShadow = ctx.createLinearGradient(16, 0, 48, 0);
  leftShadow.addColorStop(0, "rgba(0, 0, 0, 0.52)");
  leftShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = leftShadow;
  ctx.fillRect(16, 16, 32, WELL_H - 32);

  const rightShadow = ctx.createLinearGradient(WELL_W - 16, 0, WELL_W - 48, 0);
  rightShadow.addColorStop(0, "rgba(0, 0, 0, 0.42)");
  rightShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rightShadow;
  ctx.fillRect(WELL_W - 48, 16, 32, WELL_H - 32);

  const botShadow = ctx.createLinearGradient(0, WELL_H - 16, 0, WELL_H - 42);
  botShadow.addColorStop(0, "rgba(0, 0, 0, 0.38)");
  botShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = botShadow;
  ctx.fillRect(16, WELL_H - 42, WELL_W - 32, 26);

  return canvas;
}

/** Albedo texture for the molded ABS rear casing & separate 3D battery cover door. */
export function renderBackplateCanvas(
  target?: HTMLCanvasElement,
  fontFamily?: string,
  finish: FrostAlarmFinishId = "braun-yellow",
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = FACE_W;
  canvas.height = FACE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const font = resolveMichromaFamily(fontFamily);
  const palette = FINISH_PALETTES[finish];

  const grad = ctx.createLinearGradient(0, 0, 24, FACE_H);
  grad.addColorStop(0, palette.backStops[0]);
  grad.addColorStop(0.55, palette.backStops[1]);
  grad.addColorStop(1, palette.backStops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FACE_W, FACE_H);

  addSubtleGrain(ctx, FACE_W, FACE_H, 0.05, 23);

  const { spec, vent, battery, screws } = BACK_LAYOUT;

  // Soft molded contact AO rings around the recessed spec plate, louver bay, and battery bay
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = palette.lipShadow;
  strokeRoundedRect(
    ctx,
    spec.x0 * 2 - 2,
    spec.y0 * 2 - 2,
    (spec.x1 - spec.x0) * 2 + 4,
    (spec.y1 - spec.y0) * 2 + 4,
    12,
  );
  strokeRoundedRect(
    ctx,
    vent.x0 * 2 - 2,
    vent.y0 * 2 - 2,
    (vent.x1 - vent.x0) * 2 + 4,
    (vent.y1 - vent.y0) * 2 + 4,
    10,
  );
  strokeRoundedRect(
    ctx,
    battery.x0 * 2 - 2,
    battery.y0 * 2 - 2,
    (battery.x1 - battery.x0) * 2 + 4,
    (battery.y1 - battery.y0) * 2 + 4,
    18,
  );

  // Countersink screw boss shadow rings behind the 4 metallic 3D screw domes
  for (const [bx, by] of screws) {
    const sx = bx * 2;
    const sy = by * 2;
    const wellGrad = ctx.createRadialGradient(sx, sy, 14, sx, sy, 28);
    wellGrad.addColorStop(0, "rgba(0, 0, 0, 0.72)");
    wellGrad.addColorStop(0.7, "rgba(0, 0, 0, 0.36)");
    wellGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = wellGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Molded battery cover markings ("OPEN" triangle + "2X AA 1.5V" debossed text)
  const batCx = battery.x0 + battery.x1;
  ctx.fillStyle = palette.inkHex;
  ctx.globalAlpha = 0.56;
  // Small downward slide-open indicator below the 4 physical 3D thumb grip ribs
  const triY = (battery.y0 + 74) * 2;
  ctx.beginPath();
  ctx.moveTo(batCx - 12, triY);
  ctx.lineTo(batCx + 12, triY);
  ctx.lineTo(batCx, triY + 14);
  ctx.closePath();
  ctx.fill();

  ctx.textBaseline = "top";
  ctx.font = `400 20px ${font}`;
  drawSpacedText(ctx, "2X AA  1.5V", batCx, 824, 3.0, "center");
  ctx.font = `400 14px ${font}`;
  ctx.globalAlpha = 0.42;
  drawSpacedText(ctx, "SLIDE TO OPEN", batCx, 862, 2.4, "center");
  ctx.globalAlpha = 1;
  ctx.restore();

  return canvas;
}

/** Tangent-space height/bump map for the molded rear ABS casing & debossed battery cover markings. */
export function renderBackplateBumpCanvas(
  target?: HTMLCanvasElement,
  fontFamily?: string,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = FACE_W;
  canvas.height = FACE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const font = resolveMichromaFamily(fontFamily);

  // Neutral mid-height
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, FACE_W, FACE_H);

  // Recessed countersink rings around corner screws
  const { battery, screws } = BACK_LAYOUT;
  for (const [bx, by] of screws) {
    const sx = bx * 2;
    const sy = by * 2;
    const g = ctx.createRadialGradient(sx, sy, 12, sx, sy, 28);
    g.addColorStop(0, "#242424");
    g.addColorStop(0.75, "#484848");
    g.addColorStop(1, "#808080");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Debossed slide-open arrow and "2X AA 1.5V" engraved into the battery cover mold
  const batCx = battery.x0 + battery.x1;
  ctx.save();
  ctx.fillStyle = "#484848";
  const triY = (battery.y0 + 74) * 2;
  ctx.beginPath();
  ctx.moveTo(batCx - 12, triY);
  ctx.lineTo(batCx + 12, triY);
  ctx.lineTo(batCx, triY + 14);
  ctx.closePath();
  ctx.fill();

  ctx.textBaseline = "top";
  ctx.font = `400 20px ${font}`;
  drawSpacedText(ctx, "2X AA  1.5V", batCx, 824, 3.0, "center");
  ctx.font = `400 14px ${font}`;
  drawSpacedText(ctx, "SLIDE TO OPEN", batCx, 862, 2.4, "center");
  ctx.restore();

  return canvas;
}

/** Albedo texture for the recessed satin-anodized aluminum technical specification plate. */
export function renderBackSpecPlateCanvas(
  target?: HTMLCanvasElement,
  fontFamily?: string,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = SPEC_W;
  canvas.height = SPEC_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const font = resolveMichromaFamily(fontFamily);

  // Brushed dark anodized aluminum base
  const grad = ctx.createLinearGradient(0, 0, SPEC_W, SPEC_H);
  grad.addColorStop(0, "#1c1d20");
  grad.addColorStop(0.45, "#151619");
  grad.addColorStop(1, "#101114");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SPEC_W, SPEC_H);

  // Fine horizontal brushed aluminum streaks
  let s = 1337;
  for (let y = 0; y < SPEC_H; y += 2) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = ((s >>> 24) / 255 - 0.5) * 14;
    ctx.fillStyle =
      v > 0
        ? `rgba(255, 255, 255, ${(v / 255).toFixed(4)})`
        : `rgba(0, 0, 0, ${(-v / 255).toFixed(4)})`;
    ctx.fillRect(0, y, SPEC_W, 2);
  }

  // Crisp inner anodized hairline frame
  ctx.strokeStyle = "rgba(233, 230, 218, 0.16)";
  ctx.lineWidth = 2;
  strokeRoundedRect(ctx, 14, 14, SPEC_W - 28, SPEC_H - 28, 10);

  // Subtle machined rim shadow around the true 3D keyhole cutout (geometry itself forms the hole)
  const kx = SPEC_W / 2;
  ctx.save();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(kx, 106, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Laser-etched industrial plate typography
  ctx.save();
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ece9de";
  ctx.font = `400 26px ${font}`;
  drawSpacedText(ctx, "FR-34 FROST MONITOR", 42, 162, 4.0, "left");

  ctx.fillStyle = "rgba(233, 230, 218, 0.72)";
  ctx.font = `400 16px ${font}`;
  drawSpacedText(ctx, "OUTDOOR THERMISTOR  -40..120 F", 42, 212, 2.2, "left");
  drawSpacedText(ctx, "ALARM THRESHOLD  34.0 F  DC 3V", 42, 246, 2.2, "left");

  // Subtle right-aligned serial & ingress rating
  ctx.fillStyle = "rgba(233, 230, 218, 0.48)";
  ctx.font = `400 13px ${font}`;
  drawSpacedText(ctx, "IP54", SPEC_W - 96, 36, 2.2, "left");
  drawSpacedText(ctx, "S/N 26-0481", SPEC_W - 188, 250, 1.8, "left");
  ctx.restore();

  // Subtle ambient shadow along top edge of recessed plate
  const topAo = ctx.createLinearGradient(0, 0, 0, 22);
  topAo.addColorStop(0, "rgba(0, 0, 0, 0.55)");
  topAo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topAo;
  ctx.fillRect(0, 0, SPEC_W, 22);

  return canvas;
}

/** Bump/height map for the anodized aluminum spec plate (brushed metal + keyhole bevel + etched text). */
export function renderBackSpecBumpCanvas(
  target?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = SPEC_W;
  canvas.height = SPEC_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, SPEC_W, SPEC_H);

  // Horizontal brushed aluminum grain
  let s = 4242;
  for (let y = 0; y < SPEC_H; y += 2) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const g = Math.round(118 + ((s >>> 24) / 255) * 20);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(0, y, SPEC_W, 2);
  }

  return canvas;
}

/** Top half: dark perforated thermistor mesh; bottom half: pitch-black matte cavity interior (keyhole + seams). */
export function renderVentMeshCanvas(
  target?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#08090a";
  ctx.fillRect(0, 0, 256, 128);

  // Fine perforated thermistor dust mesh (top half)
  ctx.fillStyle = "#16181a";
  for (let y = 4; y < 124; y += 8) {
    for (let x = 4; x < 256; x += 8) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  // Deep matte-black interior cavity wall (bottom half: keyhole recess & battery seam)
  ctx.fillStyle = "#030304";
  ctx.fillRect(0, 128, 256, 128);
  return canvas;
}

/** Machined metallic Phillips screw head albedo + bump maps. */
export function renderScrewHeadCanvases(): {
  albedo: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 128;
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext("2d");

  const bump = document.createElement("canvas");
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext("2d");

  if (actx) {
    const grad = actx.createRadialGradient(54, 52, 6, 64, 64, 62);
    grad.addColorStop(0, "#75787e");
    grad.addColorStop(0.55, "#4c4f55");
    grad.addColorStop(0.9, "#2d2f33");
    grad.addColorStop(1, "#18191b");
    actx.fillStyle = grad;
    actx.fillRect(0, 0, size, size);

    // Dark recessed Phillips cross drive
    actx.fillStyle = "#0b0c0d";
    actx.fillRect(56, 26, 16, 76);
    actx.fillRect(26, 56, 76, 16);
  }

  if (bctx) {
    bctx.fillStyle = "#969696";
    bctx.fillRect(0, 0, size, size);
    bctx.fillStyle = "#141414";
    bctx.fillRect(56, 26, 16, 76);
    bctx.fillRect(26, 56, 76, 16);
  }

  return { albedo, bump };
}

export function createFlatBumpCanvas(size = 16): HTMLCanvasElement {
  return createSolidColorCanvas("#808080", size);
}

function fillPolygon(
  ctx: CanvasRenderingContext2D,
  points: readonly PolyPoint[],
) {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i]![0], points[i]![1]);
  }
  ctx.closePath();
  ctx.fill();
}

function drawDigit(
  ctx: CanvasRenderingContext2D,
  ch: string,
  x: number,
  y: number,
  size: DigitSize,
  drawLit: boolean,
) {
  const lit = SEGMENT_SETS[ch];
  const shapes = size === BIG ? BIG_BARS : SMALL_BARS;
  const skew = Math.tan(SLANT_RAD);

  ctx.save();
  ctx.translate(x, y + size.H);
  ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.translate(0, -size.H);

  for (const [key, points] of Object.entries(shapes)) {
    const isOn = lit ? lit.has(key) : false;
    if (isOn === drawLit) {
      fillPolygon(ctx, points);
    }
  }
  ctx.restore();
}

function drawPoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  on: boolean,
  drawLit: boolean,
) {
  if (on !== drawLit) return;
  ctx.fillRect(x - r, y - r * 2, r * 2, r * 2);
}

interface LcdPaths {
  bellBody: Path2D;
  bellClapper: Path2D;
  fGlyph: Path2D;
  cGlyph: Path2D;
}

let cachedLcdPaths: LcdPaths | null = null;

function getLcdPaths(): LcdPaths {
  if (!cachedLcdPaths) {
    cachedLcdPaths = {
      bellBody: new Path2D(
        "M30 220.5a2.6 2.6 0 0 1 2.6 2.6v.9a9 9 0 0 1 6.4 8.6v7.9l3.5 4.6v2.4h-25v-2.4l3.5-4.6v-7.9a9 9 0 0 1 6.4-8.6v-.9a2.6 2.6 0 0 1 2.6-2.6Z",
      ),
      bellClapper: new Path2D("M25.8 250h8.4a4.2 4.2 0 0 1-8.4 0Z"),
      fGlyph: new Path2D("M422 54V21.5H444.5M422 36H440"),
      cGlyph: new Path2D("M444.5 21.5H422V54H444.5"),
    };
  }
  return cachedLcdPaths;
}

function drawLcdLayer(
  ctx: CanvasRenderingContext2D,
  state: LcdDisplayState,
  drawLit: boolean,
) {
  const paths = getLcdPaths();
  const {
    curveF,
    nowColumn,
    alarmRow,
    crossing,
    readout,
    bell,
    lineCols,
    marker,
    pointOn,
    big,
    outdoorNegative,
    lowChars,
    beat,
    unit,
  } = deriveLcdMetrics(state);

  if (outdoorNegative === drawLit) {
    ctx.save();
    ctx.translate(0, 154);
    ctx.transform(1, 0, Math.tan(SLANT_RAD), 1, 0, 0);
    ctx.translate(0, -154);
    fillPolygon(ctx, MINUS_POINTS);
    ctx.restore();
  }

  drawDigit(ctx, big[0]!, 64, 14, BIG, drawLit);
  drawDigit(ctx, big[1]!, 166, 14, BIG, drawLit);
  drawPoint(ctx, 266, 154, 8.5, true, drawLit);
  drawDigit(ctx, big[3]!, 286, 14, BIG, drawLit);

  if (drawLit) {
    ctx.save();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(403, 23.5, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.stroke(unit === "C" ? paths.cGlyph : paths.fGlyph);
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(396, 128);
    ctx.lineTo(444, 128);
    ctx.lineTo(420, 154);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(420, 94);
    ctx.lineTo(444, 120);
    ctx.lineTo(396, 120);
    ctx.closePath();
    ctx.fill();
  }

  if (drawLit) {
    const pitch = 2.3;
    const s = pitch * 0.86;
    [..."LOW"].forEach((ch, i) => {
      const glyph = DOTS[ch];
      if (!glyph) return;
      glyph.forEach((row, r) => {
        [...row].forEach((cellChar, c) => {
          if (cellChar === "#") {
            ctx.fillRect(16 + (i * 6 + c) * pitch, 187 + r * pitch, s, s);
          }
        });
      });
    });
  }
  drawDigit(ctx, lowChars[0], 64, 176, SMALL, drawLit);
  drawDigit(ctx, lowChars[1], 98, 176, SMALL, drawLit);
  drawPoint(ctx, 126.5, 212, 2.5, true, drawLit);
  drawDigit(ctx, lowChars[2], 132, 176, SMALL, drawLit);

  if (bell === drawLit) {
    ctx.fill(paths.bellBody);
    ctx.fill(paths.bellClapper);
  }
  drawDigit(ctx, readout[0], 64, 220, SMALL, drawLit);
  drawDigit(ctx, readout[1], 98, 220, SMALL, drawLit);
  drawPoint(ctx, 126.5, 256, 2.5, pointOn, drawLit);
  drawDigit(ctx, readout[2], 132, 220, SMALL, drawLit);

  if (drawLit) {
    for (let c = 0; c < COLS; c++) {
      const top = rowOf(curveF[c]!, state.tempOffset);
      const solid = c < nowColumn || (c === nowColumn && beat);
      for (let r = 0; r < ROWS; r++) {
        let on = solid ? r <= top : r === top;
        if (r === alarmRow && c < lineCols && c % 2 === 0) {
          on = solid ? !on : true;
        }
        if (on) {
          ctx.fillRect(GX + c * PITCH, GY + (ROWS - 1 - r) * PITCH, CELL, CELL);
        }
      }
    }
    if (marker && crossing >= 0) {
      const r = Math.min(ROWS - 3, alarmRow + 2);
      const paintCell = (col: number, row: number) => {
        if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;
        ctx.fillRect(
          GX + col * PITCH,
          GY + (ROWS - 1 - row) * PITCH,
          CELL,
          CELL,
        );
      };
      paintCell(crossing, r);
      paintCell(crossing - 1, r + 1);
      paintCell(crossing, r + 1);
      paintCell(crossing + 1, r + 1);
      for (let k = -2; k <= 2; k++) {
        paintCell(crossing + k, r + 2);
      }
    }
  }
}

export function renderLcdCanvas(
  state: LcdDisplayState,
  target?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  if (canvas.width !== LCD_W || canvas.height !== LCD_H) {
    canvas.width = LCD_W;
    canvas.height = LCD_H;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const grad = ctx.createRadialGradient(
    LCD_W * 0.18,
    0,
    10,
    LCD_W * 0.42,
    LCD_H * 0.45,
    LCD_W * 1.05,
  );
  grad.addColorStop(0, "#bcc4ad");
  grad.addColorStop(0.48, "#aab39b");
  grad.addColorStop(1, "#9aa48b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LCD_W, LCD_H);

  const topInset = ctx.createLinearGradient(0, 0, 0, 26);
  topInset.addColorStop(0, "rgba(43, 51, 32, 0.42)");
  topInset.addColorStop(1, "rgba(43, 51, 32, 0)");
  ctx.fillStyle = topInset;
  ctx.fillRect(0, 0, LCD_W, 26);

  const leftInset = ctx.createLinearGradient(0, 0, 20, 0);
  leftInset.addColorStop(0, "rgba(43, 51, 32, 0.28)");
  leftInset.addColorStop(1, "rgba(43, 51, 32, 0)");
  ctx.fillStyle = leftInset;
  ctx.fillRect(0, 0, 20, LCD_H);

  ctx.save();
  ctx.scale(2, 2);

  ctx.fillStyle = "rgba(27, 32, 22, 0.075)";
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      ctx.fillRect(GX + c * PITCH, GY + (ROWS - 1 - r) * PITCH, CELL, CELL);
    }
  }

  ctx.fillStyle = "rgba(27, 32, 22, 0.065)";
  ctx.strokeStyle = "rgba(27, 32, 22, 0.065)";
  drawLcdLayer(ctx, state, false);

  ctx.save();
  ctx.translate(1.4, 2.0);
  ctx.fillStyle = "rgba(27, 32, 22, 0.22)";
  ctx.strokeStyle = "rgba(27, 32, 22, 0.22)";
  drawLcdLayer(ctx, state, true);
  ctx.restore();

  ctx.fillStyle = "#1b2016";
  ctx.strokeStyle = "#1b2016";
  drawLcdLayer(ctx, state, true);

  ctx.restore();

  ctx.strokeStyle = "rgba(32, 38, 26, 0.42)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, LCD_W - 2, LCD_H - 2);

  return canvas;
}

export function createSolidColorCanvas(
  hex: string,
  size = 16,
  target?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, size, size);
  }
  return canvas;
}
