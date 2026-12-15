#!/usr/bin/env node
/**
 * Automated multi-angle + close-up visual QA runner for Hunter's Dream.
 *
 * Captures 4 wide angles + 6 close-ups against a running local server and
 * stitches them into a labeled 2x5 contact sheet (`contact-sheet.png`).
 *
 * Usage:
 *   node scripts/hunters-dream/qa-shots.mjs [--url http://localhost:3000/en/skill-hunter/hunters-dream] [--out <dir>] [--preset balanced|high]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const baseUrl = flag(
  "url",
  "http://localhost:3000/en/skill-hunter/hunters-dream",
);
const outDir = path.resolve(flag("out", ".qa-shots/hunters-dream"));
const preset = flag("preset", "balanced");
const only = flag("only", "");
const session = `hd-qa-${Date.now().toString(36)}`;

const SHOTS = [
  // 4 Wide Angles
  { id: "01-wide-doll", label: "01 Wide · The Doll & Moon", view: 1 },
  { id: "02-wide-workshop", label: "02 Wide · Workshop Interior", view: 0 },
  { id: "03-wide-field", label: "03 Wide · Flower Field", view: 2 },
  { id: "04-wide-overlook", label: "04 Wide · Graveyard Overlook", view: 3 },
  // 6 Close-Up QA Angles
  {
    id: "05-closeup-workshop-facade",
    label: "05 Close-Up · Workshop Facade & Windows",
    pos: [-6.4, 45.6, -2.4],
    target: [0.6, 46.8, -10.5],
    fov: 54,
  },
  {
    id: "06-closeup-hearth",
    label: "06 Close-Up · Workshop Fireplace Hearth",
    pos: [1.6, 44.55, -16.9],
    target: [4.85, 44.15, -18.38],
    fov: 52,
  },
  {
    id: "07-closeup-doll-lantern",
    label: "07 Close-Up · The Doll & Lantern",
    pos: [-10.8, 40.95, -0.6],
    target: [-7.2, 40.45, -3.5],
    fov: 48,
  },
  {
    id: "08-closeup-bath-mist",
    label: "08 Close-Up · Messenger Bath & Hollow Mist",
    pos: [-13.6, 39.7, -3.8],
    target: [-9.9, 38.4, -10.8],
    fov: 54,
  },
  {
    id: "09-closeup-flowers-cobble",
    label: "09 Close-Up · Flowers, Roots & Cobble Curb",
    pos: [-16.0, 39.25, 5.2],
    target: [-14.2, 38.35, 1.4],
    fov: 50,
  },
  {
    id: "10-closeup-graveyard-gate",
    label: "10 Close-Up · Graveyard Iron Gate & Steps",
    pos: [-1.4, 36.8, 25.4],
    target: [2.5, 35.8, 27.6],
    fov: 54,
  },
];

function resolveAgentBrowser() {
  try {
    execFileSync("agent-browser", ["--version"], { stdio: "ignore" });
    return { cmd: "agent-browser", prefix: [] };
  } catch {
    try {
      const bin = execFileSync(
        "mise",
        ["which", "agent-browser", "--tool", "node@26.8.2"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim();
      if (bin) return { cmd: bin, prefix: [] };
    } catch {
      // fall through
    }
    return {
      cmd: "mise",
      prefix: ["exec", "node@26.8.2", "--", "agent-browser"],
    };
  }
}

const ab = resolveAgentBrowser();
function runAb(abArgs) {
  return execFileSync(ab.cmd, [...ab.prefix, "--session", session, ...abArgs], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function evalJson(expr) {
  const raw = runAb(["eval", `JSON.stringify(${expr})`]);
  const parsed = JSON.parse(raw);
  return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
}

fs.mkdirSync(outDir, { recursive: true });

try {
  runAb(["set", "viewport", "1280", "720"]);
  const qaUrl = baseUrl.includes("?") ? `${baseUrl}&qa=1` : `${baseUrl}?qa=1`;
  runAb(["open", qaUrl]);

  // Wait for world ready and core GLBs loaded.
  const start = Date.now();
  while (Date.now() - start < 45000) {
    const st = evalJson("window.__dreamQA?.status() ?? null");
    if (st?.ready && !st.loading) break;
    runAb(["wait", "600"]);
  }

  // Lock adaptive quality off so software WebGL renders full visual fidelity.
  runAb([
    "eval",
    `window.__dreamQA?.configure({ adaptive: false, preset: ${JSON.stringify(preset)} })`,
  ]);
  runAb(["eval", "void window.__dreamQA?.ensureInterior()"]);
  runAb(["press", "h"]);
  const intStart = Date.now();
  while (Date.now() - intStart < 20000) {
    const st = evalJson("window.__dreamQA?.status() ?? null");
    if (st?.interiorLoaded) break;
    runAb(["wait", "500"]);
  }
  runAb(["wait", "800"]);

  const selectedShots = only
    ? SHOTS.filter((s) => only.split(",").includes(s.id))
    : SHOTS;
  const shotPaths = [];
  for (const shot of selectedShots) {
    if (typeof shot.view === "number") {
      runAb(["eval", `window.__dreamQA?.setView(${shot.view})`]);
    } else {
      runAb([
        "eval",
        `window.__dreamQA?.setPose(${JSON.stringify(shot.pos)}, ${JSON.stringify(shot.target)}, ${shot.fov})`,
      ]);
    }
    // Let HD textures stream and temporal history settle.
    runAb(["wait", "1400"]);
    const filePath = path.join(outDir, `${shot.id}.png`);
    runAb(["screenshot", filePath]);
    const st = evalJson("window.__dreamQA?.status() ?? {}");
    shotPaths.push({ ...shot, filePath });
    process.stdout.write(
      `captured ${shot.id} (calls=${st.calls ?? "?"}, tris=${Math.round((st.triangles ?? 0) / 1000)}k, hd=${st.detail ?? "?"})\n`,
    );
  }

  const errors = runAb(["errors"]);
  if (errors) {
    console.error("Browser errors:\n", errors);
  }

  // Stitch a 2-column x 5-row labeled contact sheet at 640x360 per tile.
  const tileW = 640;
  const tileH = 360;
  const cols = 2;
  const rows = Math.ceil(shotPaths.length / cols);
  const composites = [];
  for (let i = 0; i < shotPaths.length; i++) {
    const { filePath, label } = shotPaths[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const resized = await sharp(filePath)
      .resize(tileW, tileH, { fit: "cover" })
      .toBuffer();
    const safeLabel = label
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const badge = Buffer.from(
      `<svg width="${tileW}" height="28" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="${tileW}" height="28" fill="rgba(8,10,14,0.72)"/>
        <text x="10" y="19" fill="#e8eef6" font-family="sans-serif" font-size="13" font-weight="600">${safeLabel}</text>
      </svg>`,
    );
    const tile = await sharp(resized)
      .composite([{ input: badge, top: 0, left: 0 }])
      .png()
      .toBuffer();
    composites.push({ input: tile, left: col * tileW, top: row * tileH });
  }

  const sheetPath = path.join(outDir, "contact-sheet.png");
  await sharp({
    create: {
      width: cols * tileW,
      height: rows * tileH,
      channels: 4,
      background: { r: 8, g: 10, b: 14, alpha: 1 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 8 })
    .toFile(sheetPath);

  console.log(`Contact sheet written to ${sheetPath}`);
} finally {
  try {
    runAb(["close"]);
  } catch {
    // ignore close error
  }
}
