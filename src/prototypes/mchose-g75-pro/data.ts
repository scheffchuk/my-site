import type {
  AnatomyLayerDef,
  ColorwayId,
  ColorwayPalette,
  KeyboardKnobs,
  KeyboardViewId,
  KeyDef,
  KeyZone,
  LightingEffectId,
  SwitchId,
  SwitchSpec,
  TypingStroke,
} from "./types";

export const WORLD_PER_MM = 0.01;
const UNIT_MM = 19.05;
export const UNIT_WORLD = UNIT_MM * WORLD_PER_MM;

export const BOARD_DIMS = {
  typingAngleRad: (6.2 * Math.PI) / 180,
  widthWorld: 321.62 * WORLD_PER_MM,
  depthWorld: 139.48 * WORLD_PER_MM,
  gridWidthU: 16.0,
  gridDepthU: 6.22,
} as const;

export const ATLAS_COLS = 16;
export const ATLAS_ROWS = 8;

export const COLORWAYS: Record<ColorwayId, ColorwayPalette> = {
  "black-green": {
    id: "black-green",
    label: "Black Green",
    swatch: "#89bb4d",
    caseTop: "#1b1d20",
    caseBottom: "#141619",
    caseAccent: "#9fd04f",
    sidePrinted: true,
    gradientRows: true,
    alphaRows: [
      "#3a4a41",
      "#4f6d4f",
      "#6ea34e",
      "#84bc52",
      "#94cc52",
      "#a0d454",
    ],
    mod: "#465c44",
    accent: "#89bb4d",
    space: "#b4e05a",
    legendAlpha: "#e4f0dc",
    legendMod: "#e4f0dc",
    legendAccent: "#f0f7eb",
  },
  "glacier-blue": {
    id: "glacier-blue",
    label: "Glacier Blue",
    swatch: "#547fb8",
    caseTop: "#f1f3f6",
    caseBottom: "#e1e4ea",
    caseAccent: "#547fb8",
    alphaRows: [
      "#f6f7f9",
      "#f6f7f9",
      "#f6f7f9",
      "#f6f7f9",
      "#f6f7f9",
      "#f4f6f9",
    ],
    mod: "#9ec0e0",
    accent: "#547fb8",
    space: "#547fb8",
    legendAlpha: "#3b659e",
    legendMod: "#ffffff",
    legendAccent: "#ffffff",
  },
  "white-yellow": {
    id: "white-yellow",
    label: "White Yellow",
    swatch: "#f4b614",
    caseTop: "#f2f3f5",
    caseBottom: "#e3e5e9",
    caseAccent: "#f4b614",
    alphaRows: [
      "#f7f8f9",
      "#f7f8f9",
      "#f7f8f9",
      "#f7f8f9",
      "#f7f8f9",
      "#f5f6f8",
    ],
    mod: "#bcc1c8",
    accent: "#f4b614",
    space: "#f4b614",
    legendAlpha: "#262b33",
    legendMod: "#242830",
    legendAccent: "#242016",
  },
  "white-pink": {
    id: "white-pink",
    label: "White Pink",
    swatch: "#d45d78",
    caseTop: "#f4f3f5",
    caseBottom: "#e6e2e8",
    caseAccent: "#d45d78",
    alphaRows: [
      "#faf8fa",
      "#faf8fa",
      "#faf8fa",
      "#faf8fa",
      "#faf8fa",
      "#f9f6f8",
    ],
    mod: "#eab8c7",
    accent: "#d45d78",
    space: "#d45d78",
    legendAlpha: "#b04d66",
    legendMod: "#9e435a",
    legendAccent: "#ffffff",
  },
  "black-pink": {
    id: "black-pink",
    label: "Black Pink",
    swatch: "#d98ca3",
    caseTop: "#202227",
    caseBottom: "#15171b",
    caseAccent: "#e08fa8",
    sidePrinted: true,
    gradientRows: true,
    alphaRows: [
      "#232429",
      "#363239",
      "#5a4752",
      "#8c6576",
      "#be8498",
      "#db9bb0",
    ],
    mod: "#463c43",
    accent: "#d5849c",
    space: "#db9bb0",
    legendAlpha: "#fff0f5",
    legendMod: "#fff0f5",
    legendAccent: "#ffffff",
  },
  "matcha-cream": {
    id: "matcha-cream",
    label: "Matcha Cream",
    swatch: "#65935f",
    caseTop: "#f2f0e8",
    caseBottom: "#e3dfd3",
    caseAccent: "#65935f",
    alphaRows: [
      "#f8f6ef",
      "#f8f6ef",
      "#f8f6ef",
      "#f8f6ef",
      "#f8f6ef",
      "#f5f3eb",
    ],
    mod: "#b1cda9",
    accent: "#5c8c56",
    space: "#5c8c56",
    legendAlpha: "#344c31",
    legendMod: "#2a4128",
    legendAccent: "#f8faf6",
  },
};

export const SWITCHES: Record<SwitchId, SwitchSpec> = {
  "matcha-latte-v2": {
    id: "matcha-latte-v2",
    name: "Matcha Latte V2",
    feel: "Linear · 45gf · 3.6mm",
    travelMm: 3.6,
    stemHex: "#ebf0df",
    housingHex: "#b7dba9",
    swatchHex: "#9bc98d",
  },
  "cabbage-tofu-v2": {
    id: "cabbage-tofu-v2",
    name: "Cabbage Tofu V2",
    feel: "Linear · 45gf · 4.0mm",
    travelMm: 4.0,
    stemHex: "#9ad6b0",
    housingHex: "#87cca4",
    swatchHex: "#7ec49c",
  },
};

export const LIGHTING_EFFECTS: readonly {
  readonly id: LightingEffectId;
  readonly label: string;
  readonly swatch: string;
  readonly description: string;
}[] = [
  {
    id: "rainbow-wave",
    label: "Rainbow Wave",
    swatch:
      "conic-gradient(#ff4d6d, #ffbe0b, #38b000, #00bbf9, #8338ec, #ff4d6d)",
    description: "Continuous diagonal south-facing RGB spectrum sweep.",
  },
  {
    id: "keystroke-ripple",
    label: "Keystroke Ripple",
    swatch: "conic-gradient(#00c2ff, #60efff, #1f6feb, #00c2ff)",
    description: "Expanding luminous ring radiating from each typed key.",
  },
  {
    id: "matcha-breathe",
    label: "Matcha Breathe",
    swatch: "conic-gradient(#88c980, #d8f3dc, #52b788, #88c980)",
    description: "Calm botanical emerald and mint breathing pulse.",
  },
  {
    id: "glacier-frost",
    label: "Glacier Frost",
    swatch: "conic-gradient(#7dd3fc, #e0f2fe, #3b82f6, #7dd3fc)",
    description: "Crisp arctic ice-blue shimmer across rows.",
  },
  {
    id: "reactive-glow",
    label: "Reactive Glow",
    swatch: "conic-gradient(#f472b6, #a855f7, #38bdf8, #f472b6)",
    description: "Typed keys ignite on actuation and decay softly.",
  },
  {
    id: "heatmap",
    label: "Typing Heatmap",
    swatch: "conic-gradient(#38bdf8, #facc15, #f97316, #ef4444, #38bdf8)",
    description: "Keys warm from cool cyan to amber as typing intensity rises.",
  },
  {
    id: "off",
    label: "Backlight Off",
    swatch: "#8b9198",
    description: "Unlit south-facing SMD LEDs for pure studio lighting.",
  },
];

export const ANATOMY_LAYERS: readonly AnatomyLayerDef[] = [
  {
    id: 0,
    key: "keycaps",
    name: "PBT Double-Shot Keycaps",
    shortName: "Keycaps",
    thicknessMm: "1.5 mm PBT",
    spec: "82 Cherry-profile sculpted PBT double-shot caps with rounded shoulders and cylindrical R1–R4 dish.",
    explodeUnits: 1.22,
    badgeColor: "#6088c2",
  },
  {
    id: 1,
    key: "top-frame",
    name: "Upper Case Bezel",
    shortName: "Top Frame",
    thicknessMm: "3.2 mm ABS",
    spec: "Unibody 75% upper frame with F-row cluster bridges, arrow blocker, and left tri-mode slider.",
    explodeUnits: 0.84,
    badgeColor: "#dfe3e8",
  },
  {
    id: 2,
    key: "switches",
    name: "Hot-Swap Switches & Stabs",
    shortName: "Switches",
    thicknessMm: "15.2 mm",
    spec: "82 factory-lubed box-stem linear switches with light diffusers + 4 wire stabilizers.",
    explodeUnits: 0.46,
    badgeColor: "#9bc98d",
  },
  {
    id: 3,
    key: "pc-plate",
    name: "PC Flex-Cut Plate",
    shortName: "PC Plate",
    thicknessMm: "1.5 mm PC",
    spec: "Frosted polycarbonate plate with 82 switch cutouts and 8 silicone leaf-spring gasket socks.",
    explodeUnits: 0.16,
    badgeColor: "#c9dceb",
  },
  {
    id: 4,
    key: "plate-foam",
    name: "Poron Plate Foam",
    shortName: "Plate Foam",
    thicknessMm: "3.5 mm Poron",
    spec: "Die-cut micro-cellular sandwich foam between plate and PCB absorbing switch ping.",
    explodeUnits: -0.06,
    badgeColor: "#eef0f3",
  },
  {
    id: 5,
    key: "ixpe-pet",
    name: "IXPE Pad & PET Film",
    shortName: "IXPE + PET",
    thicknessMm: "0.8 mm dual",
    spec: "IXPE switch pad paired with translucent PET acoustic membrane for creamy HiFi resonance.",
    explodeUnits: -0.24,
    badgeColor: "#d9e3ec",
  },
  {
    id: 6,
    key: "pcb",
    name: "1.2mm Flex-Cut PCBA",
    shortName: "Flex-Cut PCB",
    thicknessMm: "1.2 mm FR-4",
    spec: "White per-key flex-cut hot-swap PCB with 82 south-facing RGB SMD LEDs and 3/5-pin sockets.",
    explodeUnits: -0.44,
    badgeColor: "#e5e9ee",
  },
  {
    id: 7,
    key: "case-foam",
    name: "Poron Foam & Silicone Pad",
    shortName: "Case Dampening",
    thicknessMm: "4.0 mm dual",
    spec: "Poron case foam over a molded bottom silicone dampening pad to eliminate hollowness.",
    explodeUnits: -0.66,
    badgeColor: "#4f555e",
  },
  {
    id: 8,
    key: "bottom-case",
    name: "Lower Shell & 8000mAh Cells",
    shortName: "Shell & Battery",
    thicknessMm: "8000 mAh",
    spec: "6.2° sculpted wedge lower shell with dual 4000mAh Li-Po packs, recessed rear USB-C, and magnetic 2.4GHz bay.",
    explodeUnits: -0.94,
    badgeColor: "#9ca5b2",
  },
];

export const VIEW_PRESETS: Record<
  KeyboardViewId,
  {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly targetY: number;
    readonly targetExplode: number;
    readonly label: string;
  }
> = {
  hero: {
    yaw: 0.14,
    pitch: 0.94,
    distance: 5.1,
    targetY: 0.04,
    targetExplode: 0,
    label: "3D",
  },
  top: {
    yaw: 0,
    pitch: 1.545,
    distance: 4.82,
    targetY: 0.03,
    targetExplode: 0,
    label: "Top",
  },
  low: {
    yaw: 0.34,
    pitch: 0.34,
    distance: 4.9,
    targetY: 0.07,
    targetExplode: 0,
    label: "Low",
  },
  anatomy: {
    yaw: -0.44,
    pitch: 0.56,
    distance: 7.65,
    targetY: 0.1,
    targetExplode: 1,
    label: "Anatomy",
  },
};

export const DEFAULT_KEYBOARD_KNOBS: KeyboardKnobs = {
  colorway: "glacier-blue",
  switchType: "matcha-latte-v2",
  view: "hero",
  explode: 0,
  layerSpacing: 1,
  activeLayer: -1,
  lightingEffect: "rainbow-wave",
  lightingIntensity: 0.95,
  lightingSpeed: 1,
  volume: 0.76,
  thock: 0.65,
  pitch: 1,
  roughness: 0.48,
  grain: 0.22,
  exposure: 1.0,
};

interface RawKeyEntry {
  readonly code: string;
  readonly label: string;
  readonly shiftLabel?: string;
  readonly row: number;
  readonly xU: number;
  readonly yU: number;
  readonly widthU: number;
  readonly zone: KeyZone;
  readonly stabilized?: boolean;
}

const RAW_KEYS_82: readonly RawKeyEntry[] = [
  {
    code: "Escape",
    label: "Esc",
    row: 0,
    xU: 0,
    yU: 0,
    widthU: 1,
    zone: "accent",
  },
  { code: "F1", label: "F1", row: 0, xU: 1.25, yU: 0, widthU: 1, zone: "fn" },
  { code: "F2", label: "F2", row: 0, xU: 2.25, yU: 0, widthU: 1, zone: "fn" },
  { code: "F3", label: "F3", row: 0, xU: 3.25, yU: 0, widthU: 1, zone: "fn" },
  { code: "F4", label: "F4", row: 0, xU: 4.25, yU: 0, widthU: 1, zone: "fn" },
  { code: "F5", label: "F5", row: 0, xU: 5.5, yU: 0, widthU: 1, zone: "mod" },
  { code: "F6", label: "F6", row: 0, xU: 6.5, yU: 0, widthU: 1, zone: "mod" },
  { code: "F7", label: "F7", row: 0, xU: 7.5, yU: 0, widthU: 1, zone: "mod" },
  { code: "F8", label: "F8", row: 0, xU: 8.5, yU: 0, widthU: 1, zone: "mod" },
  { code: "F9", label: "F9", row: 0, xU: 9.75, yU: 0, widthU: 1, zone: "fn" },
  {
    code: "F10",
    label: "F10",
    row: 0,
    xU: 10.75,
    yU: 0,
    widthU: 1,
    zone: "fn",
  },
  {
    code: "F11",
    label: "F11",
    row: 0,
    xU: 11.75,
    yU: 0,
    widthU: 1,
    zone: "fn",
  },
  {
    code: "F12",
    label: "F12",
    row: 0,
    xU: 12.75,
    yU: 0,
    widthU: 1,
    zone: "fn",
  },
  {
    code: "Insert",
    label: "Insert",
    row: 0,
    xU: 14,
    yU: 0,
    widthU: 1,
    zone: "nav",
  },
  {
    code: "Delete",
    label: "Delete",
    row: 0,
    xU: 15,
    yU: 0,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "Backquote",
    label: "`",
    shiftLabel: "~",
    row: 1,
    xU: 0,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit1",
    label: "1",
    shiftLabel: "!",
    row: 1,
    xU: 1,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit2",
    label: "2",
    shiftLabel: "@",
    row: 1,
    xU: 2,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit3",
    label: "3",
    shiftLabel: "#",
    row: 1,
    xU: 3,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit4",
    label: "4",
    shiftLabel: "$",
    row: 1,
    xU: 4,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit5",
    label: "5",
    shiftLabel: "%",
    row: 1,
    xU: 5,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit6",
    label: "6",
    shiftLabel: "^",
    row: 1,
    xU: 6,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit7",
    label: "7",
    shiftLabel: "&",
    row: 1,
    xU: 7,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit8",
    label: "8",
    shiftLabel: "*",
    row: 1,
    xU: 8,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit9",
    label: "9",
    shiftLabel: "(",
    row: 1,
    xU: 9,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit0",
    label: "0",
    shiftLabel: ")",
    row: 1,
    xU: 10,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Minus",
    label: "-",
    shiftLabel: "_",
    row: 1,
    xU: 11,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Equal",
    label: "=",
    shiftLabel: "+",
    row: 1,
    xU: 12,
    yU: 1.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Backspace",
    label: "← Backspace",
    row: 1,
    xU: 13,
    yU: 1.22,
    widthU: 2,
    zone: "mod",
    stabilized: true,
  },
  {
    code: "Home",
    label: "Home",
    row: 1,
    xU: 15,
    yU: 1.22,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "Tab",
    label: "Tab",
    row: 2,
    xU: 0,
    yU: 2.22,
    widthU: 1.5,
    zone: "mod",
  },
  {
    code: "KeyQ",
    label: "Q",
    row: 2,
    xU: 1.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyW",
    label: "W",
    row: 2,
    xU: 2.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyE",
    label: "E",
    row: 2,
    xU: 3.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyR",
    label: "R",
    row: 2,
    xU: 4.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyT",
    label: "T",
    row: 2,
    xU: 5.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyY",
    label: "Y",
    row: 2,
    xU: 6.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyU",
    label: "U",
    row: 2,
    xU: 7.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyI",
    label: "I",
    row: 2,
    xU: 8.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyO",
    label: "O",
    row: 2,
    xU: 9.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyP",
    label: "P",
    row: 2,
    xU: 10.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "BracketLeft",
    label: "[",
    shiftLabel: "{",
    row: 2,
    xU: 11.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "BracketRight",
    label: "]",
    shiftLabel: "}",
    row: 2,
    xU: 12.5,
    yU: 2.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Backslash",
    label: "\\",
    shiftLabel: "|",
    row: 2,
    xU: 13.5,
    yU: 2.22,
    widthU: 1.5,
    zone: "alpha",
  },
  {
    code: "PageUp",
    label: "PgUp",
    row: 2,
    xU: 15,
    yU: 2.22,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "CapsLock",
    label: "Caps Lock",
    row: 3,
    xU: 0,
    yU: 3.22,
    widthU: 1.75,
    zone: "mod",
  },
  {
    code: "KeyA",
    label: "A",
    row: 3,
    xU: 1.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyS",
    label: "S",
    row: 3,
    xU: 2.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyD",
    label: "D",
    row: 3,
    xU: 3.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyF",
    label: "F",
    row: 3,
    xU: 4.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyG",
    label: "G",
    row: 3,
    xU: 5.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyH",
    label: "H",
    row: 3,
    xU: 6.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyJ",
    label: "J",
    row: 3,
    xU: 7.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyK",
    label: "K",
    row: 3,
    xU: 8.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyL",
    label: "L",
    row: 3,
    xU: 9.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Semicolon",
    label: ";",
    shiftLabel: ":",
    row: 3,
    xU: 10.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Quote",
    label: "'",
    shiftLabel: '"',
    row: 3,
    xU: 11.75,
    yU: 3.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Enter",
    label: "↵ Enter",
    row: 3,
    xU: 12.75,
    yU: 3.22,
    widthU: 2.25,
    zone: "accent",
    stabilized: true,
  },
  {
    code: "PageDown",
    label: "PgDn",
    row: 3,
    xU: 15,
    yU: 3.22,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "ShiftLeft",
    label: "⇧ Shift",
    row: 4,
    xU: 0,
    yU: 4.22,
    widthU: 2.25,
    zone: "mod",
    stabilized: true,
  },
  {
    code: "KeyZ",
    label: "Z",
    row: 4,
    xU: 2.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyX",
    label: "X",
    row: 4,
    xU: 3.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyC",
    label: "C",
    row: 4,
    xU: 4.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyV",
    label: "V",
    row: 4,
    xU: 5.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyB",
    label: "B",
    row: 4,
    xU: 6.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyN",
    label: "N",
    row: 4,
    xU: 7.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyM",
    label: "M",
    row: 4,
    xU: 8.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Comma",
    label: ",",
    shiftLabel: "<",
    row: 4,
    xU: 9.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Period",
    label: ".",
    shiftLabel: ">",
    row: 4,
    xU: 10.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Slash",
    label: "/",
    shiftLabel: "?",
    row: 4,
    xU: 11.25,
    yU: 4.22,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "ShiftRight",
    label: "⇧ Shift",
    row: 4,
    xU: 12.25,
    yU: 4.22,
    widthU: 1.75,
    zone: "mod",
  },
  {
    code: "ArrowUp",
    label: "↑",
    row: 4,
    xU: 14,
    yU: 4.22,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "End",
    label: "End",
    row: 4,
    xU: 15,
    yU: 4.22,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "ControlLeft",
    label: "Ctrl",
    row: 5,
    xU: 0,
    yU: 5.22,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "MetaLeft",
    label: "Win",
    row: 5,
    xU: 1.25,
    yU: 5.22,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "AltLeft",
    label: "Alt",
    row: 5,
    xU: 2.5,
    yU: 5.22,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "Space",
    label: "",
    row: 5,
    xU: 3.75,
    yU: 5.22,
    widthU: 6.25,
    zone: "space",
    stabilized: true,
  },
  {
    code: "Fn",
    label: "Fn",
    row: 5,
    xU: 10,
    yU: 5.22,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "ControlRight",
    label: "Ctrl",
    row: 5,
    xU: 11.25,
    yU: 5.22,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "ArrowLeft",
    label: "←",
    row: 5,
    xU: 13,
    yU: 5.22,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "ArrowDown",
    label: "↓",
    row: 5,
    xU: 14,
    yU: 5.22,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "ArrowRight",
    label: "→",
    row: 5,
    xU: 15,
    yU: 5.22,
    widthU: 1,
    zone: "accent",
  },
];

const CAP_GAP_MM = 0.86;

export const KEYS_82: readonly KeyDef[] = RAW_KEYS_82.map((entry, index) => {
  const centerXU = entry.xU + entry.widthU * 0.5 - BOARD_DIMS.gridWidthU * 0.5;
  const centerYU = entry.yU + 0.5 - BOARD_DIMS.gridDepthU * 0.5;
  return {
    ...entry,
    index,
    worldX: centerXU * UNIT_WORLD + 0.018,
    worldZ: centerYU * UNIT_WORLD,
    widthWorld: (entry.widthU * UNIT_MM - CAP_GAP_MM) * WORLD_PER_MM,
    depthWorld: (UNIT_MM - CAP_GAP_MM) * WORLD_PER_MM,
    atlasCol: index % ATLAS_COLS,
    atlasRow: Math.floor(index / ATLAS_COLS),
  };
});

export const KEY_BY_CODE = new Map<string, KeyDef>(
  KEYS_82.map((key) => [key.code, key]),
);

export const DEMO_SCRIPT =
  "MCHOSE G75 Pro: leaf-spring gasket mount, 5-layer acoustic dampening, and creamy Matcha Latte V2 switches.";

const CHAR_TO_KEY = new Map<string, { code: string; shift: boolean }>();

function buildCharMap() {
  CHAR_TO_KEY.set(" ", { code: "Space", shift: false });
  CHAR_TO_KEY.set("\n", { code: "Enter", shift: false });
  CHAR_TO_KEY.set("\t", { code: "Tab", shift: false });
  for (const key of KEYS_82) {
    if (key.label.length === 1) {
      const lower = key.label.toLowerCase();
      const upper = key.label.toUpperCase();
      if (lower !== upper) {
        CHAR_TO_KEY.set(lower, { code: key.code, shift: false });
        CHAR_TO_KEY.set(upper, { code: key.code, shift: true });
      } else {
        CHAR_TO_KEY.set(key.label, { code: key.code, shift: false });
      }
    }
    if (key.shiftLabel && key.shiftLabel.length === 1) {
      CHAR_TO_KEY.set(key.shiftLabel, { code: key.code, shift: true });
    }
  }
}

buildCharMap();

export function planTypingStrokes(text: string): TypingStroke[] {
  const strokes: TypingStroke[] = [];
  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-");

  const mapped: { code: string; shift: boolean }[] = [];
  for (const ch of normalized) {
    const found = CHAR_TO_KEY.get(ch);
    if (found) mapped.push(found);
  }

  let clock = 80;
  let shiftHeld = false;
  for (let i = 0; i < mapped.length; i++) {
    const item = mapped[i];
    const next = mapped[i + 1];
    const repeat = next?.code === item.code;

    if (item.shift && !shiftHeld) {
      strokes.push({ atMs: clock, code: "ShiftLeft", down: true });
      shiftHeld = true;
      clock += 52;
    }

    const rhythm = 78 + ((i * 37) % 9) * 8;
    const gap =
      (item.code === "Enter" ? 380 : item.code === "Space" ? 148 : rhythm) +
      (repeat ? 42 : 0);
    const hold = Math.min(64 + ((i * 11) % 44), repeat ? gap - 36 : 112);

    strokes.push({ atMs: clock, code: item.code, down: true });
    strokes.push({ atMs: clock + hold, code: item.code, down: false });

    if (shiftHeld && !next?.shift) {
      strokes.push({
        atMs: clock + Math.max(hold + 16, gap - 20),
        code: "ShiftLeft",
        down: false,
      });
      shiftHeld = false;
    }

    clock += gap;
  }

  strokes.sort((a, b) => a.atMs - b.atMs);
  return strokes;
}

export function getKeyCapHex(key: KeyDef, palette: ColorwayPalette): string {
  if (palette.gradientRows) {
    return palette.alphaRows[key.row] ?? palette.alphaRows[0];
  }
  if (key.zone === "accent") return palette.accent;
  if (key.zone === "space") return palette.space;
  if (key.zone === "mod" || key.zone === "nav") return palette.mod;
  if (key.zone === "fn") return palette.alphaRows[0];
  return palette.alphaRows[key.row] ?? palette.alphaRows[1];
}

export function getKeyLegendHex(key: KeyDef, palette: ColorwayPalette): string {
  if (palette.gradientRows) return palette.legendAlpha;
  if (key.zone === "accent") return palette.legendAccent;
  if (key.zone === "mod" || key.zone === "nav") return palette.legendMod;
  return palette.legendAlpha;
}

export function parseColorwayId(value: unknown): ColorwayId {
  if (
    value === "black-green" ||
    value === "glacier-blue" ||
    value === "white-yellow" ||
    value === "white-pink" ||
    value === "black-pink" ||
    value === "matcha-cream"
  ) {
    return value;
  }
  return DEFAULT_KEYBOARD_KNOBS.colorway;
}

export function parseSwitchId(value: unknown): SwitchId {
  if (value === "matcha-latte-v2" || value === "cabbage-tofu-v2") {
    return value;
  }
  return DEFAULT_KEYBOARD_KNOBS.switchType;
}

export function parseViewId(value: unknown): KeyboardViewId {
  if (
    value === "hero" ||
    value === "top" ||
    value === "low" ||
    value === "anatomy"
  ) {
    return value;
  }
  return DEFAULT_KEYBOARD_KNOBS.view;
}

export function parseLightingEffectId(value: unknown): LightingEffectId {
  if (
    value === "rainbow-wave" ||
    value === "keystroke-ripple" ||
    value === "matcha-breathe" ||
    value === "glacier-frost" ||
    value === "reactive-glow" ||
    value === "heatmap" ||
    value === "off"
  ) {
    return value;
  }
  return DEFAULT_KEYBOARD_KNOBS.lightingEffect;
}

export function createRandomKeyboardKnobs(): Partial<KeyboardKnobs> {
  const colorways: ColorwayId[] = [
    "glacier-blue",
    "white-yellow",
    "white-pink",
    "black-pink",
    "matcha-cream",
  ];
  const switches: SwitchId[] = ["matcha-latte-v2", "cabbage-tofu-v2"];
  const effects: LightingEffectId[] = [
    "rainbow-wave",
    "keystroke-ripple",
    "matcha-breathe",
    "glacier-frost",
    "reactive-glow",
    "heatmap",
  ];
  const views: KeyboardViewId[] = ["hero", "low", "anatomy"];
  const pick = <T>(arr: readonly T[]): T =>
    arr[Math.floor(Math.random() * arr.length)];
  const nextView = pick(views);
  return {
    colorway: pick(colorways),
    switchType: pick(switches),
    view: nextView,
    explode: nextView === "anatomy" ? 1 : 0,
    layerSpacing: Number((0.85 + Math.random() * 0.45).toFixed(2)),
    lightingEffect: pick(effects),
    lightingIntensity: Number((0.7 + Math.random() * 0.6).toFixed(2)),
    lightingSpeed: Number((0.6 + Math.random() * 1.2).toFixed(2)),
    thock: Number((0.35 + Math.random() * 0.55).toFixed(2)),
    pitch: Number((0.92 + Math.random() * 0.16).toFixed(2)),
  };
}
