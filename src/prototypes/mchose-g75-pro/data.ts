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
  widthMm: 321.62,
  depthMm: 139.48,
  frontHeightMm: 19.2,
  rearHeightMm: 33.4,
  totalHeightMm: 42.14,
  typingAngleRad: (6 * Math.PI) / 180,
  widthWorld: 321.62 * WORLD_PER_MM,
  depthWorld: 139.48 * WORLD_PER_MM,
  gridWidthU: 16.25,
  gridDepthU: 6.25,
} as const;

export const ATLAS_COLS = 16;
export const ATLAS_ROWS = 6;

export const COLORWAYS: Record<ColorwayId, ColorwayPalette> = {
  "matcha-cream": {
    id: "matcha-cream",
    label: "Matcha Cream",
    swatch: "#8fb58a",
    caseTop: "#f1ede2",
    caseBottom: "#e5dfd0",
    caseAccent: "#779c73",
    alphaRows: [
      "#f6f3ea",
      "#f7f4ec",
      "#f7f4ec",
      "#f7f4ec",
      "#f7f4ec",
      "#f5f1e7",
    ],
    mod: "#cfe0c8",
    accent: "#6f996b",
    space: "#f6f3ea",
    legendAlpha: "#394838",
    legendMod: "#2e432d",
    legendAccent: "#f8f9f5",
  },
  "glacier-gradient": {
    id: "glacier-gradient",
    label: "Glacier Gradient",
    swatch: "#6ea8dc",
    caseTop: "#eef2f6",
    caseBottom: "#dfe6ee",
    caseAccent: "#5692cb",
    alphaRows: [
      "#f5f8fc",
      "#e2eef9",
      "#c8e0f5",
      "#a5ccef",
      "#7eb5e6",
      "#5b99d4",
    ],
    mod: "#96c2ea",
    accent: "#3d7ec0",
    space: "#5b99d4",
    legendAlpha: "#1e3a59",
    legendMod: "#18324e",
    legendAccent: "#f5f9ff",
  },
  "black-pink": {
    id: "black-pink",
    label: "Black Pink",
    swatch: "#e58cab",
    caseTop: "#202226",
    caseBottom: "#15171a",
    caseAccent: "#e58cab",
    alphaRows: [
      "#292b30",
      "#2a2c31",
      "#2a2c31",
      "#2a2c31",
      "#2a2c31",
      "#292b30",
    ],
    mod: "#e8a5bd",
    accent: "#e2759c",
    space: "#292b30",
    legendAlpha: "#f2c3d4",
    legendMod: "#221a1e",
    legendAccent: "#fff6f9",
  },
  "arctic-snow": {
    id: "arctic-snow",
    label: "Arctic Snow",
    swatch: "#e4e7ec",
    caseTop: "#f5f6f8",
    caseBottom: "#e7e9ee",
    caseAccent: "#aeb6c4",
    alphaRows: [
      "#fbfcfd",
      "#fbfcfd",
      "#fbfcfd",
      "#fbfcfd",
      "#fbfcfd",
      "#f8f9fb",
    ],
    mod: "#dfe3ea",
    accent: "#48505e",
    space: "#fbfcfd",
    legendAlpha: "#2d323b",
    legendMod: "#2d323b",
    legendAccent: "#f8fafc",
  },
};

export const SWITCHES: Record<SwitchId, SwitchSpec> = {
  "matcha-latte-v2": {
    id: "matcha-latte-v2",
    name: "Matcha Latte V2",
    feel: "Linear · 45gf · 3.6mm",
    forceGf: "45 ± 8 gf",
    travelMm: 3.6,
    preTravelMm: 2.0,
    stemHex: "#87b97d",
    housingHex: "#e9efe4",
    pinHex: "#d8b464",
    swatchHex: "#7db073",
    bodyFreqHz: 295,
    clickFreqHz: 1750,
    releaseFreqHz: 2250,
    warmth: 0.84,
  },
  "cabbage-tofu-v2": {
    id: "cabbage-tofu-v2",
    name: "Cabbage Tofu V2",
    feel: "Linear · 45gf · 4.0mm",
    forceGf: "45 ± 5 gf",
    travelMm: 4.0,
    preTravelMm: 1.9,
    stemHex: "#ede7d2",
    housingHex: "#d4e3d0",
    pinHex: "#dcb868",
    swatchHex: "#dcd3b3",
    bodyFreqHz: 410,
    clickFreqHz: 2450,
    releaseFreqHz: 2950,
    warmth: 0.52,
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
    thicknessMm: "1.5 mm walls",
    spec: "82 Cherry-profile sculpted PBT double-shot caps with row-contoured R1–R4 dish.",
    explodeUnits: 0.92,
    badgeColor: "#8fb58a",
  },
  {
    id: 1,
    key: "top-frame",
    name: "Upper Case Bezel",
    shortName: "Top Frame",
    thicknessMm: "3.2 mm ABS",
    spec: "Molded 75% top housing frame with chamfered keywell and front accent lip.",
    explodeUnits: 0.66,
    badgeColor: "#d6cfc0",
  },
  {
    id: 2,
    key: "switches",
    name: "Hot-Swap Switches & Stabs",
    shortName: "Switches",
    thicknessMm: "15.2 mm",
    spec: "82 factory-lubed POM-stem linear switches + 4 pre-lubed plate-mount stabilizers.",
    explodeUnits: 0.44,
    badgeColor: "#76ab6e",
  },
  {
    id: 3,
    key: "pc-plate",
    name: "PC Flex-Cut Plate",
    shortName: "PC Plate",
    thicknessMm: "1.5 mm PC",
    spec: "Frosted polycarbonate positioning plate with leaf-spring silicone gasket tabs.",
    explodeUnits: 0.24,
    badgeColor: "#c8dce8",
  },
  {
    id: 4,
    key: "plate-foam",
    name: "Poron Plate Foam",
    shortName: "Plate Foam",
    thicknessMm: "3.5 mm Poron",
    spec: "High-density micro-cellular sandwich foam absorbing plate resonance.",
    explodeUnits: 0.06,
    badgeColor: "#464b52",
  },
  {
    id: 5,
    key: "ixpe-pet",
    name: "IXPE Pad & PET Film",
    shortName: "IXPE + PET",
    thicknessMm: "0.8 mm dual",
    spec: "0.5mm IXPE switch pad paired with acoustic PET membrane for marbly pop.",
    explodeUnits: -0.09,
    badgeColor: "#d9e3ec",
  },
  {
    id: 6,
    key: "pcb",
    name: "1.2mm Flex-Cut PCB",
    shortName: "Flex-Cut PCB",
    thicknessMm: "1.2 mm FR-4",
    spec: "Per-key flex-cut hot-swap PCB with 82 south-facing RGB SMD LEDs and 3/5-pin sockets.",
    explodeUnits: -0.28,
    badgeColor: "#245743",
  },
  {
    id: 7,
    key: "case-foam",
    name: "Poron Foam & Silicone Pad",
    shortName: "Case Dampening",
    thicknessMm: "4.0 mm dual",
    spec: "Poron case foam over a molded bottom silicone dampening pad to kill hollowness.",
    explodeUnits: -0.49,
    badgeColor: "#5c626b",
  },
  {
    id: 8,
    key: "bottom-case",
    name: "Lower Shell & 8000mAh Cells",
    shortName: "Shell & Battery",
    thicknessMm: "8000 mAh",
    spec: "6° ergonomic lower enclosure housing dual 4000mAh Li-Po packs, USB-C, and 2.4GHz bay.",
    explodeUnits: -0.74,
    badgeColor: "#9aa3b0",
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
    pitch: 0.92,
    distance: 5.55,
    targetY: 0.02,
    targetExplode: 0,
    label: "3D",
  },
  top: {
    yaw: 0,
    pitch: 1.54,
    distance: 5.15,
    targetY: 0.02,
    targetExplode: 0,
    label: "Top",
  },
  low: {
    yaw: 0.34,
    pitch: 0.34,
    distance: 5.25,
    targetY: 0.06,
    targetExplode: 0,
    label: "Low",
  },
  anatomy: {
    yaw: -0.44,
    pitch: 0.42,
    distance: 7.45,
    targetY: 0.06,
    targetExplode: 1,
    label: "Anatomy",
  },
};

export const DEFAULT_KEYBOARD_KNOBS: KeyboardKnobs = {
  colorway: "matcha-cream",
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
  roughness: 0.46,
  grain: 0.24,
  exposure: 1.06,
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
    label: "ESC",
    row: 0,
    xU: 0,
    yU: 0,
    widthU: 1,
    zone: "accent",
  },
  { code: "F1", label: "F1", row: 0, xU: 1.5, yU: 0, widthU: 1, zone: "fn" },
  { code: "F2", label: "F2", row: 0, xU: 2.5, yU: 0, widthU: 1, zone: "fn" },
  { code: "F3", label: "F3", row: 0, xU: 3.5, yU: 0, widthU: 1, zone: "fn" },
  { code: "F4", label: "F4", row: 0, xU: 4.5, yU: 0, widthU: 1, zone: "fn" },
  { code: "F5", label: "F5", row: 0, xU: 5.75, yU: 0, widthU: 1, zone: "mod" },
  { code: "F6", label: "F6", row: 0, xU: 6.75, yU: 0, widthU: 1, zone: "mod" },
  { code: "F7", label: "F7", row: 0, xU: 7.75, yU: 0, widthU: 1, zone: "mod" },
  { code: "F8", label: "F8", row: 0, xU: 8.75, yU: 0, widthU: 1, zone: "mod" },
  { code: "F9", label: "F9", row: 0, xU: 10, yU: 0, widthU: 1, zone: "fn" },
  { code: "F10", label: "F10", row: 0, xU: 11, yU: 0, widthU: 1, zone: "fn" },
  { code: "F11", label: "F11", row: 0, xU: 12, yU: 0, widthU: 1, zone: "fn" },
  { code: "F12", label: "F12", row: 0, xU: 13, yU: 0, widthU: 1, zone: "fn" },
  {
    code: "Insert",
    label: "INS",
    row: 0,
    xU: 14.25,
    yU: 0,
    widthU: 1,
    zone: "nav",
  },
  {
    code: "Delete",
    label: "DEL",
    row: 0,
    xU: 15.25,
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
    yU: 1.25,
    widthU: 1,
    zone: "mod",
  },
  {
    code: "Digit1",
    label: "1",
    shiftLabel: "!",
    row: 1,
    xU: 1,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit2",
    label: "2",
    shiftLabel: "@",
    row: 1,
    xU: 2,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit3",
    label: "3",
    shiftLabel: "#",
    row: 1,
    xU: 3,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit4",
    label: "4",
    shiftLabel: "$",
    row: 1,
    xU: 4,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit5",
    label: "5",
    shiftLabel: "%",
    row: 1,
    xU: 5,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit6",
    label: "6",
    shiftLabel: "^",
    row: 1,
    xU: 6,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit7",
    label: "7",
    shiftLabel: "&",
    row: 1,
    xU: 7,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit8",
    label: "8",
    shiftLabel: "*",
    row: 1,
    xU: 8,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit9",
    label: "9",
    shiftLabel: "(",
    row: 1,
    xU: 9,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Digit0",
    label: "0",
    shiftLabel: ")",
    row: 1,
    xU: 10,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Minus",
    label: "-",
    shiftLabel: "_",
    row: 1,
    xU: 11,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Equal",
    label: "=",
    shiftLabel: "+",
    row: 1,
    xU: 12,
    yU: 1.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Backspace",
    label: "BKSP",
    row: 1,
    xU: 13,
    yU: 1.25,
    widthU: 2,
    zone: "mod",
    stabilized: true,
  },
  {
    code: "Home",
    label: "HOME",
    row: 1,
    xU: 15.25,
    yU: 1.25,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "Tab",
    label: "TAB",
    row: 2,
    xU: 0,
    yU: 2.25,
    widthU: 1.5,
    zone: "mod",
  },
  {
    code: "KeyQ",
    label: "Q",
    row: 2,
    xU: 1.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyW",
    label: "W",
    row: 2,
    xU: 2.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyE",
    label: "E",
    row: 2,
    xU: 3.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyR",
    label: "R",
    row: 2,
    xU: 4.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyT",
    label: "T",
    row: 2,
    xU: 5.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyY",
    label: "Y",
    row: 2,
    xU: 6.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyU",
    label: "U",
    row: 2,
    xU: 7.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyI",
    label: "I",
    row: 2,
    xU: 8.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyO",
    label: "O",
    row: 2,
    xU: 9.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyP",
    label: "P",
    row: 2,
    xU: 10.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "BracketLeft",
    label: "[",
    shiftLabel: "{",
    row: 2,
    xU: 11.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "BracketRight",
    label: "]",
    shiftLabel: "}",
    row: 2,
    xU: 12.5,
    yU: 2.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Backslash",
    label: "\\",
    shiftLabel: "|",
    row: 2,
    xU: 13.5,
    yU: 2.25,
    widthU: 1.5,
    zone: "mod",
  },
  {
    code: "PageUp",
    label: "PGUP",
    row: 2,
    xU: 15.25,
    yU: 2.25,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "CapsLock",
    label: "CAPS",
    row: 3,
    xU: 0,
    yU: 3.25,
    widthU: 1.75,
    zone: "mod",
  },
  {
    code: "KeyA",
    label: "A",
    row: 3,
    xU: 1.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyS",
    label: "S",
    row: 3,
    xU: 2.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyD",
    label: "D",
    row: 3,
    xU: 3.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyF",
    label: "F",
    row: 3,
    xU: 4.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyG",
    label: "G",
    row: 3,
    xU: 5.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyH",
    label: "H",
    row: 3,
    xU: 6.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyJ",
    label: "J",
    row: 3,
    xU: 7.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyK",
    label: "K",
    row: 3,
    xU: 8.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyL",
    label: "L",
    row: 3,
    xU: 9.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Semicolon",
    label: ";",
    shiftLabel: ":",
    row: 3,
    xU: 10.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Quote",
    label: "'",
    shiftLabel: '"',
    row: 3,
    xU: 11.75,
    yU: 3.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Enter",
    label: "ENTER",
    row: 3,
    xU: 12.75,
    yU: 3.25,
    widthU: 2.25,
    zone: "accent",
    stabilized: true,
  },
  {
    code: "PageDown",
    label: "PGDN",
    row: 3,
    xU: 15.25,
    yU: 3.25,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "ShiftLeft",
    label: "SHIFT",
    row: 4,
    xU: 0,
    yU: 4.25,
    widthU: 2.25,
    zone: "mod",
    stabilized: true,
  },
  {
    code: "KeyZ",
    label: "Z",
    row: 4,
    xU: 2.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyX",
    label: "X",
    row: 4,
    xU: 3.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyC",
    label: "C",
    row: 4,
    xU: 4.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyV",
    label: "V",
    row: 4,
    xU: 5.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyB",
    label: "B",
    row: 4,
    xU: 6.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyN",
    label: "N",
    row: 4,
    xU: 7.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "KeyM",
    label: "M",
    row: 4,
    xU: 8.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Comma",
    label: ",",
    shiftLabel: "<",
    row: 4,
    xU: 9.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Period",
    label: ".",
    shiftLabel: ">",
    row: 4,
    xU: 10.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "Slash",
    label: "/",
    shiftLabel: "?",
    row: 4,
    xU: 11.25,
    yU: 4.25,
    widthU: 1,
    zone: "alpha",
  },
  {
    code: "ShiftRight",
    label: "SHIFT",
    row: 4,
    xU: 12.25,
    yU: 4.25,
    widthU: 1.75,
    zone: "mod",
  },
  {
    code: "ArrowUp",
    label: "↑",
    row: 4,
    xU: 14.25,
    yU: 4.25,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "End",
    label: "END",
    row: 4,
    xU: 15.25,
    yU: 4.25,
    widthU: 1,
    zone: "nav",
  },

  {
    code: "ControlLeft",
    label: "CTRL",
    row: 5,
    xU: 0,
    yU: 5.25,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "MetaLeft",
    label: "WIN",
    row: 5,
    xU: 1.25,
    yU: 5.25,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "AltLeft",
    label: "ALT",
    row: 5,
    xU: 2.5,
    yU: 5.25,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "Space",
    label: "",
    row: 5,
    xU: 3.75,
    yU: 5.25,
    widthU: 6.25,
    zone: "space",
    stabilized: true,
  },
  {
    code: "Fn",
    label: "FN",
    row: 5,
    xU: 10,
    yU: 5.25,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "ControlRight",
    label: "CTRL",
    row: 5,
    xU: 11.25,
    yU: 5.25,
    widthU: 1.25,
    zone: "mod",
  },
  {
    code: "ArrowLeft",
    label: "←",
    row: 5,
    xU: 13.25,
    yU: 5.25,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "ArrowDown",
    label: "↓",
    row: 5,
    xU: 14.25,
    yU: 5.25,
    widthU: 1,
    zone: "accent",
  },
  {
    code: "ArrowRight",
    label: "→",
    row: 5,
    xU: 15.25,
    yU: 5.25,
    widthU: 1,
    zone: "accent",
  },
];

const CAP_GAP_MM = 1.08;

export const KEYS_82: readonly KeyDef[] = RAW_KEYS_82.map((entry, index) => {
  const centerXU = entry.xU + entry.widthU * 0.5 - BOARD_DIMS.gridWidthU * 0.5;
  const centerYU = entry.yU + 0.5 - BOARD_DIMS.gridDepthU * 0.5;
  return {
    ...entry,
    index,
    worldX: centerXU * UNIT_WORLD,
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
  if (key.zone === "accent") return palette.accent;
  if (key.zone === "space") return palette.space;
  if (key.zone === "mod" || key.zone === "nav") return palette.mod;
  if (key.zone === "fn") return palette.alphaRows[0];
  return palette.alphaRows[key.row] ?? palette.alphaRows[1];
}

export function getKeyLegendHex(key: KeyDef, palette: ColorwayPalette): string {
  if (key.zone === "accent") return palette.legendAccent;
  if (key.zone === "mod" || key.zone === "nav") return palette.legendMod;
  return palette.legendAlpha;
}

export function parseColorwayId(value: unknown): ColorwayId {
  if (
    value === "matcha-cream" ||
    value === "glacier-gradient" ||
    value === "black-pink" ||
    value === "arctic-snow"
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
    "matcha-cream",
    "glacier-gradient",
    "black-pink",
    "arctic-snow",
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
